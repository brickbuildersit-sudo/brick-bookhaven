#!/usr/bin/env bash
# One hosted, public-source, compile-only JNI proof. Never uploads binaries.
set -euo pipefail
test "$GITHUB_ACTIONS" = true
test "$GITHUB_EVENT_NAME" = push
test "$GITHUB_REF" = refs/heads/refactor/nexo-h1
test "$BH_MIGRATION_PROFILE" = original-cbr-rar4
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
test "$(uname -s)" = Linux
test "$(uname -m)" = x86_64
for tool in curl gcc make tar unzip timeout sha1sum sha256sum realpath python node; do command -v "$tool" >/dev/null; done
test "$#" = 1
R=$(realpath "$1")
test "$R" = "$(realpath "$RUNNER_TEMP")/g12-migration"
test -d "$R/evidence"
test ! -e "$R/original-cbr-jni"
work=$(mktemp -d "$R/original-cbr-source.XXXXXXXX")
stage=INITIAL
status=NOT_RUN
finish() {
  local rc=$?
  trap - EXIT
  printf '{"status":"%s","stage":"%s","scope":"one fresh hosted build against independent pinned ledger; no binary upload"}\n' "$status" "$stage" > "$R/evidence/original-cbr-build-status.json"
  # Remove only this mktemp-owned directory after verified libraries have been copied or failure.
  if [[ "$work" == "$R/original-cbr-source."???????? && -d "$work" && ! -L "$work" ]]; then rm -rf -- "$work"; fi
  exit "$rc"
}
trap finish EXIT
remaining() { echo $(( BH_MIGRATION_DEADLINE_EPOCH - $(date +%s) )); }
stage=DOWNLOAD_PREFLIGHT
test "$(remaining)" -ge 1350
# Leave space for package build, emulator data and evidence, independently of ZIP sizes.
test "$(df -Pk "$work" | awk 'NR==2{print $4}')" -ge 9437184
stage=DOWNLOAD_PINNED_PUBLIC_INPUTS
curl --fail --location --proto '=https' --proto-redir '=https' --retry 1 --retry-max-time 180 --connect-timeout 20 --max-time 180 --output "$work/ndk.zip" https://dl.google.com/android/repository/android-ndk-r30-linux.zip
curl --fail --location --proto '=https' --proto-redir '=https' --retry 1 --retry-max-time 70 --connect-timeout 15 --max-time 70 --output "$work/libarchive.tar.gz" https://github.com/libarchive/libarchive/releases/download/v3.8.12/libarchive-3.8.12.tar.gz
stage=EXACT_INPUTS_AND_EXPANSION
test "$(stat -c %s "$work/ndk.zip")" = 738633529
printf '%s  %s\n' 5107f898313790e449e87eee2183d9a20602dee9 "$work/ndk.zip" | sha1sum -c -
printf '%s  %s\n' 753611f410d002cfcd3f3dc2ef49aad532089d3180b436c060a90bf0fcb64df2 "$work/ndk.zip" | sha256sum -c -
printf '%s  %s\n' 6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454 "$work/libarchive.tar.gz" | sha256sum -c -
python labs/android-g12-current-ci/original-cbr-build-policy.py "$work"
stage=COMPILE_PINNED_BOTH_ABIS
# 14 minutes reserved for A/B packaging, emulator boot, native contracts and fresh UI.
budget=$(( $(remaining) - 840 ))
test "$budget" -ge 240
timeout --signal=TERM --kill-after=15 "${budget}s" bash labs/cbr-native-fd/build-android.sh "$work/libarchive.tar.gz" "$work/ndk.zip" "$work/build"
stage=VERIFY_JNI_LEDGER_AND_RETAIN
python labs/android-g12-current-ci/original-cbr-build-policy.py verify "$work/build" labs/cbr-native-fd/jni-link-ledger.json labs/cbr-native-fd/clean-jni-evidence.json > "$R/evidence/original-cbr-fresh-link-ledger.json"
mkdir "$R/original-cbr-jni"
mkdir "$R/original-cbr-jni/x86_64" "$R/original-cbr-jni/arm64-v8a"
cp -- "$work/build/x86_64-api26/libcbrfd.so" "$R/original-cbr-jni/x86_64/libcbrfd.so"
cp -- "$work/build/aarch64-api26/libcbrfd.so" "$R/original-cbr-jni/arm64-v8a/libcbrfd.so"
node --input-type=module -e 'import {verifyJni} from "./labs/android-g12-current-ci/build-migration-pair.mjs"; import fs from "node:fs"; const rows=verifyJni(process.argv[1]);const ledger=JSON.parse(fs.readFileSync("labs/cbr-native-fd/clean-jni-evidence.json"));for(const [k,v] of Object.entries(rows)){const abi=k.includes("arm64-v8a")?"aarch64":"x86_64";if(ledger.abis[abi].sha256!==v.sha256||ledger.abis[abi].bytes!==v.bytes)throw Error("Independent JNI ledger mismatch");}fs.writeFileSync(process.argv[2],JSON.stringify(Object.fromEntries(Object.entries(rows).map(([k,{bytes,sha256,machine}])=>[k,{bytes,sha256,machine}])),null,2)+"\n",{flag:"wx"});' "$R/original-cbr-jni" "$R/evidence/original-cbr-jni-pins.json"
status=VERIFIED_ONE_FRESH_BUILD
stage=COMPLETE
