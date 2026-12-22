#!/bin/bash
set -euo pipefail

evidence=$(cd "$(dirname "$0")" && pwd)
host=root@192.168.186.149
template=/var/tmp/ba-check-Nh7rqjSR/home
stage=$(ssh -o BatchMode=yes -o ConnectTimeout=8 "$host" 'mktemp -d /dev/shm/ba-ai-android.XXXXXXXX')
[[ "$stage" =~ ^/dev/shm/ba-ai-android\.[a-zA-Z0-9]{8}$ ]]
record="$evidence/android-stage-$(date -u +%Y%m%dT%H%M%SZ).txt"
set -o noclobber
printf 'host=%s\nstage=%s\ntemplate=%s\nadb_port=5171\nserial=emulator-5588\nproject=betteraffine-ai-android\n' \
  "$host" "$stage" "$template" | tee "$record"
ssh -o BatchMode=yes "$host" bash -s -- "$stage" "$template" <<'REMOTE'
set -euo pipefail
stage=$1
template=$2
test "$(stat -c %u "$template")" = 54872
test -x "$template/sdk/emulator/emulator"
test -x "$template/sdk/platform-tools/adb"
test -f "$template/.android/avd/ba.avd/config.ini"
if ss -ltn | grep -Eq ':(5171|5588|5589) '; then
  printf 'Isolated Android ports are already in use\n' >&2
  exit 1
fi
printf 'project=betteraffine-ai-android\nserial=emulator-5588\nadb_port=5171\n' > "$stage/ownership.txt"
install -d -m 700 -o 54872 -g 54872 "$stage/home"
chmod 755 "$stage"
cd "$stage/home"
exec setpriv --reuid=54872 --regid=54872 --groups=kvm --no-new-privs \
  env -i HOME="$PWD" USER=builder LOGNAME=builder LANG=C.UTF-8 PATH=/usr/bin:/bin \
  bash -se -- "$template" <<'BUILD'
set -euo pipefail
template=$1
mkdir -p .android/avd/ba-ai.avd tmp
chmod 700 tmp
ln -s "$template/sdk" sdk
sed -e 's/^AvdId = ba$/AvdId = ba-ai/' \
    -e 's/^avd.ini.displayname = ba$/avd.ini.displayname = ba-ai/' \
    -e 's/^hw.cpu.ncore = 4$/hw.cpu.ncore = 2/' \
    "$template/.android/avd/ba.avd/config.ini" > .android/avd/ba-ai.avd/config.ini
printf 'avd.ini.encoding=UTF-8\npath=%s/.android/avd/ba-ai.avd\npath.rel=avd/ba-ai.avd\ntarget=android-36\n' "$HOME" > .android/avd/ba-ai.ini
export PATH="$HOME/sdk/emulator:$HOME/sdk/platform-tools:$PATH"
export ANDROID_HOME="$HOME/sdk" ANDROID_SDK_ROOT="$HOME/sdk" ANDROID_ADB_SERVER_PORT=5171
export ANDROID_EMULATOR_HOME="$HOME/.android" ANDROID_AVD_HOME="$HOME/.android/avd"
export TMPDIR="$HOME/tmp" XDG_RUNTIME_DIR="$HOME/tmp"
adb -P 5171 start-server
test -z "$(adb -P 5171 devices | tail -n +2)"
nohup emulator -avd ba-ai -port 5588 -gpu swiftshader -no-snapshot \
  -no-boot-anim -no-window -no-audio -no-metrics -no-skin \
  -camera-back none -camera-front none -cores 2 -memory 2048 \
  > "$HOME/boot.log" 2>&1 < /dev/null &
pid=$!
printf '%s\n' "$pid" > "$HOME/emulator.pid"
printf 'pid=%s\n' "$pid"
kill -0 "$pid"
BUILD
REMOTE
printf 'Stage record: %s\n' "$record"
