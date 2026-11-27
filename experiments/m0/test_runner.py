"""Safety checks for the M0 launcher, without starting GNOME Shell."""

import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import run


class IsolationTests(unittest.TestCase):
    def test_wrong_shell_version_refused_before_isolation_or_settings(self):
        with patch.object(run.shutil, 'which', return_value='/tool'):
            with patch.object(subprocess, 'check_output', return_value='GNOME Shell 52.0'):
                with patch.object(run, 'isolated_environment') as prepare:
                    with self.assertRaisesRegex(RuntimeError, 'GNOME 51 required'):
                        run.run_probe(None)
                    prepare.assert_not_called()

    def test_missing_prerequisite_returns_failure(self):
        with patch.object(run.shutil, 'which', return_value=None):
            with self.assertRaisesRegex(RuntimeError, 'Missing prerequisite'):
                run.run_probe(None)

    def test_private_environment_does_not_modify_parent(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            with patch.dict(os.environ, {
                'DISPLAY': ':99', 'WAYLAND_DISPLAY': 'host-wayland',
                'DBUS_SESSION_BUS_ADDRESS': 'host-bus', 'GSETTINGS_BACKEND': 'dconf',
                'XDG_CONFIG_HOME': '/host-config',
            }):
                original = dict(os.environ)
                env = run.isolated_environment(root)
                self.assertEqual(dict(os.environ), original)
                self.assertNotIn('DISPLAY', env)
                self.assertNotIn('WAYLAND_DISPLAY', env)
                self.assertNotIn('DBUS_SESSION_BUS_ADDRESS', env)
                self.assertEqual(env['GSETTINGS_BACKEND'], 'keyfile')
                self.assertEqual(Path(env['XDG_CONFIG_HOME']).parent, root)
                self.assertEqual(Path(env['XDG_RUNTIME_DIR']).stat().st_mode & 0o777, 0o700)
                self.assertEqual((root / 'runtime' / 'm0-owner').read_text(),
                                 env['WORKSPACE_EXTENDER_M0_TOKEN'])

    def test_separate_runs_have_distinct_markers_and_paths(self):
        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            first = run.isolated_environment(Path(a))
            second = run.isolated_environment(Path(b))
            self.assertNotEqual(first['WORKSPACE_EXTENDER_M0_TOKEN'], second['WORKSPACE_EXTENDER_M0_TOKEN'])
            self.assertNotEqual(first['XDG_RUNTIME_DIR'], second['XDG_RUNTIME_DIR'])

    def test_direct_session_entry_refuses_host_environment_before_launch(self):
        with tempfile.TemporaryDirectory() as name:
            with patch.dict(os.environ, {'XDG_RUNTIME_DIR': '/host-runtime'}):
                with patch.object(subprocess, 'run') as launch:
                    with self.assertRaisesRegex(RuntimeError, 'isolated parent'):
                        run.run_session(Path(name))
                    launch.assert_not_called()

    def test_mismatching_marker_refused_before_settings_change(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            env = run.isolated_environment(root)
            env['DBUS_SESSION_BUS_ADDRESS'] = 'private-test-bus'
            (root / 'runtime' / 'm0-owner').write_text('wrong marker')
            with patch.dict(os.environ, env, clear=True):
                with patch.object(subprocess, 'run') as launch:
                    with self.assertRaisesRegex(RuntimeError, 'isolated parent'):
                        run.run_session(root)
                    launch.assert_not_called()

    def test_stop_reaps_own_child_and_is_repeatable(self):
        child = subprocess.Popen([sys.executable, '-c', 'import signal; signal.pause()'])
        try:
            run.stop(child)
            self.assertIsNotNone(child.poll())
            run.stop(child)
            run.stop(None)
        finally:
            if child.poll() is None:
                child.kill()
                child.wait()


if __name__ == '__main__':
    unittest.main()
