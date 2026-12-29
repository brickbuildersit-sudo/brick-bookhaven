#!/usr/bin/env bash
# Only this fresh CI profile; lower GPU surface cost, preserve app animations.
set -euo pipefail
: "${ANDROID_AVD_HOME:?}"
case "${BH_UI_API:?}" in 26|35);; *) exit 1;; esac
p="$ANDROID_AVD_HOME/BookHavenPDFCI${BH_UI_API}.avd/config.ini"
test -f "$p" && test ! -L "$p"
python - "$p" <<'PY'
import pathlib,sys
p=pathlib.Path(sys.argv[1])
updates={'hw.lcd.width':'786','hw.lcd.height':'1704','hw.lcd.density':'320','skin.dynamic':'yes','skin.name':'786x1704','skin.path':'_no_skin'}
lines=[line for line in p.read_text().splitlines() if line.partition('=')[0] not in updates]
lines.extend(k+'='+v for k,v in updates.items())
p.write_text('\n'.join(lines)+'\n')
PY
