#!/bin/bash
set -euo pipefail
umask 077

fork=$(realpath "${1:?Pass the candidate AFFiNE checkout}")
host=${2:-root@192.168.186.149}
cache=${3:-}
kind=${4:-build}
case "$kind" in
  build|prompt-tests) ;;
  *) printf 'Use build or prompt-tests\n' >&2; exit 1 ;;
esac
if [ -n "$cache" ]; then
  [[ "$cache" =~ ^/dev/shm/ba-ai-native\.[a-zA-Z0-9]+$ ]]
fi
case "$host" in
  root@192.168.186.149|root@192.168.186.59) ;;
  *) printf 'Use an authorized build host\n' >&2; exit 1 ;;
esac
evidence=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$fork" rev-parse --show-toplevel)" = "$fork"
toolchain=$(sed -n 's/^channel = "\([0-9][0-9.]*\)"$/\1/p' "$fork/rust-toolchain.toml")
test -n "$toolchain"
source_dir=$(mktemp -d /dev/shm/ba-ai-native-source.XXXXXXXX)
trap 'rm -rf -- "$source_dir"' EXIT
qualification_digest=none
if [ "$kind" = build ]; then
  node_binary=$(realpath "$(command -v node)")
  "$node_binary" -e 'if (process.versions.node.split(".")[0] !== "22" || process.platform !== "linux" || process.arch !== "x64") process.exit(1)'
  "$node_binary" "$evidence/native-build-inputs.mjs" "$source_dir"
  cp "$node_binary" "$source_dir/node"
  cp "$evidence/native-baseline.mjs" "$source_dir/native-baseline.mjs"
  (
    cd "$source_dir"
    sha256sum node native-baseline.mjs community-public-key
    if [ -f commercial-public-key ]; then sha256sum commercial-public-key; fi
  ) > "$source_dir/qualification.sha256"
  qualification_digest=$(sha256sum "$source_dir/qualification.sha256" | cut -d' ' -f1)
fi
scopes=(Cargo.toml Cargo.lock rust-toolchain.toml .cargo packages/backend/native packages/common/native packages/frontend/mobile-native packages/frontend/native)
git -C "$fork" ls-files -z --cached --others --exclude-standard -- "${scopes[@]}" > "$source_dir/files"
tar -C "$fork" --null --no-recursion -T "$source_dir/files" -czf "$source_dir/source.tar.gz"
digest=$(sha256sum "$source_dir/source.tar.gz" | cut -d' ' -f1)
prompt=$(sha256sum "$fork/packages/backend/native/src/llm/assets/prompts/built-in.json" | cut -d' ' -f1)
head=$(git -C "$fork" rev-parse HEAD)
stage=$(ssh -o BatchMode=yes -o ConnectTimeout=8 "$host" 'mktemp -d /dev/shm/ba-ai-native.XXXXXXXX')
[[ "$stage" =~ ^/dev/shm/ba-ai-native\.[a-zA-Z0-9]+$ ]]
record="$evidence/native-build-$(date -u +%Y%m%dT%H%M%SZ).txt"
printf 'host=%s\nstage=%s\nbase=%s\nsource_sha256=%s\nprompt_sha256=%s\ntoolchain=%s\nkind=%s\nqualification_sha256=%s\n' "$host" "$stage" "$head" "$digest" "$prompt" "$toolchain" "$kind" "$qualification_digest" | tee "$record"
scp -q -o BatchMode=yes "$source_dir/source.tar.gz" "$host:$stage/source.tar.gz"
if [ "$kind" = build ]; then
  scp -q -o BatchMode=yes "$source_dir/node" "$source_dir/native-baseline.mjs" "$source_dir/community-public-key" "$source_dir/qualification.sha256" "$host:$stage/"
  if [ -f "$source_dir/commercial-public-key" ]; then
    scp -q -o BatchMode=yes "$source_dir/commercial-public-key" "$host:$stage/"
  fi
