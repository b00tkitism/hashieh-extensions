import json
from datetime import datetime, timezone
from pathlib import Path
import subprocess
import tarfile

root = Path('/dev/shm/ba-ai')
evidence = Path(__file__).resolve().parent
stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
manifest = {}
destination = evidence / f'source-{stamp}.tar.gz'
with tarfile.open(destination, 'w:gz') as archive:
    for project in ('affine', 'extensions'):
        checkout = root / project
        def git(*args):
            return subprocess.check_output(['git', *args], cwd=checkout)
        files = set(git('ls-files', '--modified', '--others', '--exclude-standard', '-z').decode().split('\0')) - {''}
        manifest[project] = {
            'head': git('rev-parse', 'HEAD').decode().strip(),
            'branch': git('branch', '--show-current').decode().strip(),
            'files': sorted(files),
        }
        for name in sorted(files):
            path = checkout / name
            if not path.is_file() or path.is_symlink():
                raise RuntimeError(f'Unsupported source entry: {path}')
            archive.add(path, arcname=f'{project}/{name}', recursive=False)
(evidence / f'source-{stamp}.json').write_text(json.dumps(manifest, indent=2) + '\n')
print(destination)
