#!/bin/bash
set -Eeuo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_OS:-}" = Linux
test "${GITHUB_REPOSITORY:-}" = brickbuildersit-sudo/brick-bookhaven
test "${GITHUB_REF:-}" = refs/heads/refactor/r50.5-engineering
: "${RUNNER_TEMP:?}" "${ANDROID_SERIAL:?}" "${GITHUB_WORKSPACE:?}"
R="$RUNNER_TEMP/bh-chunkseal64-ci"; E="$R/evidence"
APK="$R/out/BookHaven-ChunkSeal64Lab.apk"
ADB="$(command -v adb)"
step=START
trap 'if [ ! -f "$E/runtime.json" ]; then printf "{\"status\":\"NOT_RUN\",\"preflightFailure\":\"%s\"}\n" "$step" > "$E/preflight.json"; fi; echo "ChunkSeal64 failed step: $step" >&2' ERR
step=SERIAL;test "$ANDROID_SERIAL" = emulator-5554; echo "ChunkSeal64 preflight SERIAL PASS"
step=EXACT_ONE;test "$("$ADB" -P 5037 devices | awk 'NR>1 && NF {print $1,$2}' | tr -d '\r')" = "$ANDROID_SERIAL device"; echo "ChunkSeal64 preflight EXACT_ONE PASS"
step=AVD;test "$("$ADB" -P 5037 -s "$ANDROID_SERIAL" emu avd name | head -1 | tr -d '\r')" = BookHavenChunkSeal64CI35; echo "ChunkSeal64 preflight AVD PASS"
prop(){ "$ADB" -P 5037 -s "$ANDROID_SERIAL" shell getprop "$1" | tr -d '\r'; }
step=BOOT;test "$(prop sys.boot_completed)" = 1
step=QEMU;test "$(prop ro.kernel.qemu)" = 1
step=USER;test "$(prop ro.build.type)" = user
step=DEBUGGABLE;test "$(prop ro.debuggable)" = 0
step=API;test "$(prop ro.build.version.sdk)" = 35; echo "ChunkSeal64 preflight USER API35 PASS"
step=NO_ACCOUNT; accounts="$("$ADB" -P 5037 -s "$ANDROID_SERIAL" shell dumpsys account)"
if grep -qiE 'Account[[:space:]]*\{' <<< "$accounts"; then false; fi
unset accounts; echo "ChunkSeal64 preflight NO_ACCOUNT PASS"
step=AIRPLANE; "$ADB" -P 5037 -s "$ANDROID_SERIAL" shell cmd connectivity airplane-mode enable
"$ADB" -P 5037 -s "$ANDROID_SERIAL" shell svc wifi disable
"$ADB" -P 5037 -s "$ANDROID_SERIAL" shell svc data disable
test "$("$ADB" -P 5037 -s "$ANDROID_SERIAL" shell settings get global airplane_mode_on | tr -d '\r')" = 1; echo "ChunkSeal64 preflight AIRPLANE PASS"
step=APK_HASH; sha="$(sha256sum "$APK" | awk '{print $1}')";[[ "$sha" =~ ^[0-9a-f]{64}$ ]]
step=SIGNER; signer="$("$R/sdk/android-15/apksigner" verify --print-certs "$APK" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p')";[[ "$signer" =~ ^[0-9a-f]{64}$ ]];echo "ChunkSeal64 preflight APK/SIGNER PASS"
step=RUN_AVD
cd "$GITHUB_WORKSPACE"
python3 labs/native-durable-media/chunk-seal64-runtime/run-avd.py --adb "$ADB" --adb-port 5037 --serial "$ANDROID_SERIAL" --avd-name BookHavenChunkSeal64CI35 --apk "$APK" --sha256 "$sha" --aapt2 "$R/sdk/android-15/aapt2" --apksigner "$R/sdk/android-15/apksigner" --signer-sha256 "$signer" --revision "$GITHUB_SHA" --report "$E/runtime.json"
