import hashlib
import json
from pathlib import Path, PurePosixPath
import subprocess
import sys
import tarfile


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


archive_path = Path(sys.argv[1]).resolve()
expected_digest = sys.argv[2]
root = Path(sys.argv[3] if len(sys.argv) > 3 else '/dev/shm/ba-ai').resolve()
require(archive_path.name.endswith('.tar.gz'), 'Expected a source .tar.gz archive')
with archive_path.open('rb') as source_archive:
    digest = hashlib.file_digest(source_archive, 'sha256').hexdigest()
require(digest == expected_digest, 'Source archive digest mismatch')
manifest_path = archive_path.with_name(archive_path.name[:-7] + '.json')
manifest = json.loads(manifest_path.read_text())
require(set(manifest) == {'affine', 'extensions'}, 'Unexpected source projects')
memberships = {}

with tarfile.open(archive_path, 'r:gz') as archive:
    members = archive.getmembers()
    names = [member.name for member in members]
    require(len(names) == len(set(names)), 'Duplicate archive entries')
    require(all(member.isfile() for member in members), 'Non-file archive entry')
    expected_names = set()
    for project, recorded in manifest.items():
        checkout = root / project

        def git(*args):
            return subprocess.check_output(['git', *args], cwd=checkout)

        require(
            git('rev-parse', 'HEAD').decode().strip() == recorded['head'],
            f'{project}: base commit mismatch',
        )
        require(
            git('branch', '--show-current').decode().strip() == recorded['branch'],
            f'{project}: branch mismatch',
        )
        current_files = set(
            git('ls-files', '--modified', '--others', '--exclude-standard', '-z')
            .decode().split('\0')
        ) - {''}
        require(
            sorted(current_files) == recorded['files'],
            f'{project}: current source membership differs from the snapshot',
        )
        for name in current_files:
            relative = PurePosixPath(name)
            require(
                not relative.is_absolute() and '..' not in relative.parts,
                f'{project}: unsafe source path',
            )
            source = checkout / name
            require(source.is_file() and not source.is_symlink(), 'Unsupported source entry')
            entry_name = f'{project}/{name}'
            expected_names.add(entry_name)
            with archive.extractfile(entry_name) as archived:
                require(
                    archived.read() == source.read_bytes(),
                    f'{project}/{name}: source content mismatch',
                )
        memberships[project] = len(current_files)
    require(set(names) == expected_names, 'Archive membership differs from the manifest')

print(json.dumps({
    'archive': str(archive_path),
    'sha256': digest,
    'currentSourceFiles': memberships,
    'exactMembershipAndContents': True,
    'exactBasesAndBranches': True,
}))
