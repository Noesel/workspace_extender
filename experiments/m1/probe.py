"""Guest-side operations for the disposable M1 acceptance environment only."""

import ast
import json
import os
from pathlib import Path
import subprocess
import sys
import time

UUID = 'workspace-extender@local.invalid'
TITLES = ['M1 acceptance A', 'M1 acceptance B']
HERE = Path(__file__).resolve().parent
os.environ.update(XDG_RUNTIME_DIR=f'/run/user/{os.getuid()}', LANG='C.UTF-8')
os.environ['DBUS_SESSION_BUS_ADDRESS'] = f"unix:path={os.environ['XDG_RUNTIME_DIR']}/bus"


def command(args):
    result = subprocess.run(args, capture_output=True, text=True, timeout=20)
    if result.returncode:
        raise RuntimeError(f'{args[0]} exit {result.returncode}: {result.stderr.strip()}')
    return result.stdout.strip()


def call(interface, method, *args):
    destination = ('org.gnome.Shell' if interface.endswith('Observer') else interface)
    output = command(['gdbus', 'call', '--session', '--dest', destination,
                      '--object-path', '/' + interface.replace('.', '/'),
                      '--method', interface + '.' + method, *map(str, args)])
    if method == 'Snapshot':
        return json.loads(ast.literal_eval(output)[0])
    return output


def snapshot():
    info = subprocess.run(['gnome-extensions', 'info', UUID],
                          capture_output=True, text=True, timeout=15)
    state = next((x.partition(':')[2].strip() for x in info.stdout.splitlines()
                  if x.strip().startswith('State:')), None)
    enabled = next((x.partition(':')[2].strip() == 'Yes' for x in info.stdout.splitlines()
                    if x.strip().startswith('Enabled:')), None)
    listed = UUID in command(['gnome-extensions', 'list', '--user']).splitlines()
    exists = (Path.home() / '.local/share/gnome-shell/extensions' / UUID).exists()
    return {
        'windows': call('org.example.WorkspaceExtenderM1Observer', 'Snapshot')['windows'],
        'client': call('org.example.WorkspaceExtenderM1Client', 'Snapshot'),
        'settings': {
            'dynamic': command(['gsettings', 'get', 'org.gnome.mutter', 'dynamic-workspaces']),
            'count': command(['gsettings', 'get', 'org.gnome.desktop.wm.preferences', 'num-workspaces']),
        },
        'extension': {'state': state, 'enabled': enabled, 'info_exit': info.returncode,
                      'listed': listed, 'directory': exists},
    }


def main():
    if command(['systemd-detect-virt', '--vm']) != 'kvm':
        raise RuntimeError('Refusing to operate outside the KVM test guest')
    marker = Path.home() / '.local/state/workspace-extender-m1/guest-owner'
    if marker.read_text().strip() != 'M1-TEST-GUEST':
        raise RuntimeError('Guest ownership marker missing')
    action = sys.argv[1]
    command_result = None
    if action == 'init':
        call('org.example.WorkspaceExtenderM1Observer', 'Snapshot')
        if len(sys.argv) > 2 and sys.argv[2] == 'inactive':
            command(['gnome-extensions', 'disable', UUID])
        runtime = Path(os.environ['XDG_RUNTIME_DIR'])
        displays = [p.name for p in runtime.glob('wayland-*') if p.is_socket()]
        if len(displays) != 1:
            raise RuntimeError('Expected one actual Wayland display socket')
        env = dict(os.environ, WAYLAND_DISPLAY=displays[0], WORKSPACE_EXTENDER_M1_GUEST='yes')
        try:
            existing = call('org.example.WorkspaceExtenderM1Client', 'Snapshot')
        except RuntimeError:
            existing = None
        if existing is None:
            with (HERE / 'windows.log').open('w') as log:
                subprocess.Popen(['gjs', '-m', str(HERE / 'windows.js')], env=env,
                                 stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                                 start_new_session=True)
        deadline = time.monotonic() + 20
        while True:
            try:
                state = snapshot()
                if len(state['windows']) == 2 and all(x['mapped'] for x in state['client']):
                    break
            except RuntimeError:
                if time.monotonic() >= deadline:
                    raise
            if time.monotonic() >= deadline:
                raise RuntimeError('Synthetic windows did not map')
            time.sleep(.25)
        for index, title in enumerate(TITLES):
            call('org.example.WorkspaceExtenderM1Observer', 'Place', title, index)
        time.sleep(.25)
    elif action == 'focus':
        call('org.example.WorkspaceExtenderM1Observer', 'Focus', TITLES[int(sys.argv[2])])
        time.sleep(.25)
        result = call('org.example.WorkspaceExtenderM1Client', 'FocusButton', int(sys.argv[2]))
        if result != '(true,)':
            raise RuntimeError('GTK button did not accept focus: ' + result)
    elif action == 'enable-failure':
        result = subprocess.run(['gnome-extensions', 'enable', UUID],
                                capture_output=True, text=True, timeout=20)
        command_result = {'exit': result.returncode, 'stderr': result.stderr.strip()}
        time.sleep(.5)
    elif action == 'markers':
        output = command(['journalctl', '--user', '-b', '--no-pager', '-o', 'json',
                          '--grep', 'M1_PROBE_|M1_INIT_PROBE'])
        print(json.dumps([json.loads(line)['MESSAGE'] for line in output.splitlines()]))
        return
    elif action in ('enable', 'disable', 'uninstall'):
        command(['gnome-extensions', action, UUID])
        time.sleep(.5)
    elif action != 'snapshot':
        raise RuntimeError('Unknown probe action')
    state = snapshot()
    if command_result is not None:
        state['command'] = command_result
    print(json.dumps(state))


if __name__ == '__main__':
    main()
