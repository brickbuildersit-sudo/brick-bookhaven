#!/bin/bash
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_OS:-}" = Linux
: "${ANDROID_SERIAL:?}" "${RUNNER_TEMP:?}" "${GITHUB_WORKSPACE:?}"
[[ "$ANDROID_SERIAL" =~ ^emulator-[0-9]+$ ]]
test "$(adb devices | awk 'NR>1 && NF {print $1,$2}')" = "$ANDROID_SERIAL device"
test "$(adb -s "$ANDROID_SERIAL" emu avd name | head -1 | tr -d '\r')" = BookHavenTranscriptV2CI35
test "$(adb -s "$ANDROID_SERIAL" shell getprop ro.kernel.qemu | tr -d '\r')" = 1
test "$(adb -s "$ANDROID_SERIAL" shell getprop ro.build.type | tr -d '\r')" = user
test "$(adb -s "$ANDROID_SERIAL" shell getprop ro.debuggable | tr -d '\r')" = 0
test "$(adb -s "$ANDROID_SERIAL" shell getprop ro.build.version.sdk | tr -d '\r')" = 35
adb -s "$ANDROID_SERIAL" shell cmd connectivity airplane-mode enable
adb -s "$ANDROID_SERIAL" shell svc wifi disable
adb -s "$ANDROID_SERIAL" shell svc data disable
test "$(adb -s "$ANDROID_SERIAL" shell settings get global airplane_mode_on | tr -d '\r')" = 1
cd "$GITHUB_WORKSPACE"
R="$RUNNER_TEMP/bh-transcript-v2-ci"
APK="$R/out/BookHaven-TranscriptV2Lab.apk"
SHA="$(sha256sum "$APK" | cut -d' ' -f1)"
SIGN="$("$R/sdk/android-15/apksigner" verify --print-certs "$APK" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p')"
[[ "$SIGN" =~ ^[0-9a-f]{64}$ ]]
python3 labs/native-durable-media/transcript-v2/android/run-avd.py --adb "$(command -v adb)" --adb-port 5037 --serial "$ANDROID_SERIAL" --avd-name BookHavenTranscriptV2CI35 --apk "$APK" --sha256 "$SHA" --aapt2 "$R/sdk/android-15/aapt2" --apksigner "$R/sdk/android-15/apksigner" --signer-sha256 "$SIGN" --revision "$(git rev-parse HEAD)" --report "$RUNNER_TEMP/bh-transcript-v2-evidence/runtime.json"
