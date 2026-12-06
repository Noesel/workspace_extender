#!/usr/bin/env python3
"""Run the packaged extension with an input-driving probe in a private headless session.

Reuses the isolation helpers of the M0 runner unchanged. Run it only inside the
dedicated test VM; it never touches the session bus or display of a desktop.
"""

import argparse
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import zipfile
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
M0_RUNNER = HERE.parent / 'm0' / 'run.py'
WINDOW_CLIENT = HERE.parent / 'm2-native-dynamics' / 'window.js'
UUID = 'm2-integration-probe@workspace-extender.invalid'
PRODUCT = 'workspace-extender@local.invalid'
PRODUCT_ZIP = HERE.parents[1] / 'build' / f'{PRODUCT}.shell-extension.zip'
MODE_VARIABLE = 'WORKSPACE_EXTENDER_M2_MODE'
SHAPE_WINDOW_CLIENT = HERE / 'windows.js'
FAILURE_MARKER = 'M2_INIT_PROBE'
# Disposable instrumentation of the unpacked test copy only (as in the M1 failure test):
# the first enable() fails after the shortcuts were taken over; later ones succeed.
FAILURE_ANCHOR = 'keybindings.enable((direction, window, time) => binding.navigate(direction, window, time));'
FAILURE_INJECTION = (FAILURE_ANCHOR + "\n            if (!globalThis.__workspaceExtenderM2FailedOnce) {"
                     "\n                globalThis.__workspaceExtenderM2FailedOnce = true;"
                     f"\n                throw new Error('{FAILURE_MARKER}');\n            }}")
DISPLAY = 'wayland-m2i'
# Modes that drive the seven windows P..V of SHAPE_WINDOW_CLIENT; all others use A..D.
SEVEN_WINDOW_MODES = ('shape', 'stacks', 'map', 'reorder')
SESSION_TIMEOUT = 90
GROUP_TIMEOUT = 110


def load_m0():
    spec = importlib.util.spec_from_file_location('m0_run', M0_RUNNER)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


m0 = load_m0()


def probe_mode(fail_first_enable=False, shape=False, stacks=False, overview=False, stack_map=False,
               reorder=False):
    """Name of the probe scenario passed to the session; the variants are mutually exclusive."""
    if fail_first_enable + shape + stacks + overview + stack_map + reorder > 1:
        raise RuntimeError('Choose either --fail-first-enable, --shape, --stacks, --overview, --map or --reorder')
    return ('failure' if fail_first_enable else 'shape' if shape else 'stacks' if stacks
            else 'overview' if overview else 'map' if stack_map else 'reorder' if reorder else 'normal')


def window_client(mode):
    """Test window client started in the isolated session for a probe mode."""
    return SHAPE_WINDOW_CLIENT if mode in SEVEN_WINDOW_MODES else WINDOW_CLIENT


def animations_setting(mode):
    """Isolated `enable-animations` value: only the overview run needs them (it forces them itself)."""
    return 'true' if mode == 'overview' else 'false'


