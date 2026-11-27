"""Build/check the minimal GNOME extension archive without installing it."""

import argparse
import json
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile
import zlib

ROOT = Path(__file__).resolve().parents[1]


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


def validate_archive(path, expected_metadata=None):
    """Read only; never extract or execute an unvalidated archive."""
    try:
        with zipfile.ZipFile(path) as archive:
            names = archive.namelist()
            if len(names) != len(set(names)):
                raise PackageError('Duplicate archive entries')
            if set(names) != {'metadata.json', 'extension.js'}:
                raise PackageError('Archive must contain exactly metadata.json and extension.js')
            for info in archive.infolist():
                if stat.S_ISLNK(info.external_attr >> 16):
                    raise PackageError('Symbolic links are not allowed')
            if archive.testzip() is not None:
                raise PackageError('Archive CRC check failed')
            metadata = json.loads(archive.read('metadata.json').decode('utf-8'))
            validate_metadata(metadata)
            if expected_metadata is not None and metadata != expected_metadata:
                raise PackageError('Archive metadata differs from source metadata')
            javascript = archive.read('extension.js').decode('utf-8')
            if not javascript.strip():
                raise PackageError('Empty extension entry point')
            return metadata, javascript
    except (OSError, zipfile.BadZipFile, zlib.error, UnicodeError,
            json.JSONDecodeError, RuntimeError) as error:
        raise PackageError(f'Cannot validate archive: {error}') from error


def check_package(path):
    expected = json.loads((ROOT / 'metadata.json').read_text())
    metadata, javascript = validate_archive(path, expected)
    # Parse in the actual JS runtime without executing imports or extension code.
    with tempfile.TemporaryDirectory(prefix='workspace-package-check-') as name:
        source = Path(name) / 'extension.js'
        source.write_text(javascript)
        subprocess.run([
            'gjs', '-c',
            'const [ok,bytes]=imports.gi.GLib.file_get_contents(ARGV[0]); '
            'if(!ok)throw new Error("Cannot read entry point"); '
            'Reflect.parse(new TextDecoder().decode(bytes), {target:"module"});',
            str(source),
        ], check=True)
    return metadata


def package():
    metadata = json.loads((ROOT / 'metadata.json').read_text())
    validate_metadata(metadata)
    with tempfile.TemporaryDirectory(prefix='workspace-package-') as name:
        staging = Path(name) / 'extension'
        staging.mkdir()
        shutil.copy2(ROOT / 'dist' / 'extension.js', staging / 'extension.js')
        shutil.copy2(ROOT / 'metadata.json', staging / 'metadata.json')
        subprocess.run(['gnome-extensions', 'pack', str(staging), '--out-dir', name], check=True)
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
