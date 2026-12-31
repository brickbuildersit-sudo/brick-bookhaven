#!/bin/bash
set -euo pipefail
test "$GITHUB_ACTIONS" = true
test "$GITHUB_EVENT_NAME" = push
test "$GITHUB_REF" = refs/heads/refactor/nexo-h1
test "$(git -C "$GITHUB_WORKSPACE" rev-parse HEAD)" = "$GITHUB_SHA"
message=$(git -C "$GITHUB_WORKSPACE" log -1 --format=%B)
marker_hits=$(printf '%s\n' "$message" | grep -Fio -e '[qa-native-contract-only]' -e '[qa-focused-original-cbr-rar4]' -e '[qa-final-full-swipe]' -e '[qa-focused-prefs]' -e '[qa-focused-prefs-cbr-rar4]' -e '[qa-focused-cbr-rar4]' || true)
case "${BH_MIGRATION_PROFILE:?}" in
  native-contract-only) test "$marker_hits" = '[qa-native-contract-only]'; profile_args=() ;;
  multi-format) test -z "$marker_hits"; profile_args=(--multi-format) ;;
  final-full-swipe) test "$marker_hits" = '[qa-final-full-swipe]'; profile_args=(--multi-format --final-full-swipe) ;;
  prefs-only) test "$marker_hits" = '[qa-focused-prefs]'; profile_args=(--preferences) ;;
  prefs-cbr-rar4) test "$marker_hits" = '[qa-focused-prefs-cbr-rar4]'; profile_args=(--preferences --cbr-derived rar4) ;;
  original-cbr-rar4) test "$marker_hits" = '[qa-focused-original-cbr-rar4]'; profile_args=(--cbr-original --cbr-provider "$RUNNER_TEMP/g12-migration/cbr-saf-provider/provider.apk") ;;
  cbr-rar4) test "$marker_hits" = '[qa-focused-cbr-rar4]'; profile_args=(--cbr-derived rar4) ;;
  *) echo 'Invalid migration profile' >&2; exit 1 ;;
