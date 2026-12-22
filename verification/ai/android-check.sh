#!/bin/bash
set -euo pipefail

fork=$(realpath "${1:?Pass the candidate AFFiNE checkout}")
script=${2:-android-chat.mjs}
[[ "$script" =~ ^android-[a-z-]+\.mjs$ ]]
evidence=$(cd "$(dirname "$0")" && pwd)
test -f "$evidence/$script"
export BA_ANDROID_STAGE=${BA_ANDROID_STAGE:?Pass the owned Android stage directory}
[[ "$BA_ANDROID_STAGE" =~ ^/dev/shm/ba-ai-android\.[a-zA-Z0-9]{8}$ ]]
bash "$evidence/android-runner.sh" <<'SH'
test "$ANDROID_SERIAL" = emulator-5588
kill -0 "$(cat emulator.pid)"
test "$(adb -P 5171 -s "$ANDROID_SERIAL" shell getprop ro.kernel.qemu </dev/null)" = 1
test "$(adb -P 5171 -s "$ANDROID_SERIAL" shell settings get global airplane_mode_on </dev/null)" = 1
SH
control=$(mktemp -d /tmp/opencode/ba-ai-android-control.XXXXXXXX)
cleanup() {
  ssh -S "$control/socket" -O exit root@192.168.186.149 2>/dev/null || true
  rmdir "$control"
}
trap cleanup EXIT
ssh -fNM -S "$control/socket" -o BatchMode=yes -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:15171:127.0.0.1:5171 root@192.168.186.149
export PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH
export BA_ANDROID_PORT=15171 BA_ANDROID_SERIAL=emulator-5588
node "$evidence/$script" "$fork"
