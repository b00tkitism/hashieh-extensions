#!/bin/bash
set -euo pipefail

root=$(realpath "${1:?Pass the candidate AFFiNE checkout}")
label=${2:?Pass a unique evidence label}
[[ "$label" =~ ^[a-zA-Z0-9-]+$ ]]
if [[ ${BA_A11Y_SESSION:-} != 1 ]]; then
  unset AT_SPI_BUS_ADDRESS DBUS_STARTER_ADDRESS DBUS_STARTER_BUS_TYPE
  exec dbus-run-session -- xvfb-run -a -s '-screen 0 1280x1024x24' \
    env BA_A11Y_SESSION=1 bash "$0" "$root" "$label"
fi
test -n "$DISPLAY"
test -n "$DBUS_SESSION_BUS_ADDRESS"
evidence=$(cd "$(dirname "$0")" && pwd)
output="$evidence/orca-$label"
test ! -e "$output"
mkdir "$output"
scratch=$(mktemp -d /dev/shm/ba-ai-orca.XXXXXXXX)
stop_process() {
  local pid=$1
  kill "$pid" 2>/dev/null || true
  for attempt in $(seq 1 20); do
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep .1
  done
  kill -KILL "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
}
cleanup() {
  for pid in ${orca_pid:-} ${speech_pid:-} ${window_pid:-}; do
    stop_process "$pid"
  done
  if mountpoint -q "$scratch/runtime/doc"; then
    fusermount3 -u "$scratch/runtime/doc"
  fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT
export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-${XDG_CACHE_HOME:-$HOME/.cache}/ms-playwright}"
export XDG_CONFIG_HOME="$scratch/config"
export XDG_CACHE_HOME="$scratch/cache"
export XDG_RUNTIME_DIR="$scratch/runtime"
export GSETTINGS_BACKEND=memory
export NO_AT_BRIDGE=0
export GTK_MODULES=gail:atk-bridge
mkdir -p "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" "$XDG_RUNTIME_DIR" "$scratch/speech" "$scratch/modules" "$output/speech"
chmod 700 "$XDG_RUNTIME_DIR"
dbus-update-activation-environment DISPLAY XAUTHORITY XDG_RUNTIME_DIR XDG_CONFIG_HOME XDG_CACHE_HOME
ln -s /usr/lib/speech-dispatcher-modules/sd_dummy "$scratch/modules/sd_dummy"
printf 'AddModule "dummy" "sd_dummy" ""\nDefaultModule "dummy"\nAudioOutputMethod "alsa"\nAudioALSADevice "null"\nLogLevel 3\n' > "$scratch/speech/speechd.conf"
speech-dispatcher -s -C "$scratch/speech" -m "$scratch/modules" -S "$scratch/speech.sock" -P "$scratch/speech.pid" \
  -L "$output/speech" -t 0 > "$output/speech-start.log" 2>&1 &
speech_pid=$!
export SPEECHD_ADDRESS="unix_socket:$scratch/speech.sock"
xfwm4 --compositor=off > "$output/window-manager.log" 2>&1 &
window_pid=$!
orca -u "$scratch/orca" -e speech -d braille --debug-file "$output/orca.log" --debug \
  > "$output/orca-start.log" 2>&1 &
orca_pid=$!
for attempt in $(seq 1 50); do
  kill -0 "$orca_pid"
  kill -0 "$speech_pid"
  if [[ -S "$scratch/speech.sock" && -s "$output/orca.log" ]]; then break; fi
  sleep .2
done
test -S "$scratch/speech.sock"
test -s "$output/orca.log"
export BA_ORCA_LOG="$output/orca.log"
export BA_AI_OUTPUT_DIR="$output/browser"
node "$evidence/mobile-app-browser.mjs" "$root" --headed --chromium-only
stop_process "$orca_pid"
orca_pid=
node --input-type=module - "$output/orca.log" <<'JS'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const lines = (await readFile(process.argv[2], 'utf8')).split('\n').filter(line => line.includes('SPEECH OUTPUT:'));
const labels = ['AFFiNE AI', 'Retry button', 'Message to AI entry', 'Send message button', 'AI preferences button', 'Chat history collapsed button', 'Chat historyAFFiNE AI is loading history', 'Close chat history button', 'Retry button', 'Synthetic history one button'];
let position = -1;
for (const label of labels) {
  const found = lines.findIndex((line, index) => index > position && line.includes(label));
  assert(found >= 0, 'Missing ordered Orca announcement: ' + label);
  position = found;
  console.log(lines[found]);
}
console.log(JSON.stringify({actualOrcaAnnouncements: labels, audioSink: 'dummy/ALSA null', realProvider: false}));
JS
printf 'Real Orca/AT-SPI announcements verified; dummy audio sink, no audible speech qualification.\n'
