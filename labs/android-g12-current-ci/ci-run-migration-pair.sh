#!/bin/bash
set -euo pipefail
test "$GITHUB_ACTIONS" = true
[[ "$ANDROID_SERIAL" =~ ^emulator-[0-9]+$ ]]
A=(adb -P 5037 -s "$ANDROID_SERIAL")
test "$("${A[@]}" emu avd name | head -1 | tr -d '\r')" = BookHavenLabCI35
test "$("${A[@]}" shell getprop ro.kernel.qemu | tr -d '\r')" = 1
counts=$("${A[@]}" shell "dumpsys account | grep -E '^ *Accounts: [0-9]+$'" | tr -d '\r')
test -n "$counts"; if printf '%s\n' "$counts" | grep -Ev '^ *Accounts: 0$'; then exit 1; fi
"${A[@]}" shell cmd connectivity airplane-mode enable
"${A[@]}" shell svc wifi disable
"${A[@]}" shell svc data disable
"${A[@]}" shell settings put global mobile_data 0
R="$RUNNER_TEMP/g12-migration"
python labs/android-g12-current-ci/run-migration-pair.py --adb "$(command -v adb)" --adb-port 5037 --serial "$ANDROID_SERIAL" --avd-name BookHavenLabCI35 --aapt2 "$R/sdk/android-15/aapt2" --apksigner "$R/sdk/android-15/apksigner" --build "$GITHUB_WORKSPACE/h2-migration-build/G12-migration-build.json" --fixture "$GITHUB_WORKSPACE/h2-migration-stage/base/external-fixtures/new.txt" --report "$R/evidence/runtime-migration.json" --multi-format
