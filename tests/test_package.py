import importlib.util
import json
import re
from pathlib import Path
import stat
import struct
import subprocess
import sys
import tempfile
import unittest
import zipfile

SPEC = importlib.util.spec_from_file_location('package_extension',
    Path(__file__).resolve().parents[1] / 'scripts' / 'package_extension.py')
package = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(package)


# Minimal valid content per file type for the fixture archive.
FIXTURE_CONTENT = {'js': 'export {};', 'xml': '<schemalist/>', 'css': '.test {}'}


class PackageTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / 'extension.zip'
        self.metadata = {'uuid': 'test@local.invalid', 'name': 'Test',
                         'description': 'Test fixture', 'shell-version': ['51']}

    def write_archive(self, entries=None, metadata=None, javascript='export default class Test {}',
                      omit=(), compression=zipfile.ZIP_STORED, raw_metadata=None):
        """Write a complete package unless entries are omitted or added."""
        with zipfile.ZipFile(self.path, 'w', compression=compression) as archive:
            archive.writestr('metadata.json', raw_metadata if raw_metadata is not None
                             else json.dumps(metadata or self.metadata))
            if javascript is not None:
                archive.writestr('extension.js', javascript)
            for name in sorted(package.PACKAGE_FILES - {'metadata.json', 'extension.js'} - set(omit)):
                archive.writestr(name, FIXTURE_CONTENT[name.rsplit('.', 1)[-1]])
            for name, value in entries or []:
                archive.writestr(name, value)

    def test_valid_archive_and_source_metadata(self):
        self.write_archive()
        metadata, sources = package.validate_archive(self.path, self.metadata)
        self.assertEqual(metadata, self.metadata)
        self.assertIn('export default', sources['extension.js'])
        self.assertEqual(set(sources), {name for name in package.PACKAGE_FILES if name.endswith('.js')})

    def test_missing_runtime_module_or_schema_rejected(self):
        for name in sorted(package.PACKAGE_FILES - {'metadata.json', 'extension.js'}):
            with self.subTest(name=name):
                self.write_archive(omit=[name])
                with self.assertRaisesRegex(package.PackageError, 'exactly'):
                    package.validate_archive(self.path)

    def test_unexpected_directory_entry_rejected(self):
        self.write_archive(entries=[('node_modules/', '')])
        with self.assertRaisesRegex(package.PackageError, 'directory'):
            package.validate_archive(self.path)
        self.write_archive(entries=[('gnome/', ''), ('schemas/', '')])
        package.validate_archive(self.path)

    def test_empty_secondary_module_rejected(self):
        self.write_archive(omit=['workspaceModel.js'], entries=[('workspaceModel.js', ' ')])
        with self.assertRaisesRegex(package.PackageError, 'Empty JavaScript module'):
            package.validate_archive(self.path)

    def test_relative_imports_must_name_packaged_modules(self):
        cases = (
            ("import {A} from './workspaceModel.js';", None),
            ("import {A} from './gnome/workspaceBinding.js';\nexport {B} from \"./changeNotifier.js\";", None),
            ("const m = await import('./panel/panelIndicatorLayout.js');", None),
            ("import Gio from 'gi://Gio';\nimport * as Main from 'resource:///org/gnome/shell/ui/main.js';", None),
            ("import {A} from './missing.js';", './missing.js'),
            ("export * from './gnome/missing.js';", './gnome/missing.js'),
            ("const m = await import( '../outside.js');", '../outside.js'),
        )
        for javascript, missing in cases:
            with self.subTest(javascript=javascript):
                self.write_archive(javascript=javascript)
                if missing is None:
                    package.validate_archive(self.path)
                else:
                    with self.assertRaisesRegex(package.PackageError, 'not packaged: ' + re.escape(missing)):
                        package.validate_archive(self.path)

    def test_relative_import_resolves_from_the_importing_module(self):
        # gnome/x.js importing './workspaceModel.js' means gnome/workspaceModel.js.
        self.write_archive(omit=['gnome/keybindings.js'],
                           entries=[('gnome/keybindings.js', "import {M} from './workspaceModel.js';")])
        with self.assertRaisesRegex(package.PackageError, 'gnome/keybindings.js imports'):
            package.validate_archive(self.path)
        self.write_archive(omit=['gnome/keybindings.js'],
                           entries=[('gnome/keybindings.js', "import {M} from '../workspaceModel.js';")])
        package.validate_archive(self.path)

    def test_empty_stylesheet_rejected(self):
        # Its absence is covered by test_missing_runtime_module_or_schema_rejected.
        self.assertIn('stylesheet.css', package.PACKAGE_FILES)
        self.write_archive(omit=['stylesheet.css'], entries=[('stylesheet.css', ' \n')])
        with self.assertRaisesRegex(package.PackageError, 'Empty stylesheet'):
            package.validate_archive(self.path)

    def test_missing_entry_point_rejected(self):
        self.write_archive(javascript=None)
        with self.assertRaises(package.PackageError):
            package.validate_archive(self.path)

    def test_unexpected_or_unsafe_entries_rejected(self):
        for name in ('../outside.js', '/absolute.js', 'node_modules/secret', 'extension.ts'):
            with self.subTest(name=name):
                self.write_archive(entries=[(name, 'unexpected')])
                with self.assertRaises(package.PackageError):
                    package.validate_archive(self.path)

    def test_duplicate_entries_rejected(self):
        with self.assertWarnsRegex(UserWarning, 'Duplicate name'):
            self.write_archive(entries=[('extension.js', 'duplicate')])
        with self.assertRaisesRegex(package.PackageError, 'Duplicate'):
            package.validate_archive(self.path)

    def test_symlink_rejected(self):
        self.write_archive(javascript=None)
        info = zipfile.ZipInfo('extension.js')
        info.create_system = 3
        info.external_attr = (stat.S_IFLNK | 0o777) << 16
        with zipfile.ZipFile(self.path, 'a') as archive:
            archive.writestr(info, '/unrelated/file')
        with self.assertRaisesRegex(package.PackageError, 'Symbolic'):
            package.validate_archive(self.path)

    def test_invalid_or_missing_metadata_rejected(self):
        for field, value in (('uuid', '../bad@uuid'), ('name', ''), ('description', None),
                             ('shell-version', ['51', '52'])):
            with self.subTest(field=field):
                metadata = dict(self.metadata, **{field: value})
                self.write_archive(metadata=metadata)
                with self.assertRaises(package.PackageError):
                    package.validate_archive(self.path)

    def test_mismatching_source_metadata_rejected(self):
        self.write_archive(metadata=dict(self.metadata, name='Changed'))
        with self.assertRaisesRegex(package.PackageError, 'differs'):
            package.validate_archive(self.path, self.metadata)

    def test_corrupt_zip_and_empty_source_rejected(self):
        self.path.write_bytes(b'not a zip')
        with self.assertRaises(package.PackageError):
            package.validate_archive(self.path)
        self.write_archive(javascript=' ')
        with self.assertRaises(package.PackageError):
            package.validate_archive(self.path)

    def test_invalid_metadata_json_and_non_object_rejected(self):
        for metadata in ('{invalid', 'null', '[]'):
            with self.subTest(metadata=metadata):
                self.write_archive(raw_metadata=metadata)
                with self.assertRaises(package.PackageError):
                    package.validate_archive(self.path)

    def test_non_utf8_entry_point_rejected(self):
        self.write_archive(javascript=b'\xff')
        with self.assertRaises(package.PackageError):
            package.validate_archive(self.path)

    def write_corrupt_deflate_archive(self):
        metadata = json.loads((package.ROOT / 'metadata.json').read_text())
        self.write_archive(metadata=metadata, compression=zipfile.ZIP_DEFLATED)
        data = bytearray(self.path.read_bytes())
        name_length, extra_length = struct.unpack_from('<HH', data, 26)
        # Keep ZIP headers intact; use the reserved DEFLATE block type (BTYPE=3).
        data[30 + name_length + extra_length] = 0xff
        self.path.write_bytes(data)

    def test_corrupt_deflate_stream_rejected_as_package_error(self):
        self.write_corrupt_deflate_archive()
        with self.assertRaisesRegex(package.PackageError, 'Cannot validate archive'):
            package.validate_archive(self.path)

    def test_cli_reports_corrupt_deflate_stream_without_traceback(self):
        self.write_corrupt_deflate_archive()
        result = subprocess.run([sys.executable, SPEC.origin, '--check', str(self.path)],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 1)
        self.assertIn('Package check failed: Cannot validate archive', result.stderr)
        self.assertNotIn('Traceback', result.stderr)

    def test_cli_returns_failure_for_corrupt_archive(self):
        self.path.write_bytes(b'not a zip')
        result = subprocess.run([sys.executable, SPEC.origin, '--check', str(self.path)],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 1)
        self.assertIn('Package check failed', result.stderr)

    def test_cli_parses_valid_source_without_loading_shell_imports(self):
        metadata = json.loads((package.ROOT / 'metadata.json').read_text())
        self.write_archive(metadata=metadata, javascript=(
            "import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';\n"
            'export default class Test extends Extension {}'))
        result = subprocess.run([sys.executable, SPEC.origin, '--check', str(self.path)],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Package validated', result.stdout)

    def test_cli_returns_failure_for_invalid_javascript(self):
        metadata = json.loads((package.ROOT / 'metadata.json').read_text())
        self.write_archive(metadata=metadata, javascript='export default class Test {')
        result = subprocess.run([sys.executable, SPEC.origin, '--check', str(self.path)],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 1)
        self.assertIn('Package check failed', result.stderr)


    def test_cli_returns_failure_for_invalid_secondary_module(self):
        metadata = json.loads((package.ROOT / 'metadata.json').read_text())
        self.write_archive(metadata=metadata, omit=['gnome/keybindings.js'],
                           entries=[('gnome/keybindings.js', 'export class Broken {')])
        result = subprocess.run([sys.executable, SPEC.origin, '--check', str(self.path)],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 1)
        self.assertIn('Package check failed', result.stderr)

if __name__ == '__main__':
    unittest.main()
