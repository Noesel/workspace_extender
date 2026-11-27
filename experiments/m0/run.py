#!/usr/bin/env python3
"""Run the disposable M0 probe on a private bus and headless Wayland display."""

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
UUID = 'm0-workspace-probe@workspace-extender.invalid'


def isolated_environment(root):
    env = os.environ.copy()
    for key in ('DISPLAY', 'WAYLAND_DISPLAY', 'DBUS_SESSION_BUS_ADDRESS',
                'DBUS_STARTER_ADDRESS', 'DBUS_STARTER_BUS_TYPE', 'SESSION_MANAGER',
                'GNOME_SETUP_DISPLAY', 'GJS_DEBUG_OUTPUT'):
        env.pop(key, None)
    for key, name in (('XDG_RUNTIME_DIR', 'runtime'), ('XDG_DATA_HOME', 'data'),
                      ('XDG_CONFIG_HOME', 'config'), ('XDG_CACHE_HOME', 'cache')):
        directory = root / name
        directory.mkdir(mode=0o700)
        env[key] = str(directory)
    env.update(GSETTINGS_BACKEND='keyfile', LIBGL_ALWAYS_SOFTWARE='1',
               GALLIUM_DRIVER='llvmpipe', GIO_USE_VFS='local', GTK_A11Y='none',
               GTK_USE_PORTAL='0', XDG_SESSION_TYPE='wayland',
               XDG_SESSION_DESKTOP='gnome', XDG_CURRENT_DESKTOP='GNOME',
               WORKSPACE_EXTENDER_M0_TOKEN=secrets.token_hex(16))
    (root / 'runtime' / 'm0-owner').write_text(env['WORKSPACE_EXTENDER_M0_TOKEN'])
    return env


def stop(process):
    if process is None or process.poll() is not None:
        return
    process.terminate()
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5)


def run_session(root):
    """Internal entry point: settings and children only on the newly created bus."""
    runtime = root / 'runtime'
    if (os.environ.get('XDG_RUNTIME_DIR') != str(runtime) or
            os.environ.get('GSETTINGS_BACKEND') != 'keyfile' or
            not os.environ.get('DBUS_SESSION_BUS_ADDRESS') or
            (runtime / 'm0-owner').read_text() != os.environ.get('WORKSPACE_EXTENDER_M0_TOKEN')):
        raise RuntimeError('Internal session requires the isolated parent runner')
    for schema, key, value in (
        ('org.gnome.mutter', 'dynamic-workspaces', 'false'),
        ('org.gnome.desktop.wm.preferences', 'num-workspaces', '1'),
        ('org.gnome.desktop.interface', 'enable-animations', 'false'),
        ('org.gnome.desktop.session', 'idle-delay', 'uint32 0'),
        ('org.gnome.desktop.screensaver', 'lock-enabled', 'false'),
        ('org.gnome.shell', 'enabled-extensions', f"['{UUID}']"),
    ):
        subprocess.run(['gsettings', 'set', schema, key, value], check=True, timeout=5)

    shell = client = None
    result_file = runtime / 'result.json'
    log_file = root / 'session.log'
    try:
        with log_file.open('w') as log:
            shell = subprocess.Popen([
                'gnome-shell', '--headless', '--wayland', '--no-x11',
                '--virtual-monitor=800x600', '--wayland-display=wayland-m0',
            ], stdout=log, stderr=subprocess.STDOUT)
            deadline = time.monotonic() + 45
            while time.monotonic() < deadline:
                if shell.poll() is not None:
                    raise RuntimeError(f'Headless shell exited with {shell.returncode}')
                if f'Extension {UUID}:' in log_file.read_text(errors='replace'):
                    raise RuntimeError('Probe extension failed to load; see session diagnostics')
                if client is None and (runtime / 'wayland-m0').exists():
                    env = os.environ.copy()
                    env.update(WAYLAND_DISPLAY='wayland-m0', GDK_BACKEND='wayland')
                    client = subprocess.Popen(['gjs', '-m', str(HERE / 'window.js')],
                                              env=env, stdout=log, stderr=subprocess.STDOUT)
                if client is not None and client.poll() is not None:
                    raise RuntimeError(f'Test window client exited with {client.returncode}')
                if result_file.exists():
                    report = json.loads(result_file.read_text())
                    # The extension must leave its real window alive after native operations.
                    report['clientAliveAtCompletion'] = client is not None and client.poll() is None
                    report['passed'] = bool(report.get('passed') and report['clientAliveAtCompletion'])
                    print(json.dumps(report), flush=True)
                    return 0 if report.get('passed') and report['clientAliveAtCompletion'] else 1
                time.sleep(0.05)
            raise RuntimeError('Probe timed out without a complete result')
    except Exception as error:
        print(json.dumps({'passed': False, 'error': str(error)}), flush=True)
        if log_file.exists():
            print('\n'.join(log_file.read_text(errors='replace').splitlines()[-45:]), file=sys.stderr)
        return 1
    finally:
        # These two processes were created by this experiment, never selected from a desktop.
        try:
            stop(client)
        finally:
            stop(shell)


