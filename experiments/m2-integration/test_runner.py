"""Safety checks for the M2 integration launcher, without starting GNOME Shell."""

import subprocess
import sys
import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import run  # noqa: E402


class LauncherTests(unittest.TestCase):
    def test_wrong_shell_version_refused_before_isolation(self):
        with patch.object(run.shutil, 'which', return_value='/tool'):
            with patch.object(subprocess, 'check_output', return_value='GNOME Shell 52.0'):
                with patch.object(run.m0, 'isolated_environment') as prepare:
                    with self.assertRaisesRegex(RuntimeError, 'GNOME 51 required'):
                        run.run_probe(None)
                    prepare.assert_not_called()

    def test_missing_prerequisite_refused(self):
        with patch.object(run.shutil, 'which', return_value=None):
            with self.assertRaisesRegex(RuntimeError, 'Missing prerequisite'):
                run.run_probe(None)

    def test_direct_session_call_without_isolated_parent_refused(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            (root / 'runtime').mkdir()
            (root / 'runtime' / 'm0-owner').write_text('token')
            with patch.dict(run.os.environ, {'XDG_RUNTIME_DIR': str(root / 'runtime'),
                                             'GSETTINGS_BACKEND': 'dconf'}, clear=False):
                with patch.object(run.subprocess, 'run') as settings:
                    with self.assertRaisesRegex(RuntimeError, 'isolated parent runner'):
                        run.run_session(root)
                    settings.assert_not_called()

    def test_reuses_m0_isolation_and_dynamics_window_client(self):
        self.assertTrue(run.M0_RUNNER.is_file())
        self.assertTrue(run.WINDOW_CLIENT.is_file())
        self.assertEqual(run.PRODUCT_ZIP.name, f'{run.PRODUCT}.shell-extension.zip')
        self.assertTrue(callable(run.m0.isolated_environment))
        self.assertTrue(callable(run.m0.stop))


    def test_missing_product_package_refused_before_session(self):
        with patch.object(run.shutil, 'which', return_value='/tool'):
            with patch.object(subprocess, 'check_output', return_value='GNOME Shell 51.0'):
                with patch.object(run, 'PRODUCT_ZIP', Path('/nonexistent/product.zip')):
                    with patch.object(run.subprocess, 'Popen') as session:
                        with self.assertRaisesRegex(RuntimeError, 'Build the package first'):
                            run.run_probe(None)
                        session.assert_not_called()

    def test_failure_injection_targets_the_built_entry_exactly_once(self):
        entry = run.HERE.parents[1] / 'dist' / 'extension.js'
        if not entry.is_file():
            self.skipTest('build output missing')
        self.assertEqual(entry.read_text().count(run.FAILURE_ANCHOR), 1)
        self.assertIn(run.FAILURE_MARKER, run.FAILURE_INJECTION)

    def test_shape_and_failure_modes_are_exclusive(self):
        with self.assertRaisesRegex(RuntimeError, 'either'):
            run.run_probe(None, fail_first_enable=True, shape=True)

    def test_stacks_mode_is_exclusive_with_the_other_modes(self):
        for other in ({'shape': True}, {'fail_first_enable': True}, {'overview': True}, {'stack_map': True}):
            with self.assertRaisesRegex(RuntimeError, 'either'):
                run.run_probe(None, stacks=True, **other)

    def test_map_mode_is_exclusive_with_the_other_modes(self):
        for other in ({'shape': True}, {'fail_first_enable': True}, {'overview': True}, {'stacks': True}):
            with patch.object(run.shutil, 'which') as tools:
                with self.assertRaisesRegex(RuntimeError, 'either'):
                    run.run_probe(None, stack_map=True, **other)
                # Refused before any prerequisite check or session.
                tools.assert_not_called()

    def test_reorder_mode_is_exclusive_with_the_other_modes(self):
        for other in ({'shape': True}, {'fail_first_enable': True}, {'overview': True}, {'stacks': True},
                      {'stack_map': True}):
            with patch.object(run.shutil, 'which') as tools:
                with self.assertRaisesRegex(RuntimeError, 'either'):
                    run.run_probe(None, reorder=True, **other)
                tools.assert_not_called()

    def test_each_flag_selects_its_session_mode(self):
        self.assertEqual(run.probe_mode(), 'normal')
        self.assertEqual(run.probe_mode(fail_first_enable=True), 'failure')
        self.assertEqual(run.probe_mode(shape=True), 'shape')
        self.assertEqual(run.probe_mode(stacks=True), 'stacks')
        self.assertEqual(run.probe_mode(overview=True), 'overview')
        self.assertEqual(run.probe_mode(stack_map=True), 'map')
        self.assertEqual(run.probe_mode(reorder=True), 'reorder')

    def test_map_mode_uses_seven_windows_and_no_forced_animations(self):
        for mode in ('shape', 'stacks', 'map', 'reorder'):
            self.assertEqual(run.window_client(mode), run.SHAPE_WINDOW_CLIENT)
        for mode in ('normal', 'failure', 'overview', None):
            self.assertEqual(run.window_client(mode), run.WINDOW_CLIENT)
        self.assertEqual(run.animations_setting('map'), 'false')
        self.assertEqual(run.animations_setting('reorder'), 'false')
        self.assertEqual(run.animations_setting('normal'), 'false')
        self.assertEqual(run.animations_setting('overview'), 'true')

    def test_probe_selects_the_seven_windows_for_the_same_modes(self):
        # The probe's window names must match the runner's choice of window client.
        source = (run.HERE / 'extension' / 'extension.js').read_text()
        self.assertIn("SEVEN_WINDOW_MODES = ['shape', 'stacks', 'map', 'reorder']", source)
        self.assertEqual(run.SEVEN_WINDOW_MODES, ('shape', 'stacks', 'map', 'reorder'))
        self.assertIn("mode === 'map'", source)
        self.assertIn("mode === 'reorder'", source)

    def test_probe_javascript_syntax_with_gjs_without_loading_imports(self):
        sources = [run.HERE / 'extension' / 'extension.js', run.SHAPE_WINDOW_CLIENT]
        result = subprocess.run(['gjs', '-c',
            'const Gio = imports.gi.Gio; for (const path of ARGV) { '
            'const [ok, bytes] = Gio.File.new_for_path(path).load_contents(null); '
            'if (!ok) throw new Error(path); '
            'Reflect.parse(new TextDecoder().decode(bytes), {target:"module"}); }',
            *map(str, sources)], capture_output=True, text=True, timeout=15)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_shape_window_client_opens_seven_windows(self):
        source = run.SHAPE_WINDOW_CLIENT.read_text()
        self.assertIn("['P', 'Q', 'R', 'S', 'T', 'U', 'V']", source)

if __name__ == '__main__':
    unittest.main()
