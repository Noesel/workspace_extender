"""Launcher safety and result handling; these tests never start GNOME Shell."""

import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('m3_overview_run', HERE / 'run.py')
run = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run)


class LauncherTests(unittest.TestCase):
    def test_missing_tool_refused_before_any_process(self):
        with patch.object(run.shutil, 'which', return_value=None):
            with patch.object(run.subprocess, 'Popen') as launch:
                with self.assertRaisesRegex(RuntimeError, 'Missing prerequisite'):
                    run.run_probe(None)
                launch.assert_not_called()

    def test_wrong_version_refused_before_creating_private_session(self):
        with patch.object(run.shutil, 'which', return_value='/tool'):
            with patch.object(run.subprocess, 'check_output', return_value='GNOME Shell 52.0'):
                with patch.object(run.m0, 'isolated_environment') as isolate:
                    with self.assertRaisesRegex(RuntimeError, 'GNOME 51 required'):
                        run.run_probe(None)
                    isolate.assert_not_called()

    def test_host_execution_refused(self):
        with patch.object(run.shutil, 'which', return_value='/tool'):
            with patch.object(run.subprocess, 'check_output', return_value='GNOME Shell 51.1'):
                with patch.object(run.subprocess, 'run', return_value=subprocess.CompletedProcess([], 1, 'none\n')):
                    with patch.object(run.m0, 'isolated_environment') as isolate:
                        with self.assertRaisesRegex(RuntimeError, 'dedicated KVM/QEMU test VM'):
                            run.run_probe(None)
                        isolate.assert_not_called()

    def test_host_bus_refused_even_with_a_matching_marker(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            (root / 'runtime').mkdir()
            (root / 'runtime' / 'm0-owner').write_text('token')
            with patch.dict(os.environ, {'XDG_RUNTIME_DIR': str(root / 'runtime'),
                    'GSETTINGS_BACKEND': 'keyfile', 'WORKSPACE_EXTENDER_M0_TOKEN': 'token',
                    'DBUS_SESSION_BUS_ADDRESS': 'unix:path=/run/user/1000/bus'}):
                with patch.object(run.subprocess, 'run') as settings:
                    with self.assertRaisesRegex(RuntimeError, 'isolated parent runner'):
                        run.run_session(root)
                    settings.assert_not_called()

    def test_wrong_marker_refused_before_settings(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            (root / 'runtime').mkdir()
            (root / 'runtime' / 'm0-owner').write_text('other')
            with patch.dict(os.environ, {'XDG_RUNTIME_DIR': str(root / 'runtime'),
                    'GSETTINGS_BACKEND': 'keyfile', 'WORKSPACE_EXTENDER_M0_TOKEN': 'token',
                    'DBUS_SESSION_BUS_ADDRESS': f'unix:path={root}/runtime/dbus-private'}):
                with patch.object(run.subprocess, 'run') as settings:
                    with self.assertRaisesRegex(RuntimeError, 'isolated parent runner'):
                        run.run_session(root)
                    settings.assert_not_called()

    def test_shared_isolation_and_window_client_exist(self):
        self.assertTrue(run.M0_RUNNER.is_file())
        self.assertTrue(run.WINDOW_CLIENT.is_file())
        self.assertTrue(callable(run.m0.stop))

    def test_javascript_module_syntax_with_gjs_without_loading_imports(self):
        sources = sorted((HERE / 'extension').glob('*.js')) + sorted((HERE / 'observer').glob('*.js'))
        subprocess.run(['gjs', '-c',
            'const Gio = imports.gi.Gio; for (const path of ARGV) { '
            'const [ok, bytes] = Gio.File.new_for_path(path).load_contents(null); '
            'if (!ok) throw new Error(path); '
            'Reflect.parse(new TextDecoder().decode(bytes), {target:"module"}); }',
            *map(str, sources)], check=True, capture_output=True, text=True, timeout=15)

    def test_new_shell_errors_are_not_hidden_by_preexisting_diagnostics(self):
        baseline = ['GNOME Shell-CRITICAL **: 10:00:00 missing calendar service']
        new = 'GNOME Shell-CRITICAL **: 10:00:01 missing calendar service'
        self.assertEqual(run.unexpected_problems([*baseline, new], baseline, False), [new])

    def test_only_the_expected_target_startup_error_is_accepted_in_failure_mode(self):
        expected = f'GNOME Shell-CRITICAL **: Extension {run.TARGET_UUID}: Error: M3_INJECTED_FAILURE_AFTER_REFERENCES'
        unrelated = 'JS ERROR: TypeError: native view is missing'
        self.assertEqual(run.unexpected_problems([expected, unrelated], [], True), [unrelated])
        self.assertEqual(run.unexpected_problems([expected], [], False), [expected])


if __name__ == '__main__':
    unittest.main()