def run_session(root):
    """Internal entry point: settings and children only on the newly created bus."""
    runtime = root / 'runtime'
    if (os.environ.get('XDG_RUNTIME_DIR') != str(runtime) or
            os.environ.get('GSETTINGS_BACKEND') != 'keyfile' or
            not os.environ.get('DBUS_SESSION_BUS_ADDRESS') or
            (runtime / 'm0-owner').read_text() != os.environ.get('WORKSPACE_EXTENDER_M0_TOKEN')):
        raise RuntimeError('Internal session requires the isolated parent runner')
    for schema, key, value in (
        ('org.gnome.mutter', 'dynamic-workspaces', 'true'),
        # Isolated keyfile only: suppress the first-login welcome dialog, which is modal.
        ('org.gnome.shell', 'welcome-dialog-last-shown-version', "'51.0'"),
        # The overview run needs animations available; it toggles global.force_animations itself
        # (GNOME suppresses animations under software rendering unless forced).
        ('org.gnome.desktop.interface', 'enable-animations', animations_setting(os.environ.get(MODE_VARIABLE))),
        ('org.gnome.desktop.session', 'idle-delay', 'uint32 0'),
        ('org.gnome.desktop.screensaver', 'lock-enabled', 'false'),
        ('org.gnome.shell', 'enabled-extensions', f"['{PRODUCT}', '{UUID}']"),
    ):
        subprocess.run(['gsettings', 'set', schema, key, value], check=True, timeout=5)

    shell = client = None
    result_file = runtime / 'result.json'
    log_file = root / 'session.log'
    try:
        with log_file.open('w') as log:
            shell = subprocess.Popen([
                'gnome-shell', '--headless', '--wayland', '--no-x11',
                '--virtual-monitor=800x600', f'--wayland-display={DISPLAY}',
            ], stdout=log, stderr=subprocess.STDOUT)
            deadline = time.monotonic() + SESSION_TIMEOUT
            while time.monotonic() < deadline:
                if shell.poll() is not None:
                    raise RuntimeError(f'Headless shell exited with {shell.returncode}')
                log_text = log_file.read_text(errors='replace')
                failure_mode = os.environ.get(MODE_VARIABLE) == 'failure'
                if f'Extension {UUID}:' in log_text or (not failure_mode and f'Extension {PRODUCT}:' in log_text):
                    raise RuntimeError('Probe extension failed to load; see session diagnostics')
                if client is None and (runtime / DISPLAY).exists():
                    env = os.environ.copy()
                    env.update(WAYLAND_DISPLAY=DISPLAY, GDK_BACKEND='wayland')
                    client = subprocess.Popen(['gjs', '-m', str(window_client(os.environ.get(MODE_VARIABLE)))],
                                              env=env, stdout=log, stderr=subprocess.STDOUT)
                if client is not None and client.poll() is not None:
                    raise RuntimeError(f'Test window client exited with {client.returncode}')
                if result_file.exists():
                    report = json.loads(result_file.read_text())
                    report['clientAliveAtCompletion'] = client is not None and client.poll() is None
                    # Product diagnostics are collected, never ignored.
                    report['productLog'] = [line for line in log_file.read_text(errors='replace').splitlines()
                                            if 'Workspace Extender' in line or PRODUCT in line]
                    if failure_mode:
                        # Only the injected failure may appear; the extension's own error messages may not.
                        report['expectedFailureLogged'] = any(
                            f'Extension {PRODUCT}: Error: {FAILURE_MARKER}' in line for line in report['productLog'])
                        report['unexpectedProductLog'] = [line for line in report['productLog']
                                                          if 'Workspace Extender' in line]
                        report['passed'] = bool(report.get('passed') and report['expectedFailureLogged']
                                                and not report['unexpectedProductLog'])
                    else:
                        report['passed'] = bool(report.get('passed') and not report['productLog'])
                    report['passed'] = bool(report.get('passed') and report['clientAliveAtCompletion'])
                    print(json.dumps(report), flush=True)
                    return 0 if report['passed'] else 1
                time.sleep(0.05)
            raise RuntimeError('Probe timed out without a complete result')
    except Exception as error:
        print(json.dumps({'passed': False, 'error': str(error)}), flush=True)
        if log_file.exists():
            print('\n'.join(log_file.read_text(errors='replace').splitlines()[-45:]), file=sys.stderr)
        return 1
    finally:
        # Only the two processes started by this experiment are stopped.
        try:
            m0.stop(client)
        finally:
            m0.stop(shell)


