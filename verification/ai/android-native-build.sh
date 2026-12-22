#!/bin/bash
set -euo pipefail

fork=$(realpath "${1:?Pass the candidate AFFiNE checkout}")
build=${2:?Pass the development renderer identity}
[[ "$build" =~ ^aiwork[0-9]{3}$ ]]
evidence=$(cd "$(dirname "$0")" && pwd)
host=root@192.168.186.59
native=packages/frontend/apps/android/App
test "$(git -C "$fork" rev-parse --show-toplevel)" = "$fork"
test -z "$(git -C "$fork" diff --name-only 5e28713b78674ba9e276fd86e651952427b2dc8b -- Cargo.toml Cargo.lock rust-toolchain.toml .cargo packages/frontend/mobile-native packages/common/native)"
test -z "$(git -C "$fork" ls-files --others --exclude-standard -- packages/frontend/mobile-native packages/common/native)"
grep -Fq "data-version=\"$build\"" "$fork/$native/app/src/main/assets/public/index.html"
stage=$(ssh -o BatchMode=yes -o ConnectTimeout=8 "$host" 'mktemp -d /dev/shm/ba-ai-android-build.XXXXXXXX')
[[ "$stage" =~ ^/dev/shm/ba-ai-android-build\.[a-zA-Z0-9]{8}$ ]]
record="$evidence/android-native-build-$(date -u +%Y%m%dT%H%M%SZ).txt"
printf 'host=%s\nstage=%s\nbuild=%s\nbase=%s\n' "$host" "$stage" "$build" "$(git -C "$fork" rev-parse HEAD)" | tee "$record"
ssh -o BatchMode=yes "$host" bash -s -- "$stage" <<'REMOTE'
set -euo pipefail
stage=$1
printf 'project=betteraffine-ai-android-build\n' > "$stage/ownership.txt"
chmod 755 "$stage"
mkdir -p "$stage/home/.gradle/caches" "$stage/home/.gradle/wrapper/dists" "$stage/home/.gradle/jdks" "$stage/home/source"
REMOTE
home="$stage/home"
rsync -a /home/null/.gradle/caches/modules-2/ "$host:$home/.gradle/caches/modules-2/"
rsync -a /home/null/.gradle/wrapper/dists/gradle-8.14.3-all/ "$host:$home/.gradle/wrapper/dists/gradle-8.14.3-all/"
rsync -a /home/null/.gradle/jdks/jetbrains_s_r_o_-21-amd64-linux.2/ "$host:$home/.gradle/jdks/jetbrains_s_r_o_-21-amd64-linux.2/"
for path in "$native" packages/common/graphql/src/graphql packages/frontend/core/src/utils/local-network/fixtures; do
  ssh -o BatchMode=yes "$host" "mkdir -p '$home/source/$path'"
  rsync -a --exclude=.gradle --exclude=build --exclude=node_modules --exclude=local.properties --exclude=google-services.json \
    "$fork/$path/" "$host:$home/source/$path/"
done
ssh -o BatchMode=yes "$host" "mkdir -p '$home/source/packages/backend/server/src' '$home/source/packages/frontend/apps/android'"
scp -q -o BatchMode=yes "$fork/packages/backend/server/src/schema.gql" "$host:$home/source/packages/backend/server/src/schema.gql"
scp -q -o BatchMode=yes "$fork/packages/frontend/apps/android/package.json" "$host:$home/source/packages/frontend/apps/android/package.json"
for package in @capacitor/android @capacitor/app @capacitor/keyboard @capacitor/status-bar @capgo/inappbrowser; do
  ssh -o BatchMode=yes "$host" "mkdir -p '$home/source/node_modules/$package'"
  rsync -aL --exclude=node_modules --exclude=build --exclude=.gradle \
    "$(realpath "$fork/node_modules/$package")/" "$host:$home/source/node_modules/$package/"
