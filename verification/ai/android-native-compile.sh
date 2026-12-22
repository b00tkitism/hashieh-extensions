#!/bin/bash
set -euo pipefail

home=$(cd "$(dirname "$0")" && pwd)
stage=$(dirname "$home")
label=${1:?Pass a unique numeric run label}
[[ "$label" =~ ^[0-9]{2}$ ]]
[[ "$stage" =~ ^/dev/shm/ba-ai-android-build\.[a-zA-Z0-9]{8}$ ]]
test "$(head -n1 "$stage/ownership.txt")" = project=betteraffine-ai-android-build
test ! -e "$stage/exit-code-$label"
trap 'result=$?; printf "%s\n" "$result" > "$stage/exit-code-$label"' EXIT
export HOME="$home" GRADLE_USER_HOME="$home/.gradle"
export JAVA_HOME="$home/.gradle/jdks/jetbrains_s_r_o_-21-amd64-linux.2"
export ANDROID_HOME="$home/sdk" ANDROID_SDK_ROOT="$home/sdk"
export PATH="$JAVA_HOME/bin:/usr/bin:/bin"
export JAVA_TOOL_OPTIONS="-Duser.home=$home -Duser.name=builder -Djava.io.tmpdir=$home/tmp"
export TMPDIR="$home/tmp"
cd "$home/source/packages/frontend/apps/android/App"
find . -type f -not -path './build/*' -not -path './app/build/*' -not -path './.gradle/*' -print0 | sort -z | xargs -0 sha256sum > "$home/source-files-$label.sha256"
bash gradlew --no-daemon --max-workers=4 -Dorg.gradle.jvmargs=-Xmx6g \
  -Dorg.gradle.java.installations.paths="$JAVA_HOME" -I "$home/android-prebuilt-jni.gradle" \
  :app:assembleStableDebug :app:assembleStableDebugAndroidTest :app:testStableDebugUnitTest
find app/build/outputs -name '*.apk' -exec sha256sum {} \;
