#!/bin/bash
set -euo pipefail
: "${GITHUB_ACTIONS:?}" "${RUNNER_TEMP:?}" "${ANDROID_SERIAL:?}"
test "$GITHUB_ACTIONS" = true
[[ "$ANDROID_SERIAL" =~ ^emulator-[0-9]+$ ]]
A=(adb -P 5037 -s "$ANDROID_SERIAL")
test "$("${A[@]}" emu avd name | head -1 | tr -d '\r')" = BookHavenLabCI35
test "$("${A[@]}" shell getprop ro.kernel.qemu | tr -d '\r')" = 1
counts=$("${A[@]}" shell "dumpsys account | grep -E '^ *Accounts: [0-9]+$'" | tr -d '\r');test -n "$counts";if printf '%s\n' "$counts" | grep -Ev '^ *Accounts: 0$'; then exit 1; fi
"${A[@]}" shell cmd connectivity airplane-mode enable
"${A[@]}" shell svc wifi disable
"${A[@]}" shell svc data disable
# Explicit airplane/no network synthetic AVD state; no real device or user account.
"${A[@]}" shell settings put global mobile_data 0
sleep 3
R="$RUNNER_TEMP/g12-current";failed=0
run(){ local scenario="$1" constraint="$2" mode="$3";python labs/android-g12-current-ci/run-current.py --arm current --scenario "$scenario" --constraint "$constraint" --update-mode "$mode" --adb "$(command -v adb)" --adb-port 5037 --serial "$ANDROID_SERIAL" --avd-name BookHavenLabCI35 --aapt2 "$R/sdk/android-15/aapt2" --apksigner "$R/sdk/android-15/apksigner" --apk "$R/current/build/G12-Flow.apk" --fixture "$R/current/synthetic-local-g12.txt" --report "$R/evidence/runtime-$scenario-$constraint-$mode.json" --ci-attestation "$R/evidence/build-current.json" || failed=1; }
run primary wifi GOOD
for constraint in other offline low_space; do run constraints "$constraint" GOOD; done
for mode in BAD_METADATA STALE BAD_HASH AUTH_DENIED SLOW GOOD; do run update wifi "$mode"; done
exit "$failed"
