#!/usr/bin/env bash
# Public laboratory only. Two independent clean builds, same audited builder.
set -euo pipefail
MIN_MEM_KIB=$((10*1024*1024))
MIN_MEM_BYTES=$((MIN_MEM_KIB*1024))
IMAGE='emscripten/emsdk@sha256:be96eff5810e42c632f3f8b795388a6b596e4fb21ec28b9e1fb1bc49bb3b1eef'
SOURCE_SHA='6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454'
block(){ echo "BLOCKED: $*" >&2; exit 2; }
preflight(){
  local cores mem docker_cores docker_mem cg dir quota period limit usage
  cores=$(nproc); mem=$(awk '/^MemAvailable:/{print $2}' /proc/meminfo)
  read -r docker_cores docker_mem < <(docker info --format '{{.NCPU}} {{.MemTotal}}')
  [[ $cores =~ ^[0-9]+$ && $mem =~ ^[0-9]+$ && $docker_cores =~ ^[0-9]+$ && $docker_mem =~ ^[0-9]+$ ]] || block 'invalid host capacity metrics'
  printf 'host cores=%s available_KiB=%s daemon_cores=%s daemon_total_bytes=%s\n' "$cores" "$mem" "$docker_cores" "$docker_mem"
  (( cores >= 4 && mem >= MIN_MEM_KIB && docker_cores >= 4 && docker_mem >= MIN_MEM_BYTES )) || block 'parallel build requires at least 4 CPUs and 10 GiB available memory'
  # Ubuntu 24.04 runner: honor cgroup v2 limits at the task and every ancestor,
  # not only host-level totals. Unknown capacity fails closed, never serial fallback.
  cg=$(awk -F: '$1=="0"&&$2==""{print $3}' /proc/self/cgroup)
  [[ $cg == /* && $cg != *..* && -d /sys/fs/cgroup${cg%/} && -f /sys/fs/cgroup/cgroup.controllers ]] || block 'cannot establish cgroup v2 limits'
  dir="/sys/fs/cgroup${cg%/}"
  while :; do
    if [[ -f "$dir/cpu.max" ]]; then
      read -r quota period < "$dir/cpu.max"
      if [[ $quota != max ]]; then (( quota >= 4*period )) || block 'cgroup CPU quota below 4'; fi
    fi
    if [[ -f "$dir/memory.max" ]]; then
      read -r limit < "$dir/memory.max"; read -r usage < "$dir/memory.current"
      if [[ $limit != max ]]; then (( limit-usage >= MIN_MEM_BYTES )) || block 'cgroup memory headroom below 10 GiB'; fi
    fi
    [[ $dir == /sys/fs/cgroup ]] && break
    dir=$(dirname "$dir")
  done
  echo 'CAPACITY PASS (no build launched by preflight)'
}
if [[ ${1:-} == --preflight ]]; then preflight; exit; fi
[[ $# = 4 ]] || block 'usage: parallel-build.sh INPUT_DIR OUTPUT_DIR EVIDENCE_DIR PUBLIC_PAIR_DIR'
INPUT=$(realpath "$1"); OUTPUT=$(realpath "$2"); EVIDENCE=$(realpath "$3"); PAIR=$4
BUILDER=$(realpath "$(dirname "$0")/build-rar-only-wasm.sh")
[[ -d "$INPUT" && -d "$OUTPUT" && -d "$EVIDENCE" && -f "$BUILDER" ]] || block 'missing audited build paths'
[[ ! -e "$OUTPUT/run-a" && ! -e "$OUTPUT/run-b" && ! -e "$OUTPUT/volume-a" && ! -e "$OUTPUT/volume-b" && ! -e "$PAIR" ]] || block 'outputs are not clean'
[[ ${GITHUB_RUN_ID:-} =~ ^[0-9]+$ && ${GITHUB_RUN_ATTEMPT:-} =~ ^[0-9]+$ && ${RAR_LAB_STARTED_EPOCH:-} =~ ^[0-9]+$ ]] || block 'missing bounded CI identity/time'
preflight | tee "$EVIDENCE/preflight-build.txt"
now=$(date +%s); elapsed=$(( now-RAR_LAB_STARTED_EPOCH ))
# Reserve 90s of the 15min window after both builds' 600s cap for QA/artifacts.
(( elapsed >= 0 && elapsed <= 210 )) || block 'insufficient remaining bounded job time'
printf '%s  %s\n' "$SOURCE_SHA" "$INPUT/libarchive.tar.gz" | sha256sum -c -
docker image inspect "$IMAGE" --format '{{json .RepoDigests}} {{.Architecture}}' > "$EVIDENCE/image-build.txt"
grep -F 'sha256:be96eff5810e42c632f3f8b795388a6b596e4fb21ec28b9e1fb1bc49bb3b1eef' "$EVIDENCE/image-build.txt"
grep -F 'amd64' "$EVIDENCE/image-build.txt"
printf 'source_sha256=%s\nimage=%s\ncommit=%s\nbuilder_sha256=%s\n' "$SOURCE_SHA" "$IMAGE" "${GITHUB_SHA:-unknown}" "$(sha256sum "$BUILDER" | cut -d' ' -f1)" > "$EVIDENCE/reproducibility.txt"
base="bh-rar-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
names=("$base-a" "$base-b")
for name in "${names[@]}"; do
  if docker container inspect "$name" >/dev/null 2>&1; then block "container name collision: $name"; fi
done
cleanup(){ local status=$?; trap - EXIT; docker rm -f "${names[@]}" >/dev/null 2>&1 || true; exit "$status"; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir "$OUTPUT/volume-a" "$OUTPUT/volume-b"
run_build(){
  local run=$1 status start end
  start=$(date +%s)
  if timeout --kill-after=10s 600s docker run --rm --name "$base-$run" --pull never --platform linux/amd64 --network none --cpus 2 --memory 4g --memory-swap 4g --cap-drop ALL --security-opt no-new-privileges --user "$(id -u):$(id -g)" -e HOME=/tmp \
    -v "$INPUT:/inputs:ro" -v "$BUILDER:/build.sh:ro" -v "$OUTPUT/volume-$run:/out" \
    "$IMAGE" bash /build.sh /inputs/libarchive.tar.gz /out/result > "$EVIDENCE/run-$run.log" 2>&1; then status=0; else status=$?; fi
  end=$(date +%s)
  printf 'run=%s start_epoch=%s end_epoch=%s elapsed_s=%s exit=%s\n' "$run" "$start" "$end" "$((end-start))" "$status" | tee "$EVIDENCE/run-$run-timing.txt"
  if (( status != 0 )); then tail -n 40 "$EVIDENCE/run-$run.log" >&2; fi
  return "$status"
}
# Each invocation extracts the same pinned source into its own tmp directory
# and uses its own EM_CACHE. Each has a separate writable output mount,
# no shared compiler/configuration cache or writable output tree.
run_build a & pid_a=$!
run_build b & pid_b=$!
status_a=0; status_b=0
wait "$pid_a" || status_a=$?
wait "$pid_b" || status_b=$?
printf 'run-a=%s run-b=%s\n' "$status_a" "$status_b" | tee "$EVIDENCE/build-status.txt"
(( status_a == 0 && status_b == 0 )) || block 'paired clean build did not complete'
for run in a b; do
  mv "$OUTPUT/volume-$run/result" "$OUTPUT/run-$run"
  rmdir "$OUTPUT/volume-$run"
  (cd "$OUTPUT/run-$run"; sha256sum -c sha256.txt)
  cp "$OUTPUT/run-$run/sha256.txt" "$EVIDENCE/run-$run-build-sha256.txt"
  cp "$OUTPUT/run-$run/codec-flags.txt" "$EVIDENCE/run-$run-codec-flags.txt"
  cp "$OUTPUT/run-$run/toolchain.txt" "$EVIDENCE/run-$run-toolchain.txt"
done
for f in bsdtar-core.wasm bsdtar-core.js LICENSE; do
  [[ -s "$OUTPUT/run-a/$f" && -s "$OUTPUT/run-b/$f" ]] || block "missing binary pair member: $f"
  cmp "$OUTPUT/run-a/$f" "$OUTPUT/run-b/$f"
done
# A separate artifact contains ONLY the three exact public files per build and
# their hash manifest, and exists only after both whole build manifests pass.
mkdir -p "$PAIR/run-a" "$PAIR/run-b"
for run in a b; do
  cp "$OUTPUT/run-$run/"{bsdtar-core.wasm,bsdtar-core.js,LICENSE} "$PAIR/run-$run/"
done
(cd "$PAIR"; sha256sum run-{a,b}/{bsdtar-core.wasm,bsdtar-core.js,LICENSE} > pair-sha256.txt; sha256sum -c pair-sha256.txt)
cp "$PAIR/pair-sha256.txt" "$EVIDENCE/pair-sha256.txt"
echo 'PASS paired build reproducibility only; browser compatibility remains pending.'
