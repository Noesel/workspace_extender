"""Host runner: real window preservation/input checks in the named M1 guest.

This never restores snapshots or logs out/reboots a session. Those boundaries
are deliberate: export each result before the explicitly authorized VM reset.
"""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import time

DOMAIN = 'workspace-extender-m1-gnome51'
SSH = ['ssh', '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes',
       '-o', 'ConnectTimeout=10', '-i', str(Path.home() / '.ssh/id_ed25519'),
       '-p', '2222', 'tester@127.0.0.1']


def probe(action, *args):
    result = subprocess.run(SSH + ['python3', 'm1-acceptance/probe.py', action, *map(str, args)],
                            capture_output=True, text=True, timeout=45)
    if result.returncode:
        raise RuntimeError(f'guest {action}: exit {result.returncode}: {result.stderr.strip()}')
    return json.loads(result.stdout)


def preserved(before, after):
    def identities(state):
        return [{k: w[k] for k in ('title', 'id', 'workspace', 'sticky')}
                for w in state['windows']]
    assert len(after['windows']) == 2, 'Synthetic window disappeared'
    assert identities(before) == identities(after), 'Window identity/workspace changed'
    assert before['client'] == after['client'], 'Window content/state changed'
    assert before['settings'] == after['settings'], 'Workspace settings changed'


def usable(state):
    for index in range(2):
        # GNOME initially opens its overview after login. Focus metadata alone
        # does not mean keyboard events are delivered through that overlay.
        # Set the GTK focus only after its closing animation has completed.
        result = subprocess.run(['virsh', '-c', 'qemu:///session', 'send-key', DOMAIN,
                                 '--codeset', 'linux', '--holdtime', '100', 'KEY_ESC'],
                                capture_output=True, text=True, timeout=15)
        assert result.returncode == 0, result.stderr
        time.sleep(.5)
        before = probe('focus', index)
        assert before['windows'][index]['focused'], 'Synthetic window did not receive focus'
        result = subprocess.run(['virsh', '-c', 'qemu:///session', 'send-key', DOMAIN,
                                 '--codeset', 'linux', '--holdtime', '100', 'KEY_SPACE'],
                                capture_output=True, text=True, timeout=15)
        assert result.returncode == 0, result.stderr
        deadline = time.monotonic() + 10
        while True:
            after = probe('snapshot')
            if after['client'][index]['inputs'] == before['client'][index]['inputs'] + 1:
                break
            if time.monotonic() >= deadline:
                raise RuntimeError('Real virtual keyboard input did not reach GTK button')
            time.sleep(.25)
        assert after['client'][index]['text'].endswith(
            f"inputs={after['client'][index]['inputs']}"), 'GTK text buffer did not update'
        assert all(w['visible'] and w['mapped'] for w in after['client'])
        assert state['settings'] == after['settings']
        state = after
    return state


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('phase', choices=['lifecycle', 'uninstall', 'failure'])
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    report = {'phase': args.phase, 'started': datetime.now(timezone.utc).isoformat(),
              'steps': [], 'passed': False}
    try:
        state = probe('init', 'keep' if args.phase == 'uninstall' else 'inactive')
        assert len(state['client']) == 2
        assert [w['workspace'] for w in state['windows']] == [0, 1]
        assert state['settings'] == {'dynamic': 'false', 'count': '4'}
        expected_initial = {'uninstall': 'ACTIVE', 'lifecycle': 'INACTIVE',
                            'failure': 'INITIALIZED'}[args.phase]
        # A discovered extension that has never been enabled is INITIALIZED;
        # INACTIVE describes the original after its earlier successful enable.
        assert state['extension']['state'] == expected_initial, state['extension']
        if args.phase == 'failure':
            assert state['extension']['enabled'] is False, state['extension']
        report['steps'].append({'action': 'initial', 'state': state})
        state = usable(state)
        actions = {'lifecycle': ['enable', 'disable', 'enable'],
                   'uninstall': ['disable', 'uninstall'],
                   'failure': ['enable-failure', 'disable']}[args.phase]
        for action in actions:
            before = state
            after = probe(action)
            preserved(before, after)
            extension = after['extension']
            if args.phase == 'failure':
                assert extension['state'] == 'ERROR', extension
                assert extension['enabled'] == (action == 'enable-failure'), extension
            elif action == 'uninstall':
                assert not extension['listed'] and not extension['directory']
            else:
                expected = 'ACTIVE' if action == 'enable' else 'INACTIVE'
                assert extension['state'] == expected, extension
            report['steps'].append({'action': action,
                                    'cli_exit': after.get('command', {}).get('exit', 0), 'state': after,
                                    'windows_content_workspaces_preserved': True})
            state = usable(after)
            report['steps'].append({'action': f'keyboard_after_{action}', 'state': state,
                                    'both_windows_usable': True})
        if args.phase == 'failure':
            markers = probe('markers')
            assert any('M1_PROBE_ENABLE_ENTER' in x for x in markers), markers
            assert any('M1_INIT_PROBE' in x for x in markers), markers
            assert not any('M1_PROBE_ENABLE_RETURN' in x for x in markers), markers
            report['failure_markers'] = markers
            report['disable_marker_observed'] = any('M1_PROBE_DISABLE_ENTER' in x for x in markers)
        report['passed'] = True
    except Exception as error:
        report['error'] = str(error)
        raise
    finally:
        report['finished'] = datetime.now(timezone.utc).isoformat()
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(report, indent=2) + '\n')
        print(json.dumps({'phase': args.phase, 'passed': report['passed'],
                          'completed_steps': len(report['steps']), 'error': report.get('error')}))


if __name__ == '__main__':
    main()
