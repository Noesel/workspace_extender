#!/usr/bin/env python3
"""Verify an own overview content component in a private headless VM session.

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
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
M0_RUNNER = HERE.parent / 'm0' / 'run.py'
WINDOW_CLIENT = HERE.parent / 'm2-native-dynamics' / 'window.js'
UUID = 'm3-overview-observer@workspace-extender.invalid'
TARGET_UUID = 'm3-overview-content@workspace-extender.invalid'
DISPLAY = 'wayland-m3-overview'
SESSION_TIMEOUT = 120
GROUP_TIMEOUT = 140


def load_m0():
    spec = importlib.util.spec_from_file_location('m0_run', M0_RUNNER)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


m0 = load_m0()


def shell_problems(text):
    return [line for line in text.splitlines()
            if 'JS ERROR:' in line or 'JS WARNING:' in line or 'CRITICAL **:' in line]


def unexpected_problems(problems, baseline, injected):
    return [line for line in problems if line not in baseline and not (
        injected and line.endswith(
            f'Extension {TARGET_UUID}: Error: M3_INJECTED_FAILURE_AFTER_REFERENCES'))]


def run_session(root):
    """Internal entry point: settings and children only on the newly created bus."""
    runtime = root / 'runtime'
    if (os.environ.get('XDG_RUNTIME_DIR') != str(runtime) or
            os.environ.get('GSETTINGS_BACKEND') != 'keyfile' or
            not os.environ.get('DBUS_SESSION_BUS_ADDRESS', '').startswith(f'unix:path={runtime}/') or
            (runtime / 'm0-owner').read_text() != os.environ.get('WORKSPACE_EXTENDER_M0_TOKEN')):
        raise RuntimeError('Internal session requires the isolated parent runner')
    for schema, key, value in (
        ('org.gnome.mutter', 'dynamic-workspaces', 'true'),
        # Isolated keyfile only: suppress the first-login welcome dialog, which is modal.
        ('org.gnome.shell', 'welcome-dialog-last-shown-version', "'51.0'"),
        ('org.gnome.desktop.interface', 'enable-animations', 'true'),
        ('org.gnome.desktop.session', 'idle-delay', 'uint32 0'),
        ('org.gnome.desktop.screensaver', 'lock-enabled', 'false'),
        ('org.gnome.shell', 'enabled-extensions', f"['{UUID}']"),
    ):
        subprocess.run(['gsettings', 'set', schema, key, value], check=True, timeout=5)

    shell = client = None
    result_file = runtime / 'result.json'
    log_file = root / 'session.log'
    baseline = None
    try:
        with log_file.open('w') as log:
            shell = subprocess.Popen([
                'gnome-shell', '--headless', '--wayland', '--no-x11',
                '--virtual-monitor=1366x768', f'--wayland-display={DISPLAY}',
            ], stdout=log, stderr=subprocess.STDOUT)
            deadline = time.monotonic() + SESSION_TIMEOUT
            while time.monotonic() < deadline:
                if shell.poll() is not None:
                    raise RuntimeError(f'Headless shell exited with {shell.returncode}')
                if f'Extension {UUID}:' in log_file.read_text(errors='replace'):
                    raise RuntimeError('Probe extension failed to load; see session diagnostics')
                if client is None and (runtime / DISPLAY).exists():
                    env = os.environ.copy()
                    env.update(WAYLAND_DISPLAY=DISPLAY, GDK_BACKEND='wayland')
                    client = subprocess.Popen(['gjs', '-m', str(WINDOW_CLIENT)],
                                              env=env, stdout=log, stderr=subprocess.STDOUT)
                if client is not None and client.poll() is not None:
                    raise RuntimeError(f'Test window client exited with {client.returncode}')
                if baseline is None and (runtime / 'baseline-request').exists():
                    baseline = shell_problems(log_file.read_text(errors='replace'))
                    (runtime / 'baseline-ack').write_text('recorded')
                if result_file.exists():
                    report = json.loads(result_file.read_text())
                    report['clientAliveAtCompletion'] = client is not None and client.poll() is None
                    problems = shell_problems(log_file.read_text(errors='replace'))
                    injected = os.environ.get('WORKSPACE_EXTENDER_M3_INJECT_FAILURE') == '1'
                    unexpected = unexpected_problems(problems, baseline or [], injected)
                    report['preExperimentShellDiagnostics'] = baseline or []
                    report['expectedInjectedShellDiagnostics'] = [line for line in problems
                        if injected and line not in (baseline or []) and line not in unexpected]
                    report['unexpectedShellErrors'] = unexpected
                    report['passed'] = bool(report.get('passed') and report['clientAliveAtCompletion']
                                            and not unexpected)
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


def run_probe(output, inject_failure=False):
    for tool in ('gnome-shell', 'gjs', 'gsettings', 'dbus-run-session', 'rpm', 'systemd-detect-virt'):
        if not shutil.which(tool):
            raise RuntimeError(f'Missing prerequisite: {tool}')
    version = subprocess.check_output(['gnome-shell', '--version'], text=True).strip()
    if version.split()[-1].split('.')[0] != '51':
        raise RuntimeError(f'GNOME 51 required, found {version}')
    virtualization = subprocess.run(['systemd-detect-virt', '--vm'], capture_output=True, text=True, timeout=5)
    if virtualization.returncode != 0 or virtualization.stdout.strip() not in ('kvm', 'qemu'):
        raise RuntimeError('Run the M3 overview experiment only in the dedicated KVM/QEMU test VM')
    with tempfile.TemporaryDirectory(prefix='workspace-m3-overview-') as name:
        root = Path(name)
        env = m0.isolated_environment(root)
        target = root / 'data' / 'gnome-shell' / 'extensions' / UUID
        target.parent.mkdir(parents=True)
        shutil.copytree(HERE / 'observer', target)
        shutil.copytree(HERE / 'extension', target.parent / TARGET_UUID)
        env['WORKSPACE_EXTENDER_M3_INJECT_FAILURE'] = '1' if inject_failure else '0'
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
            'vm': virtualization.stdout.strip(),
            'virtualMonitor': '1366x768',
            'animationsRequested': True,
            'injectedFailure': inject_failure,
        }
        report['sourceSha256'] = {
            str(path.relative_to(HERE.parent)): hashlib.sha256(path.read_bytes()).hexdigest()
            for path in [Path(__file__).resolve(), WINDOW_CLIENT, M0_RUNNER,
                         *sorted((HERE / 'extension').glob('*')),
                         *sorted((HERE / 'observer').glob('*'))] if path.is_file()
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
    parser.add_argument('--inject-failure', action='store_true', help='test rollback after partial startup')
    parser.add_argument('--session', type=Path, help=argparse.SUPPRESS)
    args = parser.parse_args()
    try:
        return run_session(args.session) if args.session else run_probe(args.output, args.inject_failure)
    except (OSError, RuntimeError, subprocess.SubprocessError, ValueError) as error:
        print(f'M3 overview probe failed: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
