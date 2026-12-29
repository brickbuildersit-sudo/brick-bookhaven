#!/bin/bash
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${GITHUB_REPOSITORY:-}" = brickbuildersit-sudo/brick-bookhaven
test "${GITHUB_REF:-}" = refs/heads/refactor/r50.5-engineering
R="$RUNNER_TEMP/bh-transcript-v3-ci"
APK="$R/out/BookHaven-TranscriptV3Lab.apk"
ADB="$ANDROID_HOME/platform-tools/adb"
test "$("$ADB" -P 5037 devices | awk '$2=="device"{print $1}')" = emulator-5554
test "$("$ADB" -P 5037 -s emulator-5554 emu avd name | head -1)" = BookHavenTranscriptV3CI35
test -z "$("$ADB" -P 5037 -s emulator-5554 shell dumpsys account | grep -i 'Account {' || true)"
"$ADB" -P 5037 -s emulator-5554 shell cmd connectivity airplane-mode enable
"$ADB" -P 5037 -s emulator-5554 shell svc wifi disable
"$ADB" -P 5037 -s emulator-5554 shell svc data disable
test "$("$ADB" -P 5037 -s emulator-5554 shell settings get global airplane_mode_on)" = 1
sha="$(sha256sum "$APK" | awk '{print $1}')"
signer="$("$R/sdk/android-15/apksigner" verify --print-certs "$APK" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p')"
python3 labs/native-durable-media/transcript-v3-runtime/run-avd.py --adb "$ADB" --adb-port 5037 --serial emulator-5554 --avd-name BookHavenTranscriptV3CI35 --apk "$APK" --sha256 "$sha" --aapt2 "$R/sdk/android-15/aapt2" --apksigner "$R/sdk/android-15/apksigner" --signer-sha256 "$signer" --revision "$GITHUB_SHA" --report "$R/evidence/runtime.json"