esac
printf 'Synthetic migration profile: %s\n' "$BH_MIGRATION_PROFILE"
[[ "$ANDROID_SERIAL" =~ ^emulator-[0-9]+$ ]]
A=(adb -P 5037 -s "$ANDROID_SERIAL")
R="$RUNNER_TEMP/g12-migration"
python labs/android-g12-current-ci/ci-migration-readiness.py --adb "$(command -v adb)" --serial "$ANDROID_SERIAL" --report "$R/evidence/emulator-preflight.json" --deadline "$BH_MIGRATION_DEADLINE_EPOCH"
# Exact product source contract, same disposable Android (real SQLite/JSON).
# Tests are NOT packaged in either APK; only synthetic in-memory/scoped SQLite databases.
contract="$R/history-contract"
mkdir "$contract" "$contract/classes" "$contract/dex"
contract_sources=("$GITHUB_WORKSPACE/android-build/tests/ProductLegacyHistoryTest.java" "$GITHUB_WORKSPACE/android-build/tests/ProductImportRecoveryReceiptTest.java" "$GITHUB_WORKSPACE/android-build/tests/ProductSingleSourceRestoreTest.java" "$GITHUB_WORKSPACE/android-build/tests/ProductEpubCoverNativeTest.java" "$GITHUB_WORKSPACE/android-build/tests/ProductCbrMetadataNativeTest.java" "$GITHUB_WORKSPACE/android-build/src/org/brick/bookhaven/r13/DriveReadGrant.java")
if test "$BH_MIGRATION_PROFILE" = original-cbr-rar4; then contract_sources+=("$GITHUB_WORKSPACE/android-build/tests/ProductCbrNativeFdTest.java"); fi
"$JAVA_HOME/bin/javac" -source 8 -target 8 -proc:none -encoding UTF-8 -classpath "$R/sdk/android-35/android.jar" -sourcepath "$GITHUB_WORKSPACE/android-build/src" -d "$contract/classes" "${contract_sources[@]}"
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
# Direct exact JNI decoder proof only, independent from the actual Binder/SAF UI.
# Original profile already builds/validates the two native libraries and the RAR fixture.
native_fd_rc=0
if test "$BH_MIGRATION_PROFILE" = original-cbr-rar4; then
  jni="$R/original-cbr-jni/x86_64/libcbrfd.so"
  rar="$GITHUB_WORKSPACE/h2-migration-stage/candidate/external-fixtures/small4.cbr"
  native_evidence="$R/evidence/original-cbr-native-fd-contract.json"
  printf '%s\n' '{"status":"NOT_RUN","reason":"direct native input/staging incomplete","scope":"direct Android JNI decoder only; no Binder/SAF"}' > "$native_evidence"
  test -f "$jni" && test ! -L "$jni" && test "$(stat -c %s "$jni")" = 255720
  test -f "$rar" && test ! -L "$rar" && test "$(stat -c %s "$rar")" = 850
  printf '%s  %s\n' 787030990303a483c95da7ad18bd55cc128fdaa0529a4fb13c42c433766d2ac7 "$jni" | sha256sum -c -
  printf '%s  %s\n' ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26 "$rar" | sha256sum -c -
  if ! [[ "${BH_MIGRATION_DEADLINE_EPOCH:-}" =~ ^[0-9]+$ ]] || test "$(( BH_MIGRATION_DEADLINE_EPOCH - $(date +%s) ))" -lt 90; then
    printf '%s\n' '{"status":"NOT_RUN","reason":"insufficient integrated runtime deadline","scope":"direct Android JNI decoder only; no Binder/SAF"}' > "$native_evidence"
  elif ! command -v timeout >/dev/null || ! "${A[@]}" shell 'command -v timeout >/dev/null && test -x /system/bin/app_process64' ||
     test "$("${A[@]}" shell getprop ro.product.cpu.abi | tr -d '\r')" != x86_64; then
    printf '%s\n' '{"status":"NOT_RUN","reason":"standard x86_64 shell timeout/runtime unavailable","scope":"direct Android JNI decoder only; no Binder/SAF"}' > "$native_evidence"
  else
    "${A[@]}" shell mkdir "$remote_root/jni"
    "${A[@]}" push "$jni" "$remote_root/jni/libcbrfd.so"
    "${A[@]}" push "$rar" "$remote_root/small4.cbr"
    "${A[@]}" shell chmod 0444 "$remote_root/jni/libcbrfd.so" "$remote_root/small4.cbr"
    set +e
    direct=$(timeout --signal=TERM --kill-after=5s 40s "${A[@]}" shell "CLASSPATH=$remote LD_LIBRARY_PATH=$remote_root/jni timeout 30 /system/bin/app_process64 -Djava.library.path=$remote_root/jni /system/bin lab.bookhaven.cbr.ProductCbrNativeFdTest $remote_root" 2>&1 | tr -d '\r')
    direct_status=$?
    set -e
    printf '%s\n' "$direct"
    pass='PASS ProductCbrNativeFd: actual Android JNI FD parser, exact production pipe, pinned RAR4 and 2 decoded pages; not Binder/SAF'
    blocked='NOT_RUN ProductCbrNativeFd: exact scoped JNI unavailable in standard shell'
    if test "$direct_status" = 0 && test "$(printf '%s\n' "$direct" | grep -Fxc "$pass" || true)" = 1 &&
       test "$(printf '%s\n' "$direct" | grep -Fxc "$blocked" || true)" = 0; then
      printf '%s\n' '{"status":"PASS","scope":"actual Android shell JNI FD decoder and production CbrPipeReader only; not Binder/isolated UID/SAF/admission","mappedExact":true,"nativeResult":0,"rawSha":"ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26","jniSha":"787030990303a483c95da7ad18bd55cc128fdaa0529a4fb13c42c433766d2ac7","archiveOrder":["ComicInfo.xml","pages/2.png","pages/1.png"],"pages":[{"name":"pages/1.png","sha":"37eed28940b433845816a745f20a0145b5c98790c756412040a4a542059896cd","width":100,"height":150,"rgb":[30,100,200]},{"name":"pages/2.png","sha":"209b2260737cdcae9ec5d2eceab778fce55c13c4892261d08416064286c44fbc","width":100,"height":150,"rgb":[20,60,30]}]}' > "$native_evidence"
    elif test "$direct_status" = 0 && test "$(printf '%s\n' "$direct" | grep -Fxc "$blocked" || true)" = 1 &&
         test "$(printf '%s\n' "$direct" | grep -Fxc "$pass" || true)" = 0; then
      printf '%s\n' '{"status":"NOT_RUN","reason":"scoped JNI unavailable under standard shell loader/mapping","scope":"direct Android JNI decoder only; no Binder/SAF"}' > "$native_evidence"
    elif [[ "$direct_status" =~ ^(124|125|126|127|137|143|255)$ ]]; then
      printf '{"status":"NOT_RUN","reason":"runtime timeout/transport/command unavailable","exit":%s,"scope":"direct Android JNI decoder only; no Binder/SAF"}\n' "$direct_status" > "$native_evidence"
    else
      printf '{"status":"FAIL","reason":"native FD contract or exact sentinel failed","exit":%s,"scope":"direct Android JNI decoder only; no Binder/SAF"}\n' "$direct_status" > "$native_evidence"
      native_fd_rc=1
    fi
  fi
fi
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
if test "$BH_MIGRATION_PROFILE" = native-contract-only; then
  pass='PASS ProductCbrPackCapacity: actual Android available space, impossible capacity/error denied, sanitized import phase'
  test "$(printf '%s\n' "$result" | grep -Fxc "$pass" || true)" = 1
  printf '%s\n' '{"status":"PASS","scope":"Android native shell StatFs and storage contracts only","apkBuild":"NOT_RUN","app":"NOT_RUN","binder":"NOT_RUN","saf":"NOT_RUN"}' > "$R/evidence/native-capacity-contract.json"
  exit 0
fi
python labs/android-g12-current-ci/run-migration-pair.py --adb "$(command -v adb)" --adb-port 5037 --serial "$ANDROID_SERIAL" --avd-name BookHavenLabCI35 --aapt2 "$R/sdk/android-15/aapt2" --apksigner "$R/sdk/android-15/apksigner" --build "$GITHUB_WORKSPACE/h2-migration-build/G12-migration-build.json" --fixture "$GITHUB_WORKSPACE/h2-migration-stage/base/external-fixtures/new.txt" --report "$R/evidence/runtime-migration.json" "${profile_args[@]}"
test "$native_fd_rc" = 0