def run_probe(output, fail_first_enable=False, shape=False, stacks=False, overview=False, stack_map=False,
              reorder=False):
    mode = probe_mode(fail_first_enable, shape, stacks, overview, stack_map, reorder)
    for tool in ('gnome-shell', 'gjs', 'gsettings', 'dbus-run-session', 'rpm'):
        if not shutil.which(tool):
            raise RuntimeError(f'Missing prerequisite: {tool}')
    version = subprocess.check_output(['gnome-shell', '--version'], text=True).strip()
    if version.split()[-1].split('.')[0] != '51':
        raise RuntimeError(f'GNOME 51 required, found {version}')
    with tempfile.TemporaryDirectory(prefix='workspace-m2-integration-') as name:
        root = Path(name)
        env = m0.isolated_environment(root)
        env[MODE_VARIABLE] = mode
        target = root / 'data' / 'gnome-shell' / 'extensions' / UUID
        target.parent.mkdir(parents=True)
        shutil.copytree(HERE / 'extension', target)
        if not PRODUCT_ZIP.is_file():
            raise RuntimeError(f'Build the package first: {PRODUCT_ZIP}')
        # The already validated build output, unpacked and schema-compiled as
        # gnome-extensions install does (verified on GNOME 51).
        with zipfile.ZipFile(PRODUCT_ZIP) as archive:
            archive.extractall(target.parent / PRODUCT)
        subprocess.run(['glib-compile-schemas', '--strict', str(target.parent / PRODUCT / 'schemas')],
                       check=True, timeout=10)
        instrumented = None
        if fail_first_enable:
            entry = target.parent / PRODUCT / 'extension.js'
            source = entry.read_text()
            if source.count(FAILURE_ANCHOR) != 1:
                raise RuntimeError('Failure injection anchor not found exactly once')
            entry.write_text(source.replace(FAILURE_ANCHOR, FAILURE_INJECTION))
            instrumented = hashlib.sha256(entry.read_bytes()).hexdigest()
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
                stdout, stderr = process.communicate(timeout=GROUP_TIMEOUT)
            except subprocess.TimeoutExpired:
                raise RuntimeError('Isolated process group timed out') from None
        finally:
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
            'isolation': 'private D-Bus without service activation; temporary XDG directories; '
                         'keyfile settings; headless Wayland; software rendering requested',
            'sessionExitCode': process.returncode,
            'mode': env[MODE_VARIABLE],
            'instrumentedEntrySha256': instrumented,
        }
        report['sourceSha256'] = {
            str(path.relative_to(HERE.parents[1])): hashlib.sha256(path.read_bytes()).hexdigest()
            for path in [Path(__file__).resolve(), WINDOW_CLIENT, SHAPE_WINDOW_CLIENT, M0_RUNNER, PRODUCT_ZIP,
                         HERE / 'extension' / 'extension.js', HERE / 'extension' / 'metadata.json']
        }
        if output:
            output.write_text(json.dumps(report, indent=2) + '\n')
        print(json.dumps(report, indent=2))
        if process.returncode != 0 and stderr:
            print(stderr, file=sys.stderr)
        return 0 if report['passed'] else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, help='write the observed result as JSON')
    parser.add_argument('--fail-first-enable', action='store_true',
                        help='make the first enable() of an unpacked test copy fail after taking over shortcuts')
    parser.add_argument('--shape', action='store_true',
                        help='run the 4/2/1 stack acceptance scenario with seven windows')
    parser.add_argument('--stacks', action='store_true',
                        help='M3 P2: move whole workspaces by ID and the new-workspace-on-top shortcut')
    parser.add_argument('--overview', action='store_true',
                        help='M3 P4: entry paths into the stack map and the app grid, and their lifecycle')
    parser.add_argument('--map', action='store_true',
                        help='M3 P5: stack map tiles, keyboard selection, scrolling and live updates')
    parser.add_argument('--reorder', action='store_true',
                        help='M3 P5b: reorder whole workspaces in the stack map by keyboard and (programmatic) pointer')
    parser.add_argument('--session', type=Path, help=argparse.SUPPRESS)
    args = parser.parse_args()
    try:
        return run_session(args.session) if args.session else run_probe(
            args.output, args.fail_first_enable, args.shape, args.stacks, args.overview, args.map, args.reorder)
    except (OSError, RuntimeError, subprocess.SubprocessError, ValueError) as error:
        print(f'M2 integration probe failed: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