done
temporary=$(mktemp -d /dev/shm/ba-ai-jni.XXXXXXXX)
trap 'rm -rf -- "$temporary"' EXIT
python3 - "$evidence/../BetterAFFiNE-android-arm64-debug.apk" "$temporary/libaffine_mobile_native.so" <<'PY'
import hashlib
from pathlib import Path
import sys
from zipfile import ZipFile
with ZipFile(sys.argv[1]) as package:
    binary = package.read('lib/arm64-v8a/libaffine_mobile_native.so')
assert hashlib.sha256(binary).hexdigest() == 'e25425777777f7a40e4ab0ce07627caf41ae23b64f9aa293714ddde525b1fee3'
Path(sys.argv[2]).write_bytes(binary)
PY
ssh -o BatchMode=yes "$host" "mkdir -p '$home/prebuilt'"
scp -q -o BatchMode=yes "$temporary/libaffine_mobile_native.so" "$host:$home/prebuilt/"
scp -q -o BatchMode=yes "$evidence/android-sdk-download.py" "$host:$home/android-sdk-download.py"
scp -q -o BatchMode=yes "$evidence/android-prebuilt-jni.gradle" "$host:$home/android-prebuilt-jni.gradle"
ssh -o BatchMode=yes "$host" bash -s -- "$stage" "$build" <<'REMOTE' | tee -a "$record"
set -euo pipefail
stage=$1
build=$2
test "$(head -n1 "$stage/ownership.txt")" = project=betteraffine-ai-android-build
cd "$stage/home"
printf 'build=%s\n' "$build" >> "$stage/ownership.txt"
mkdir -p tmp
chmod 700 tmp
cat > build.sh <<'BUILD'
#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
home=$PWD
trap 'result=$?; printf "%s\n" "$result" > "$home/../exit-code"' EXIT
export HOME="$home" GRADLE_USER_HOME="$home/.gradle"
export JAVA_HOME="$home/.gradle/jdks/jetbrains_s_r_o_-21-amd64-linux.2"
export ANDROID_HOME="$home/sdk" ANDROID_SDK_ROOT="$home/sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:/usr/bin:/bin"
export JAVA_TOOL_OPTIONS="-Duser.home=$home -Duser.name=builder -Djava.io.tmpdir=$home/tmp"
export TMPDIR="$home/tmp"
java -version
python3 android-sdk-download.py "$home"
set +o pipefail
yes | sdkmanager --sdk_root="$ANDROID_HOME" --licenses
set -o pipefail
sdkmanager --sdk_root="$ANDROID_HOME" 'platforms;android-36' 'build-tools;36.0.0' 'ndk;27.0.12077973'
cd source/packages/frontend/apps/android/App
find . -type f -not -path './build/*' -not -path './app/build/*' -not -path './.gradle/*' -print0 | sort -z | xargs -0 sha256sum > "$home/source-files.sha256"
printf 'Development build: Kotlin/Java rebuilt; unchanged verified ARM64 Rust JNI and generated bindings reused.\n'
bash gradlew --no-daemon --max-workers=4 -Dorg.gradle.jvmargs=-Xmx6g \
  -Dorg.gradle.java.installations.paths="$JAVA_HOME" -I "$home/android-prebuilt-jni.gradle" \
  :app:assembleStableDebug :app:assembleStableDebugAndroidTest :app:testStableDebugUnitTest
find app/build/outputs -name '*.apk' -exec sha256sum {} \;
BUILD
chmod 700 build.sh
chown -R 54872:54872 "$stage/home"
chown 54872:54872 "$stage"
chmod 700 "$stage"
nohup setpriv --reuid=54872 --regid=54872 --clear-groups --no-new-privs \
  env -i HOME="$PWD" USER=builder LOGNAME=builder LANG=C.UTF-8 PATH=/usr/bin:/bin \
  nice -n 10 bash build.sh > "$stage/build.log" 2>&1 < /dev/null &
pid=$!
printf '%s\n' "$pid" > "$stage/pid"
printf 'pid=%s\n' "$pid"
kill -0 "$pid"
REMOTE
printf 'Inspect the recorded PID and exit-code before retrying: %s\n' "$record"
