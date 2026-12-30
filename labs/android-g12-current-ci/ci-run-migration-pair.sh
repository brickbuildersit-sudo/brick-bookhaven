#!/bin/bash
set -euo pipefail
test "$GITHUB_ACTIONS" = true
test "$GITHUB_EVENT_NAME" = push
test "$GITHUB_REF" = refs/heads/refactor/nexo-h1
test "$(git -C "$GITHUB_WORKSPACE" rev-parse HEAD)" = "$GITHUB_SHA"
message=$(git -C "$GITHUB_WORKSPACE" log -1 --format=%B)
marker_hits=$(printf '%s\n' "$message" | grep -Fio -e '[qa-focused-original-cbr-rar4]' -e '[qa-final-full-swipe]' -e '[qa-focused-prefs]' -e '[qa-focused-prefs-cbr-rar4]' -e '[qa-focused-cbr-rar4]' || true)
case "${BH_MIGRATION_PROFILE:?}" in
  multi-format) test -z "$marker_hits"; profile_args=(--multi-format) ;;
  final-full-swipe) test "$marker_hits" = '[qa-final-full-swipe]'; profile_args=(--multi-format --final-full-swipe) ;;
  prefs-only) test "$marker_hits" = '[qa-focused-prefs]'; profile_args=(--preferences) ;;
  prefs-cbr-rar4) test "$marker_hits" = '[qa-focused-prefs-cbr-rar4]'; profile_args=(--preferences --cbr-derived rar4) ;;
  original-cbr-rar4) test "$marker_hits" = '[qa-focused-original-cbr-rar4]'; profile_args=(--cbr-original) ;;
  cbr-rar4) test "$marker_hits" = '[qa-focused-cbr-rar4]'; profile_args=(--cbr-derived rar4) ;;
  *) echo 'Invalid migration profile' >&2; exit 1 ;;
esac
printf 'Synthetic migration profile: %s\n' "$BH_MIGRATION_PROFILE"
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
# Exact product source contract, same disposable Android (real SQLite/JSON).
# Tests are NOT packaged in either APK; only synthetic in-memory/scoped SQLite databases.
contract="$R/history-contract"
mkdir "$contract" "$contract/classes" "$contract/dex"
"$JAVA_HOME/bin/javac" -source 8 -target 8 -proc:none -encoding UTF-8 -classpath "$R/sdk/android-35/android.jar" -sourcepath "$GITHUB_WORKSPACE/android-build/src" -d "$contract/classes" "$GITHUB_WORKSPACE/android-build/tests/ProductLegacyHistoryTest.java" "$GITHUB_WORKSPACE/android-build/tests/ProductImportRecoveryReceiptTest.java" "$GITHUB_WORKSPACE/android-build/tests/ProductSingleSourceRestoreTest.java" "$GITHUB_WORKSPACE/android-build/tests/ProductEpubCoverNativeTest.java" "$GITHUB_WORKSPACE/android-build/src/org/brick/bookhaven/r13/DriveReadGrant.java"
"$JAVA_HOME/bin/jar" --create --file "$contract/test.jar" --no-manifest -C "$contract/classes" .
"$JAVA_HOME/bin/java" -cp "$R/sdk/android-15/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --lib "$R/sdk/android-35/android.jar" --output "$contract/dex" "$contract/test.jar"
test -f "$contract/dex/classes.dex"
[[ "$GITHUB_RUN_ID" =~ ^[0-9]+$ ]] && [[ "$GITHUB_RUN_ATTEMPT" =~ ^[0-9]+$ ]]
remote_root="/data/local/tmp/bh-legacy-history-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
remote="$remote_root.dex"
test -z "$("${A[@]}" shell "(test -e $remote || test -e $remote_root) && echo PRESENT || true" | tr -d '\r')"
trap ' "${A[@]}" shell rm -f "$remote"; "${A[@]}" shell rm -rf "$remote_root" ' EXIT
"${A[@]}" shell mkdir "$remote_root"
"${A[@]}" push "$contract/dex/classes.dex" "$remote"
"${A[@]}" shell chmod 0444 "$remote"
result=$("${A[@]}" shell "CLASSPATH=$remote app_process /system/bin lab.bookhaven.logical.ProductLegacyHistoryTest $remote_root" | tr -d '\r')
printf '%s\n' "$result"
printf '%s\n' "$result" | grep -Fx 'PASS ProductLegacyHistory: actual Android journal, R50.5 hash identity, once-only restore, ambiguity denied'
printf '%s\n' '{"status":"PASS","scope":"actual Android SQLite/JSON canonical legacy history and verified abandoned retry; no APK or user data mutation"}' > "$R/evidence/legacy-history-contract.json"
result=$("${A[@]}" shell "CLASSPATH=$remote app_process /system/bin lab.bookhaven.logical.ProductImportRecoveryReceiptTest $remote_root" | tr -d '\r')
printf '%s\n' "$result"
printf '%s\n' "$result" | grep -Fx 'PASS ProductImportRecoveryReceipt: actual Android SQLite, exact abandon and removal receipts, cold reopen'
printf '%s\n' '{"status":"PASS","scope":"actual Android SQLite normalized store, abandoned receipt versus true removal, cold reopen"}' > "$R/evidence/import-recovery-receipt-contract.json"
result=$("${A[@]}" shell "CLASSPATH=$remote app_process /system/bin lab.bookhaven.logical.ProductSingleSourceRestoreTest $remote_root" | tr -d '\r')
printf '%s\n' "$result"
printf '%s\n' "$result" | grep -Fx 'PASS ProductSingleSourceRestore: actual SQLite/vault; two cycles, exact latest reader, abandon/cold retry and typed recovery'
printf '%s\n' '{"status":"PASS","scope":"actual Android SQLite/vault typed single-source original restoration; no APK or user data mutation"}' > "$R/evidence/single-source-restore-contract.json"
"${A[@]}" shell rm -f "$remote"
"${A[@]}" shell rm -rf "$remote_root"
trap - EXIT
python labs/android-g12-current-ci/run-migration-pair.py --adb "$(command -v adb)" --adb-port 5037 --serial "$ANDROID_SERIAL" --avd-name BookHavenLabCI35 --aapt2 "$R/sdk/android-15/aapt2" --apksigner "$R/sdk/android-15/apksigner" --build "$GITHUB_WORKSPACE/h2-migration-build/G12-migration-build.json" --fixture "$GITHUB_WORKSPACE/h2-migration-stage/base/external-fixtures/new.txt" --report "$R/evidence/runtime-migration.json" "${profile_args[@]}"