fi
ssh -o BatchMode=yes "$host" bash -s -- "$stage" "$digest" "$prompt" "$head" "$toolchain" "$cache" "$kind" "$qualification_digest" <<'REMOTE' | tee -a "$record"
set -euo pipefail
umask 077
stage=$1
digest=$2
prompt=$3
head=$4
toolchain=$5
cache=$6
kind=$7
qualification_digest=$8
cd "$stage"
printf '%s  source.tar.gz\n' "$digest" | sha256sum -c -
if [ "$kind" = build ]; then
  printf '%s  qualification.sha256\n' "$qualification_digest" | sha256sum -c -
  sha256sum -c qualification.sha256
fi
printf 'project=betteraffine-ai-native\nbase=%s\nsource_sha256=%s\nprompt_sha256=%s\ntoolchain=%s\nkind=%s\nqualification_sha256=%s\n' "$head" "$digest" "$prompt" "$toolchain" "$kind" "$qualification_digest" > ownership.txt
mkdir source
tar -xzf source.tar.gz -C source
printf '%s  source/packages/backend/native/src/llm/assets/prompts/built-in.json\n' "$prompt" | sha256sum -c -
if [ -n "$cache" ]; then
  test "$(head -n1 "$cache/ownership.txt")" = project=betteraffine-ai-native
  test "$(cat "$cache/exit-code")" = 0
  test "$(sed -n 's/^toolchain=//p' "$cache/ownership.txt")" = "$toolchain"
  cp -a --reflink=auto "$cache/target" target
  printf 'copied_cache=%s\n' "$cache"
fi
cat > build.sh <<'BUILD'
#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
stage=$PWD
trap 'result=$?; rm -f -- "$stage/community-public-key" "$stage/commercial-public-key" "$stage/server-native.unverified.node"; printf "%s\n" "$result" > "$stage/exit-code"' EXIT
test "$(head -n1 ownership.txt)" = project=betteraffine-ai-native
toolchain=$(sed -n 's/^toolchain=//p' ownership.txt)
kind=$(sed -n 's/^kind=//p' ownership.txt)
if [ "$kind" = build ]; then
  sha256sum -c qualification.sha256
  export AFFINE_COMMUNITY_DEFAULT_PUBLIC_KEY
  AFFINE_COMMUNITY_DEFAULT_PUBLIC_KEY=$(cat community-public-key)
  unset AFFINE_PRO_PUBLIC_KEY
  if [ -f commercial-public-key ]; then
    export AFFINE_PRO_PUBLIC_KEY
    AFFINE_PRO_PUBLIC_KEY=$(cat commercial-public-key)
  fi
fi
export PATH=/root/.cargo/bin:$PATH
export CARGO_TARGET_DIR="$stage/target"
export CARGO_BUILD_JOBS=6
rustup toolchain install "$toolchain" --profile minimal --no-self-update
cd source
rustc +"$toolchain" --version
cargo +"$toolchain" --version
if [ "$kind" = prompt-tests ]; then
  nice -n 10 cargo +"$toolchain" test -p affine_server_native --release --locked --lib llm::core::prompt::session -- --nocapture
else
  nice -n 10 cargo +"$toolchain" build -p affine_server_native --release --locked
  unset AFFINE_COMMUNITY_DEFAULT_PUBLIC_KEY AFFINE_PRO_PUBLIC_KEY
  cp "$CARGO_TARGET_DIR/release/libaffine_server_native.so" "$stage/server-native.unverified.node"
  timeout 60 "$stage/node" "$stage/native-baseline.mjs" "$stage/source" "$stage/server-native.unverified.node"
  mv "$stage/server-native.unverified.node" "$stage/server-native.node"
  sha256sum "$stage/server-native.node"
fi
BUILD
nohup bash build.sh > build.log 2>&1 < /dev/null &
pid=$!
printf '%s\n' "$pid" > pid
printf 'pid=%s\n' "$pid"
kill -0 "$pid"
REMOTE
printf 'Build started; inspect %s and its recorded PID before retrying.\n' "$record"
