#!/usr/bin/env bash
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_OS:-}" = Linux
: "${RUNNER_TEMP:?}" "${ANDROID_SERIAL:?}" "${GITHUB_WORKSPACE:?}"
[[ "$ANDROID_SERIAL" =~ ^emulator-[0-9]+$ ]]
test "$(adb devices | awk 'NR>1 && NF {print $1,$2}')" = "$ANDROID_SERIAL device"
test "$(adb -s "$ANDROID_SERIAL" emu avd name | head -1 | tr -d '\r')" = BookHavenLabCI35
test "$(adb -s "$ANDROID_SERIAL" shell getprop ro.kernel.qemu | tr -d '\r')" = 1
test "$(adb -s "$ANDROID_SERIAL" shell getprop ro.debuggable | tr -d '\r')" = 0
test "$(adb -s "$ANDROID_SERIAL" shell getprop ro.build.type | tr -d '\r')" = user
adb -s "$ANDROID_SERIAL" shell cmd connectivity airplane-mode enable
adb -s "$ANDROID_SERIAL" shell svc wifi disable
adb -s "$ANDROID_SERIAL" shell svc data disable
cd "$GITHUB_WORKSPACE"
R="$RUNNER_TEMP/bh-g13-causal"
python labs/android-g13-ax-causal/run-causal.py \
 --adb "$(command -v adb)" --serial "$ANDROID_SERIAL" --avd-name BookHavenLabCI35 \
 --aapt2 "$R/sdk/android-15/aapt2" --apksigner "$R/sdk/android-15/apksigner" \
 --apk "$R/build/causal.apk" --build-report "$R/build/build-report.json" --revision "$(git rev-parse HEAD)" \
 --out "$RUNNER_TEMP/bh-g13-causal-evidence"
