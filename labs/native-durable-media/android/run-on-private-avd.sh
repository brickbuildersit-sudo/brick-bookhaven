#!/bin/sh
# Only a verified isolated emulator. No production or other package mutation.
set -eu
APK="${1:?Path to signed lab-only APK}"
SERIAL="${2:?Explicit emulator-NNNN serial}"
ADB="${ADB:-adb}"
PKG=org.brick.bookhaven.durablelab
COMP="$PKG/lab.bookhaven.DurableLabActivity"
case "$SERIAL" in emulator-[0-9]*) ;; *) echo "Refusing non-emulator serial";exit 1;;esac
adb_call(){ "$ADB" -s "$SERIAL" "$@"; }
test "$(adb_call shell getprop ro.kernel.qemu | tr -d '\r')" = 1 || { echo "Not verified emulator";exit 1; }
test "$(adb_call shell getprop sys.boot_completed | tr -d '\r')" = 1 || { echo "AVD not booted";exit 1; }
if adb_call shell pm path "$PKG" | grep -q '^package:'; then echo "Lab package already exists; do not overwrite or clear it. Use an explicitly approved fresh AVD.";exit 1;fi
adb_call install "$APK"
adb_call shell pm path "$PKG" | grep '^package:' || { echo "Lab identity not installed";exit 1; }
BASE="$(date +%s)$(python3 -c 'import secrets; print(secrets.token_hex(3))')"
log(){ adb_call logcat -d -v brief -s BH_DURABLELAB:I; }
wait_marker(){
 expected="$1";failed="$2";n=0
 while [ "$n" -lt 120 ]; do
  current="$(log)"
  if printf '%s\n' "$current" | grep -F "$failed" >/dev/null; then printf '%s\n' "$current" | grep -F "$failed";exit 1;fi
  if printf '%s\n' "$current" | grep -F "$expected"; then return;fi
  n=$((n+1));sleep 1
 done
 echo "NOT_RUN/timeout: $expected";exit 1
}
start(){
 command="$1";run="$2";phase="${3:-}"
 adb_call shell am force-stop "$PKG" # isolated test package only
 if [ -n "$phase" ]; then adb_call shell am start -W -n "$COMP" --es command "$command" --es run "$run" --es phase "$phase" || [ "$command" = kill ]
 else adb_call shell am start -W -n "$COMP" --es command "$command" --es run "$run";fi
}
REPEATS="${REPEATS:-1}"
case "$REPEATS" in 1|2|3|4|5|6|7|8|9|10) ;; *) echo "REPEATS must be 1..10";exit 1;;esac
i=1
while [ "$i" -le "$REPEATS" ]; do
 RUN="${BASE}r${i}"
 for phase in reserved chunk staged rename-before-directory-sync renamed committed sql-transaction; do
  start kill "$RUN" "$phase"
  wait_marker "KILL $RUN $phase pid=" "FAIL kill $RUN $phase"
  # Verify death/release, not merely a log. Next launch is explicit.
  n=0
  while [ -n "$(adb_call shell pidof "$PKG" 2>/dev/null | tr -d '\r' || true)" ] && [ "$n" -lt 10 ]; do sleep 1;n=$((n+1));done
  if [ -n "$(adb_call shell pidof "$PKG" 2>/dev/null | tr -d '\r' || true)" ]; then echo "Process did not terminate";exit 1;fi
  start recover "$RUN" "$phase"
  wait_marker "PASS recover $RUN $phase " "FAIL recover $RUN $phase"
 done
 start selfcheck "$RUN"
 wait_marker "PASS selfcheck $RUN - " "FAIL selfcheck $RUN -"
 i=$((i+1))
done
if [ "${RUN_BENCHMARK:-0}" = 1 ];then
 start benchmark "${BASE}b"
 wait_marker "PASS benchmark ${BASE}b - " "FAIL benchmark ${BASE}b -"
fi
echo "PASS requested isolated AVD run; package retained, no cleanup/clear/uninstall performed."
