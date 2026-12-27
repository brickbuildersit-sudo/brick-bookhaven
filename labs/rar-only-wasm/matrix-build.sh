#!/usr/bin/env bash
# One clean public build per fresh standard GitHub-hosted VM.
set -euo pipefail
[[ $# == 4 ]] || { echo 'usage: matrix-build.sh slot INPUT OUTPUT EVIDENCE';exit 2; }
slot=$1; INPUT=$(realpath "$2"); OUTPUT=$(realpath "$3"); EVIDENCE=$(realpath "$4")
[[ $slot == a || $slot == b ]] || exit 2
[[ ${GITHUB_RUN_ID:-} =~ ^[0-9]+$ && ${GITHUB_RUN_ATTEMPT:-} =~ ^[0-9]+$ && ${RAR_LAB_STARTED_EPOCH:-} =~ ^[0-9]+$ ]] || exit 2
image='emscripten/emsdk@sha256:be96eff5810e42c632f3f8b795388a6b596e4fb21ec28b9e1fb1bc49bb3b1eef'
dir=$(dirname "$(realpath "$0")"); builder="$dir/build-rar-only-wasm.sh"
# Reuse the previous capacity check ONLY; never invoke its two-container mode.
bash "$dir/parallel-build.sh" --preflight | tee "$EVIDENCE/preflight-build.txt"
elapsed=$(($(date +%s)-RAR_LAB_STARTED_EPOCH))
(( elapsed >= 0 && elapsed <= 210 )) || { echo 'BLOCKED: insufficient remaining job time';exit 2; }
[[ ! -e "$OUTPUT/result" ]] || { echo 'BLOCKED: output not clean';exit 2; }
printf '%s  %s\n' '6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454' "$INPUT/libarchive.tar.gz" | sha256sum -c -
docker image inspect --format '{{json .RepoDigests}} {{.Architecture}}' "$image" > "$EVIDENCE/image-build.txt"
grep -F 'sha256:be96eff5810e42c632f3f8b795388a6b596e4fb21ec28b9e1fb1bc49bb3b1eef' "$EVIDENCE/image-build.txt"
grep -F 'amd64' "$EVIDENCE/image-build.txt"
name="bh-rar-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}-$slot"
if docker container inspect "$name" >/dev/null 2>&1; then echo 'BLOCKED: container name collision';exit 2; fi
cleanup(){ local rc=$?; trap - EXIT; docker rm -f "$name" >/dev/null 2>&1 || true;exit "$rc"; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
start=$(date +%s)
if timeout --kill-after=10s 600s docker run --rm --name "$name" --pull never --platform linux/amd64 --network none --cpus 2 --memory 4g --memory-swap 4g --cap-drop ALL --security-opt no-new-privileges --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$INPUT:/inputs:ro" -v "$builder:/build.sh:ro" -v "$OUTPUT:/out" \
  "$image" bash /build.sh /inputs/libarchive.tar.gz /out/result > "$EVIDENCE/build.log" 2>&1; then rc=0; else rc=$?; fi
printf 'slot=%s start=%s end=%s elapsed_s=%s exit=%s\n' "$slot" "$start" "$(date +%s)" "$(($(date +%s)-start))" "$rc" | tee "$EVIDENCE/timing.txt"
if (( rc != 0 ));then tail -n 40 "$EVIDENCE/build.log" >&2;exit "$rc";fi
(cd "$OUTPUT/result"; sha256sum -c sha256.txt)
cp "$OUTPUT/result/"{sha256.txt,codec-flags.txt,toolchain.txt} "$EVIDENCE/"
echo 'BUILD COMPLETE ONLY; independent artifact comparison and browser test pending.'
