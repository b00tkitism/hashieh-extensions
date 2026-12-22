#!/bin/bash
set -euo pipefail

fork=$(realpath "${1:?Pass the active fork}")
label=${2:?Pass a unique evidence label}
evidence=$(cd "$(dirname "$0")" && pwd)
build=${BA_AI_BUILD:?Pass the renderer identity}
expected=${BA_ANDROID_APK_SHA:?Pass the installed APK digest}
test_expected=${BA_ANDROID_TEST_APK_SHA:?Pass the installed test APK digest}
baseline=${BA_RECOVERY_BASE_REPORT:?Pass the existing native recovery report}
boards=${BA_BOARD_BASE_REPORT:?Pass the existing native board report}
[[ "$label" =~ ^[a-z0-9-]+$ ]]
[[ "$build" =~ ^aiwork[0-9]{3}$ ]]
[[ "$expected" =~ ^[a-f0-9]{64}$ ]]
[[ "$test_expected" =~ ^[a-f0-9]{64}$ ]]
test -f "$baseline"
test -f "$boards"
export BA_AI_BUILD BA_ANDROID_APK_SHA

for check in identity layout instrumentation chat editor plugins boards drafts cold reopen; do
  test ! -e "$evidence/$label-$check.log"
  test ! -e "$evidence/$label-$check"
done

run_logged() {
  local check=$1
  shift
  local log="$evidence/$label-$check.log"
  set +e
  "$@" >"$log" 2>&1
  local result=$?
  set -e
  printf '\nexit %s\n' "$result" >>"$log"
  tail -n 18 "$log"
  test "$result" = 0
}

run_browser() {
  local check=$1 script=$2
  BA_AI_OUTPUT_DIR="$evidence/$label-$check" run_logged "$check" \
    bash "$evidence/android-check.sh" "$fork" "$script"
}

{
  printf 'expected=%q\ntest_expected=%q\n' "$expected" "$test_expected"
  cat <<'SH'
test "$ANDROID_SERIAL" = emulator-5588
kill -0 "$(cat emulator.pid)"
test "$(adb -P 5171 -s "$ANDROID_SERIAL" shell settings get global airplane_mode_on </dev/null)" = 1
for package in ir.abnoos.betteraffine ir.abnoos.betteraffine.test; do
  installed=$(adb -P 5171 -s "$ANDROID_SERIAL" shell pm path "$package" </dev/null)
  actual=$(adb -P 5171 -s "$ANDROID_SERIAL" shell sha256sum "${installed#package:}" </dev/null)
  if [[ "$package" == *.test ]]; then wanted=$test_expected; else wanted=$expected; fi
  test "${actual%% *}" = "$wanted"
  printf '%s SHA-256: %s\n' "$package" "$wanted"
done
adb -P 5171 -s "$ANDROID_SERIAL" shell dumpsys package ir.abnoos.betteraffine </dev/null | grep -E 'versionCode=|firstInstallTime='
SH
} | run_logged identity bash "$evidence/android-runner.sh"

BA_RECOVERY_PHASE=layout BA_RECOVERY_BASE_BUILD=aiwork021 \
  BA_RECOVERY_REPORT="$baseline" run_browser layout android-draft-recovery.mjs

run_logged instrumentation bash "$evidence/android-runner.sh" <<'SH'
result=$(adb -P 5171 -s "$ANDROID_SERIAL" shell am instrument -w ir.abnoos.betteraffine.test/androidx.test.runner.AndroidJUnitRunner </dev/null)
printf '%s\n' "$result"
printf '%s\n' "$result" | grep -Fx 'OK (18 tests)'
adb -P 5171 -s "$ANDROID_SERIAL" shell am start -W -n ir.abnoos.betteraffine/app.affine.pro.MainActivity </dev/null
SH

run_browser chat android-chat.mjs
run_browser editor android-editor.mjs
BA_PLUGIN_PHASE=offline run_browser plugins android-plugins.mjs
BA_BOARD_PHASE=reopen BA_BOARD_REPORT="$boards" run_browser boards android-whiteboards.mjs
BA_RECOVERY_PHASE=workflow run_browser drafts android-draft-recovery.mjs
run_logged cold bash "$evidence/android-cold-restart.sh"
BA_RECOVERY_PHASE=reopen BA_RECOVERY_BASE_BUILD="$build" \
  BA_RECOVERY_REPORT="$evidence/$label-drafts/report.json" \
  run_browser reopen android-draft-recovery.mjs
