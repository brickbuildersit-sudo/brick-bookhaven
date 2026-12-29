#!/usr/bin/env bash
set -euo pipefail
: "${RUNNER_TEMP:?}" "${ANDROID_SERIAL:?}"
W="$RUNNER_TEMP/bh-g17-base"
case "$ANDROID_SERIAL" in emulator-[0-9]*) ;; *) exit 1;; esac
adb -s "$ANDROID_SERIAL" emu avd name | grep -Fx BookHavenLabCI58
adb -s "$ANDROID_SERIAL" shell cmd connectivity airplane-mode enable
adb -s "$ANDROID_SERIAL" shell svc wifi disable
adb -s "$ANDROID_SERIAL" shell svc data disable
signer=$(python -c 'import json,sys;print(json.load(open(sys.argv[1]))["signerSha256"])' "$W/stageA/build-report.json")
python labs/g17-base-ci/run-g17.py --ci-isolated --repo "$GITHUB_WORKSPACE" --stage "$W/stageA" --release-apk "$W/stageA/NativeGameLab.apk" --control-apk "$W/control.apk" --cert-dir "$W/cert" --report "$RUNNER_TEMP/bh-g17-base-evidence/runtime.json" --adb "$(command -v adb)" --adb-port 5037 --avd BookHavenLabCI58 --serial "$ANDROID_SERIAL" --aapt2 "$W/sdk/android-15/aapt2" --apksigner "$W/sdk/android-15/apksigner" --signer-sha256 "$signer"
