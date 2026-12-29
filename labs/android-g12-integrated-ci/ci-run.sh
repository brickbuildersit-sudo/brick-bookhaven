#!/bin/bash
set -euo pipefail
: "${GITHUB_ACTIONS:?}" "${RUNNER_TEMP:?}" "${ANDROID_SERIAL:?}"
test "$GITHUB_ACTIONS" = true
[[ "$ANDROID_SERIAL" =~ ^emulator-[0-9]+$ ]]
A=(adb -P 5037 -s "$ANDROID_SERIAL")
test "$("${A[@]}" emu avd name | head -1 | tr -d '\r')" = BookHavenLabCI35
test "$("${A[@]}" shell getprop ro.kernel.qemu | tr -d '\r')" = 1
counts=$("${A[@]}" shell "dumpsys account | grep -E '^ *Accounts: [0-9]+$'" | tr -d '\r')
test -n "$counts"
if printf '%s\n' "$counts" | grep -Ev '^ *Accounts: 0$'; then echo 'No-account preflight failed'; exit 1; fi
echo 'No-account preflight verified (counts only)'
"${A[@]}" shell cmd connectivity airplane-mode enable
"${A[@]}" shell svc wifi disable
"${A[@]}" shell svc data disable
sleep 3
R="$RUNNER_TEMP/g12-integrated";failed=0
for arm in base cand; do
 python labs/android-g12-integrated-ci/run-pair.py --arm "$arm" --adb "$(command -v adb)" --adb-port 5037 --serial "$ANDROID_SERIAL" --avd-name BookHavenLabCI35 --aapt2 "$R/sdk/android-15/aapt2" --apksigner "$R/sdk/android-15/apksigner" --apk "$R/$arm/build/G12-Flow.apk" --fixture "$R/$arm/synthetic-local-g12.txt" --report "$R/evidence/runtime-$arm.json" --ci-attestation "$R/evidence/build-$arm.json" || failed=1
done
exit "$failed"
