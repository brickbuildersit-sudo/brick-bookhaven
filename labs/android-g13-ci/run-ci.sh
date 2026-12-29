#!/usr/bin/env bash
# GitHub-hosted ephemeral CI only. Does not run on Legion or a physical phone.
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
# Same offline isolation as the existing synthetic UI job. Disposable CI only.
adb -s "$ANDROID_SERIAL" shell cmd connectivity airplane-mode enable
adb -s "$ANDROID_SERIAL" shell svc wifi disable
adb -s "$ANDROID_SERIAL" shell svc data disable
cd "$GITHUB_WORKSPACE"
R="$RUNNER_TEMP/bh-ui-ci"
APK="$R/stage/NativeGameLab.apk"
SHA="$(python -c 'import json,sys; x=json.load(open(sys.argv[1])); assert x["package"]=="org.brick.bookhaven.nativegamelab57" and x["compile"]=="PASS" and x["permissions"]==[]; print(x["sha256"])' "$R/stage/build-report.json")"
python labs/android-g13-ci/run-g13-avd.py \
 --adb "$(command -v adb)" --adb-port 5037 --serial "$ANDROID_SERIAL" \
 --avd-name BookHavenLabCI35 --aapt2 "$R/sdk/android-15/aapt2" \
 --apk "$APK" --sha256 "$SHA" --revision "$(git rev-parse HEAD)" \
 --report-dir "$RUNNER_TEMP/bh-g13-evidence"