def run_probe(output):
    for tool in ('gnome-shell', 'gjs', 'gsettings', 'dbus-run-session', 'rpm'):
        if not shutil.which(tool):
            raise RuntimeError(f'Missing prerequisite: {tool}')
    version = subprocess.check_output(['gnome-shell', '--version'], text=True).strip()
    if version.split()[-1].split('.')[0] != '51':
        raise RuntimeError(f'GNOME 51 required, found {version}')
    with tempfile.TemporaryDirectory(prefix='workspace-m0-') as name:
        root = Path(name)
        env = isolated_environment(root)
        target = root / 'data' / 'gnome-shell' / 'extensions' / UUID
        target.parent.mkdir(parents=True)
        shutil.copytree(HERE / 'extension', target)
        # No service directories: prohibit auto-starting desktop/account/portal services.
        config = root / 'bus.conf'
        config.write_text(f'''<busconfig>
  <type>session</type>
  <listen>unix:tmpdir={escape(str(root / 'runtime'))}</listen>
  <auth>EXTERNAL</auth>
  <policy context="default">
    <allow own="*"/>
    <allow send_destination="*"/>
    <allow receive_sender="*"/>
  </policy>
</busconfig>
''')
        process = subprocess.Popen([
            'dbus-run-session', f'--config-file={config}', '--', sys.executable,
            str(Path(__file__).resolve()), '--session', str(root),
        ], env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
           text=True, start_new_session=True)
        try:
            try:
                stdout, stderr = process.communicate(timeout=65)
            except subprocess.TimeoutExpired:
                raise RuntimeError('Isolated process group timed out') from None
        finally:
            # Also remove remaining descendants of the private bus on failure or interruption.
            try:
                os.killpg(process.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
            if process.poll() is None:
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    os.killpg(process.pid, signal.SIGKILL)
                    process.wait(timeout=5)
        if not stdout.strip():
            raise RuntimeError(f'Private session failed: {stderr.strip()}')
        report = json.loads(stdout.strip())
        report['passed'] = bool(report.get('passed') and process.returncode == 0)
        report['runtime'] = {
            'completedUtc': datetime.now(timezone.utc).isoformat(),
            'shell': version,
            'gjs': subprocess.check_output(['gjs', '--version'], text=True).strip(),
            'packages': subprocess.check_output(['rpm', '-q', 'mutter', 'gjs'], text=True).splitlines(),
            'isolation': 'private D-Bus without service activation; temporary XDG directories; keyfile settings; headless Wayland; software rendering requested',
            'vm': False,
            'sessionExitCode': process.returncode,
        }
        report['sourceSha256'] = {
            str(path.relative_to(HERE)): hashlib.sha256(path.read_bytes()).hexdigest()
            for path in [Path(__file__).resolve(), HERE / 'window.js',
                         HERE / 'extension' / 'extension.js', HERE / 'extension' / 'metadata.json']
        }
        if output:
            output.write_text(json.dumps(report, indent=2) + '\n')
        print(json.dumps(report, indent=2))
        if process.returncode != 0 and stderr:
            print(stderr, file=sys.stderr)
        return 0 if process.returncode == 0 and report.get('passed') else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, help='write the actual test result as JSON')
    parser.add_argument('--session', type=Path, help=argparse.SUPPRESS)
    args = parser.parse_args()
    try:
        return run_session(args.session) if args.session else run_probe(args.output)
    except (OSError, RuntimeError, subprocess.SubprocessError, ValueError) as error:
        print(f'M0 probe failed: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
