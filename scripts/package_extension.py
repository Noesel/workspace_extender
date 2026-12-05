"""Build/check the minimal GNOME extension archive without installing it."""

import argparse
import json
from pathlib import Path
import posixpath
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile
import zlib

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_ID = 'org.gnome.shell.extensions.workspace-extender'
SCHEMA_FILE = f'{SCHEMA_ID}.gschema.xml'
# Compiled runtime modules below dist/, packaged with the same relative paths.
RUNTIME_MODULES = ('extension.js', 'workspaceModel.js', 'changeNotifier.js',
                   'gnome/workspaceBinding.js', 'gnome/keybindings.js',
                   'gnome/panelIndicator.js', 'panel/panelIndicatorLayout.js',
                   'gnome/overviewIntegration.js', 'gnome/stackMapContent.js',
                   'gnome/stackMapView.js', 'map/stackMapLayout.js')
# GNOME Shell loads stylesheet.css from the extension directory by itself;
# gnome-extensions pack includes it from the source directory by default
# (checked with gnome-extensions 51.1).
STYLESHEET = 'stylesheet.css'
# gnome-extensions pack ships the schema source only; gnome-extensions install
# compiles schemas/gschemas.compiled (verified on GNOME 51 in the test VM).
PACKAGE_FILES = frozenset({'metadata.json', STYLESHEET, f'schemas/{SCHEMA_FILE}', *RUNTIME_MODULES})
# Relative module specifiers in static imports/re-exports and dynamic import().
# GNOME resolves them inside the installed extension directory, so each one must
# name a packaged file; GJS syntax parsing alone does not notice a missing module.
RELATIVE_IMPORT = re.compile(r"""\b(?:from|import)\s*\(?\s*(['"])(\.{1,2}/[^'"]+)\1""")


class PackageError(ValueError):
    pass


def validate_metadata(metadata):
    if not isinstance(metadata, dict):
        raise PackageError('Metadata must be a JSON object')
    for key in ('uuid', 'name', 'description'):
        if not isinstance(metadata.get(key), str) or not metadata[key].strip():
            raise PackageError(f'Missing or invalid metadata field: {key}')
    if any(char in metadata['uuid'] for char in '/\\\x00') or '@' not in metadata['uuid']:
        raise PackageError('Invalid extension UUID')
    if metadata.get('shell-version') != ['51']:
        raise PackageError('Only the GNOME 51 test target is declared')


def validate_archive(path, expected_metadata=None, expected_files=PACKAGE_FILES):
    """Read only; never extract or execute an unvalidated archive.

    Returns the metadata and a mapping of every JavaScript entry to its source.
    """
    try:
        with zipfile.ZipFile(path) as archive:
            names = archive.namelist()
            if len(names) != len(set(names)):
                raise PackageError('Duplicate archive entries')
            files = {name for name in names if not name.endswith('/')}
            directories = {name for name in names if name.endswith('/')}
            if files != set(expected_files):
                raise PackageError('Archive must contain exactly: ' + ', '.join(sorted(expected_files)))
            allowed_directories = {f'{parent}/' for name in files for parent in _parents(name)}
            if not directories <= allowed_directories:
                raise PackageError('Unexpected directory entries')
            for info in archive.infolist():
                if stat.S_ISLNK(info.external_attr >> 16):
                    raise PackageError('Symbolic links are not allowed')
            if archive.testzip() is not None:
                raise PackageError('Archive CRC check failed')
            metadata = json.loads(archive.read('metadata.json').decode('utf-8'))
            validate_metadata(metadata)
            if expected_metadata is not None and metadata != expected_metadata:
                raise PackageError('Archive metadata differs from source metadata')
            if not archive.read(STYLESHEET).decode('utf-8').strip():
                raise PackageError(f'Empty stylesheet: {STYLESHEET}')
            sources = {name: archive.read(name).decode('utf-8') for name in sorted(files) if name.endswith('.js')}
            for name, source in sources.items():
                if not source.strip():
                    raise PackageError(f'Empty JavaScript module: {name}')
                for match in RELATIVE_IMPORT.finditer(source):
                    target = posixpath.normpath(posixpath.join(posixpath.dirname(name), match.group(2)))
                    if target not in files:
                        raise PackageError(f'{name} imports a module that is not packaged: {match.group(2)}')
            return metadata, sources
    except (OSError, zipfile.BadZipFile, zlib.error, UnicodeError,
            json.JSONDecodeError, RuntimeError) as error:
        raise PackageError(f'Cannot validate archive: {error}') from error


def _parents(name):
    parts = name.split('/')[:-1]
    return ['/'.join(parts[:index]) for index in range(1, len(parts) + 1)]


def check_package(path, expected_files=PACKAGE_FILES):
    expected = json.loads((ROOT / 'metadata.json').read_text())
    metadata, sources = validate_archive(path, expected, expected_files)
    # Parse in the actual JS runtime without executing imports or extension code.
    with tempfile.TemporaryDirectory(prefix='workspace-package-check-') as name:
        paths = []
        for index, source in enumerate(sources.values()):
            target = Path(name) / f'module-{index}.js'
            target.write_text(source)
            paths.append(str(target))
        subprocess.run([
            'gjs', '-c',
            'for (const path of ARGV) { const [ok,bytes]=imports.gi.GLib.file_get_contents(path); '
            'if(!ok)throw new Error("Cannot read module"); '
            'Reflect.parse(new TextDecoder().decode(bytes), {target:"module"}); }',
            *paths,
        ], check=True)
    return metadata


def package():
    metadata = json.loads((ROOT / 'metadata.json').read_text())
    validate_metadata(metadata)
    with tempfile.TemporaryDirectory(prefix='workspace-package-') as name:
        staging = Path(name) / 'extension'
        staging.mkdir()
        for module in RUNTIME_MODULES:
            target = staging / module
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ROOT / 'dist' / module, target)
        shutil.copy2(ROOT / 'metadata.json', staging / 'metadata.json')
        shutil.copy2(ROOT / STYLESHEET, staging / STYLESHEET)
        subprocess.run(['glib-compile-schemas', '--strict', '--dry-run', str(ROOT / 'schemas')], check=True)
        # gnome-extensions packs only extension.js by default; other modules and
        # subdirectories must be passed as extra sources (top-level names).
        extra = sorted({module.split('/')[0] for module in RUNTIME_MODULES if module != 'extension.js'})
        subprocess.run(['gnome-extensions', 'pack', str(staging), '--out-dir', name,
                        f'--schema={ROOT / "schemas" / SCHEMA_FILE}',
                        *[f'--extra-source={staging / directory}' for directory in extra]], check=True)
        archive = Path(name) / f"{metadata['uuid']}.shell-extension.zip"
        check_package(archive)
        destination = ROOT / 'build' / archive.name
        destination.parent.mkdir(exist_ok=True)
        shutil.copyfile(archive, destination)
    print(f'Package validated: {destination.relative_to(ROOT)}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', type=Path, help='validate an existing package without installing')
    args = parser.parse_args()
    try:
        if args.check:
            check_package(args.check)
            print(f'Package validated: {args.check}')
        else:
            package()
        return 0
    except (PackageError, OSError, ValueError, subprocess.SubprocessError) as error:
        print(f'Package check failed: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
