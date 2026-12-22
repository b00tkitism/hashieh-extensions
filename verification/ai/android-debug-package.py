import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED

if not __debug__:
    raise SystemExit('Assertions are required')
fork = Path(sys.argv[1]).resolve()
build = sys.argv[2]
target = Path(sys.argv[3]).resolve()
assert re.fullmatch(r'aiwork[0-9]{3}', build)
assert target.parent.parent == Path('/dev/shm')
assert target.parent.name.startswith('ba-ai-apk.') and not target.exists()
assert not target.parent.is_symlink() and target.parent.stat().st_uid == os.getuid()
evidence = Path(__file__).resolve().parent
shell = evidence.parent / 'BetterAFFiNE-android-arm64-debug.apk'
app = fork / 'packages/frontend/apps/android'
assets = app / 'App/app/src/main/assets'
changed = subprocess.check_output([
    'git', 'diff', '--name-only', '5e28713b78674ba9e276fd86e651952427b2dc8b', '--',
    'packages/frontend/apps/android',
], cwd=fork, text=True).splitlines()
assert changed == ['packages/frontend/apps/android/App/app/build.gradle'], changed
assert f'data-version="{build}"' in (assets / 'public/index.html').read_text()
prefix = 'assets/public/'
files = {prefix + path.relative_to(assets / 'public').as_posix(): path
         for path in (assets / 'public').rglob('*') if path.is_file()}
assert files and not any('affine-plugins/' in name or name.endswith('affine-plugin.json') for name in files)
for path in (app / 'dist').rglob('*'):
    if path.is_file():
        assert path.read_bytes() == files[prefix + path.relative_to(app / 'dist').as_posix()].read_bytes()
with ZipFile(shell) as original:
    registry_bytes = original.read('assets/capacitor.plugins.json')
    registry = assets / 'capacitor.plugins.json'
    for plugin in json.loads(registry_bytes):
        assert plugin['pkg'] in json.loads((app / 'package.json').read_text())['dependencies']
    if not registry.exists():
        with registry.open('xb') as output:
            output.write(registry_bytes)
    assert registry.read_bytes() == registry_bytes
    assert original.read('assets/capacitor.config.json') == (assets / 'capacitor.config.json').read_bytes()

with TemporaryDirectory(dir=target.parent) as directory:
    temporary = Path(directory)
    unsigned = temporary / 'unsigned.apk'
    aligned = temporary / 'aligned.apk'
    with ZipFile(shell) as original, ZipFile(unsigned, 'w') as package:
        for item in original.infolist():
            if not item.filename.startswith(prefix):
                item.extra = b''
                package.writestr(item, original.read(item))
        for name, path in sorted(files.items()):
            package.write(path, name, ZIP_DEFLATED, compresslevel=2)
    subprocess.run(['zipalign', '-p', '4', unsigned, aligned], check=True)
    unsigned.unlink()
    key = temporary / 'emulator.p12'
    environment = dict(os.environ, TEST_PASSWORD=secrets.token_urlsafe(32))
    subprocess.run([
        'keytool', '-genkeypair', '-alias', 'emulator', '-keyalg', 'RSA', '-keysize', '2048',
        '-keystore', key, '-storepass:env', 'TEST_PASSWORD', '-validity', '7',
        '-dname', 'CN=Disposable BetterAFFiNE AI emulator test',
    ], env=environment, check=True)
    subprocess.run([
        'apksigner', 'sign', '--ks', key, '--ks-pass', 'env:TEST_PASSWORD', '--out', target, aligned,
    ], env=environment, check=True)
    subprocess.run(['apksigner', 'verify', '--verbose', target], check=True)
    subprocess.run(['zipalign', '-c', '-p', '4', target], check=True)
    target.chmod(0o600)
    native = {}
    with ZipFile(shell) as original, ZipFile(target) as package:
        assert package.testzip() is None
        assert len(package.namelist()) == len(set(package.namelist()))
        for name in original.namelist():
            if not name.startswith(prefix):
                assert original.read(name) == package.read(name), name
                if name.endswith(('.dex', '.so')):
                    native[name] = hashlib.sha256(package.read(name)).hexdigest()
        assert {name for name in package.namelist() if name.startswith(prefix)} == set(files)
        for name, path in files.items():
            assert package.read(name) == path.read_bytes(), name
    record = {
        'build': build,
        'base': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=fork, text=True).strip(),
        'apk': str(target),
        'sha256': hashlib.sha256(target.read_bytes()).hexdigest(),
        'shellSha256': hashlib.sha256(shell.read_bytes()).hexdigest(),
        'assets': len(files),
        'unchangedNative': native,
        'debugOnly': True,
        'permanentSigningIdentityUsed': False,
        'zipAlignmentBytes': 4096,
    }
    with target.with_suffix('.json').open('x') as output:
        json.dump(record, output, indent=2)
        output.write('\n')
    print(json.dumps(record))
