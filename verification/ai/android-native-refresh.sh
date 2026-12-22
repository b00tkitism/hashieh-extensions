#!/bin/bash
set -euo pipefail

fork=$(realpath "${1:?Pass the candidate AFFiNE checkout}")
build=${2:?Pass the development renderer identity}
label=${3:?Pass a unique two-digit native build label}
reference=$(realpath "${4:?Pass the previous verified native source manifest}")
stage=${BA_ANDROID_BUILD_STAGE:?Pass the owned native build stage}
[[ "$build" =~ ^aiwork[0-9]{3}$ ]]
[[ "$label" =~ ^[0-9]{2}$ ]]
[[ "$stage" =~ ^/dev/shm/ba-ai-android-build\.[a-zA-Z0-9]{8}$ ]]
evidence=$(cd "$(dirname "$0")" && pwd)
assets="$fork/packages/frontend/apps/android/App/app/src/main/assets"
asset_manifest="$evidence/android-renderer-assets-$label.sha256"
native_manifest="$evidence/android-native-inputs-$label.sha256"
test ! -e "$asset_manifest"
test ! -e "$native_manifest"
test -z "$(find "$assets" -type l -print -quit)"

python3 -B - "$fork" "$build" "$reference" "$native_manifest" <<'PY'
import hashlib
import json
from pathlib import Path
import subprocess
import sys

fork, build, reference, destination = sys.argv[1:]
root = Path(fork)
prefix = 'packages/frontend/apps/android/App/'
recorded = dict((name, digest) for digest, name in (line.split('  ', 1) for line in Path(reference).read_text().splitlines()))
files = set(subprocess.check_output(['git', 'ls-files', '--cached', '--modified', '--others', '--exclude-standard', '-z', '--', prefix], cwd=root).decode().split('\0')) - {''}
checked = []
for name in sorted(files):
    if '/app/src/main/assets/' in name:
        continue
    path = root / name
    assert path.is_file() and not path.is_symlink(), name
    key = './' + name.removeprefix(prefix)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    assert recorded.get(key) == digest, f'Native source changed; an assets-only refresh is not valid: {key}'
    checked.append(f'{digest}  {key}\n')
assert len(checked) > 20
for name in ['capacitor.config.json', 'capacitor.plugins.json']:
    key = './app/src/main/assets/' + name
    path = root / prefix / 'app/src/main/assets' / name
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    assert recorded.get(key) == digest, f'Native bridge configuration changed: {name}'
    checked.append(f'{digest}  {key}\n')
public = root / prefix / 'app/src/main/assets/public'
assert build in (public / 'index.html').read_text()
assert not any(path.name.endswith('manifest.json') and 'plugins' in path.parts for path in public.rglob('*') if path.is_file())
with Path(destination).open('x') as output:
    output.writelines(checked)
print(json.dumps({'unchangedNativeInputs': len(checked), 'renderer': build, 'zeroBundledPluginManifests': True}))
PY
(cd "$assets" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum) > "$asset_manifest"

ssh -o BatchMode=yes root@192.168.186.59 "bash -se -- '$stage' '$label'" <<'SH'
set -euo pipefail
stage=$1
label=$2
test "$(head -n1 "$stage/ownership.txt")" = project=betteraffine-ai-android-build
test "$(stat -c %u "$stage/home")" = 54872
shopt -s nullglob
for file in "$stage"/pid-*; do
  previous=${file##*-}
  test -s "$stage/exit-code-$previous"
done
running=$(ps -eo uid,pid,args | awk -v stage="$stage" '$1 == 54872 && index($0, stage) && /Gradle|gradle|android-native-compile/')
test -z "$running"
for path in "$stage/pid-$label" "$stage/exit-code-$label" "$stage/build-$label.log" "$stage/home/incoming-assets-$label" "$stage/home/assets-before-$label" "$stage/home/renderer-assets-$label.sha256" "$stage/home/native-inputs-$label.sha256"; do
  test ! -e "$path"
done
mkdir "$stage/home/incoming-assets-$label"
chown 54872:54872 "$stage/home/incoming-assets-$label"
SH

rsync -rltog --chown=54872:54872 -- "$assets/" "root@192.168.186.59:$stage/home/incoming-assets-$label/"
scp -q -- "$asset_manifest" "root@192.168.186.59:$stage/home/renderer-assets-$label.sha256"
scp -q -- "$native_manifest" "root@192.168.186.59:$stage/home/native-inputs-$label.sha256"

ssh -o BatchMode=yes root@192.168.186.59 "bash -se -- '$stage' '$label' '$build'" <<'SH'
set -euo pipefail
stage=$1
label=$2
build=$3
home="$stage/home"
app="$home/source/packages/frontend/apps/android/App"
test "$(head -n1 "$stage/ownership.txt")" = project=betteraffine-ai-android-build
test "$(stat -c %u "$home")" = 54872
test ! -e "$stage/pid-$label"
test ! -e "$stage/exit-code-$label"
(cd "$app" && sha256sum -c "$home/native-inputs-$label.sha256") > "$stage/native-input-check-$label.log"
(cd "$home/incoming-assets-$label" && sha256sum -c "$home/renderer-assets-$label.sha256") > "$stage/asset-check-$label.log"
test "$(find "$home/incoming-assets-$label" -type f | wc -l)" = "$(wc -l < "$home/renderer-assets-$label.sha256")"
grep -q "$build" "$home/incoming-assets-$label/public/index.html"
mv "$app/app/src/main/assets" "$home/assets-before-$label"
mv "$home/incoming-assets-$label" "$app/app/src/main/assets"
set -C
nohup setpriv --reuid=54872 --regid=54872 --clear-groups --no-new-privs \
  env -i HOME="$home" USER=builder LOGNAME=builder LANG=C.UTF-8 PATH=/usr/bin:/bin \
  bash "$home/android-native-compile.sh" "$label" \
  > "$stage/build-$label.log" 2>&1 < /dev/null &
pid=$!
printf '%s\n' "$pid" > "$stage/pid-$label"
printf 'Native build %s launched: PID %s, renderer %s, stage %s\n' "$label" "$pid" "$build" "$stage"
sleep 1
if kill -0 "$pid" 2>/dev/null; then
  ps -p "$pid" -o pid,uid,etimes,args
else
  test -s "$stage/exit-code-$label"
  exit "$(cat "$stage/exit-code-$label")"
fi
SH
