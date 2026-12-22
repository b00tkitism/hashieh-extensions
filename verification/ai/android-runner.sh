#!/bin/bash
set -euo pipefail

stage=${BA_ANDROID_STAGE:?Pass the owned Android stage directory}
[[ "$stage" =~ ^/dev/shm/ba-ai-android\.[a-zA-Z0-9]{8}$ ]]
exec ssh -o BatchMode=yes -o ServerAliveInterval=20 root@192.168.186.149 \
  "test \"\$(head -n1 '$stage/ownership.txt')\" = project=betteraffine-ai-android && \
  test \"\$(stat -c %u '$stage/home')\" = 54872 && cd '$stage/home' && \
  exec setpriv --reuid=54872 --regid=54872 --groups=kvm --no-new-privs env -i \
  HOME=\$PWD USER=builder LOGNAME=builder LANG=C.UTF-8 \
  PATH=\$PWD/sdk/emulator:\$PWD/sdk/platform-tools:/usr/local/bin:/usr/bin:/bin \
  TMPDIR=\$PWD/tmp XDG_RUNTIME_DIR=\$PWD/tmp ANDROID_HOME=\$PWD/sdk ANDROID_SDK_ROOT=\$PWD/sdk \
  ANDROID_EMULATOR_HOME=\$PWD/.android ANDROID_AVD_HOME=\$PWD/.android/avd \
  ANDROID_ADB_SERVER_PORT=5171 ANDROID_SERIAL=emulator-5588 bash -se"
