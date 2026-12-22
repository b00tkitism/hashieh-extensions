#!/bin/bash
set -euo pipefail

expected=${BA_ANDROID_APK_SHA:?Pass the exact installed development APK SHA-256}
[[ "$expected" =~ ^[a-f0-9]{64}$ ]]
evidence=$(cd "$(dirname "$0")" && pwd)
{
  printf 'expected=%q\n' "$expected"
  cat <<'SH'
test "$ANDROID_SERIAL" = emulator-5588
kill -0 "$(cat emulator.pid)"
test "$(adb -P 5171 -s "$ANDROID_SERIAL" shell settings get global airplane_mode_on </dev/null)" = 1
package=ir.abnoos.betteraffine
activity=app.affine.pro.MainActivity
installed=$(adb -P 5171 -s "$ANDROID_SERIAL" shell pm path "$package" </dev/null)
installed=${installed#package:}
[[ "$installed" == /data/app/*/base.apk ]]
actual=$(adb -P 5171 -s "$ANDROID_SERIAL" shell sha256sum "$installed" </dev/null)
test "${actual%% *}" = "$expected"
before=$(adb -P 5171 -s "$ANDROID_SERIAL" shell pidof "$package" </dev/null)
[[ "$before" =~ ^[0-9]+$ ]]
test -z "$(adb -P 5171 -s "$ANDROID_SERIAL" shell run-as "$package" ls -A cache/file-saver </dev/null)"
focus=$(adb -P 5171 -s "$ANDROID_SERIAL" shell dumpsys window </dev/null | sed -n '/mCurrentFocus=/p')
[[ "$focus" == *"mCurrentFocus="*"$package/$activity"* ]]
adb -P 5171 -s "$ANDROID_SERIAL" shell am force-stop "$package" </dev/null
test -z "$(adb -P 5171 -s "$ANDROID_SERIAL" shell pidof "$package" </dev/null || true)"
adb -P 5171 -s "$ANDROID_SERIAL" shell am start -W -n "$package/$activity" </dev/null
after=$(adb -P 5171 -s "$ANDROID_SERIAL" shell pidof "$package" </dev/null)
[[ "$after" =~ ^[0-9]+$ ]]
test "$before" != "$after"
actual=$(adb -P 5171 -s "$ANDROID_SERIAL" shell sha256sum "$installed" </dev/null)
test "${actual%% *}" = "$expected"
test "$(adb -P 5171 -s "$ANDROID_SERIAL" shell settings get global airplane_mode_on </dev/null)" = 1
printf 'Owned AI emulator cold restart: PID %s -> %s; APK %s unchanged; airplane mode retained\n' "$before" "$after" "$expected"
SH
} | bash "$evidence/android-runner.sh"
