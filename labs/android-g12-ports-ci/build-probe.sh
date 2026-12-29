#!/bin/bash
set -euo pipefail
: "${REPO:?exact source checkout}" "${ECJ:?existing ECJ 3.40}" "${SDK:?SDK35 android.jar}" "${BT:?build tools}" "${OUT:?fresh isolated output}"
HERE=$(cd "$(dirname "$0")" && pwd)
test ! -e "$OUT"
mkdir -p "$OUT/assets/update" "$OUT/assets/assets/music" "$OUT/classes" "$OUT/dex"
OUT=$(cd "$OUT" && pwd)
keytool -genkeypair -storetype PKCS12 -keystore "$OUT/disposable.p12" -alias lab-only -storepass synthetic-lab-only -keypass synthetic-lab-only -dname "CN=Disposable G12 Native Ports Probe" -keyalg RSA -keysize 2048 -validity 5 >/dev/null 2>&1
"$BT/aapt2" link -I "$SDK" --manifest "$HERE/manifest-b.xml" -o "$OUT/b-unsigned.apk"
"$BT/zipalign" -f -p 4 "$OUT/b-unsigned.apk" "$OUT/b-aligned.apk"
"$BT/apksigner" sign --v4-signing-enabled false --ks "$OUT/disposable.p12" --ks-pass pass:synthetic-lab-only --out "$OUT/assets/update/fixture-b.apk" "$OUT/b-aligned.apk"
CERT=$("$BT/apksigner" verify --print-certs "$OUT/assets/update/fixture-b.apk" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p')
test "${#CERT}" = 64
python3 "$HERE/stage-probe.py" "$REPO" "$OUT/staged" "$CERT"
python3 - "$OUT/assets/update" "$CERT" <<'PY'
import pathlib,sys,hashlib,json
p=pathlib.Path(sys.argv[1]);b=(p/'fixture-b.apk').read_bytes()
(p/'release.json').write_text(json.dumps(dict(packageName='org.brick.bookhaven.g12portprobe',certificateSha256=sys.argv[2],versionCode=7002,versionName='0.1.1',minSdk=26,bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),downloadPath='/__bookhaven/updates/v1/apk/7002',notes=['Synthetic archive verification only; do not install.'])))
PY
# Original nonmusical test tones; no copyrighted material, not ambience assets.
ffmpeg -v error -f lavfi -i 'sine=frequency=440:sample_rate=22050:duration=4' -c:a libvorbis -q:a 3 "$OUT/assets/assets/music/herbs.ogg"
ffmpeg -v error -f lavfi -i 'sine=frequency=660:sample_rate=22050:duration=4' -c:a libvorbis -q:a 3 "$OUT/assets/assets/music/snow-queen.ogg"
java -jar "$ECJ" -8 -proc:none -nowarn -classpath "$SDK" -d "$OUT/classes" "$OUT/staged/"*.java
(cd "$OUT/classes";zip -qr "$OUT/probe.jar" .)
"$BT/d8" --min-api 26 --lib "$SDK" --output "$OUT/dex" "$OUT/probe.jar"
"$BT/aapt2" link -I "$SDK" --manifest "$HERE/manifest-a.xml" -A "$OUT/assets" -0 ogg -o "$OUT/a-unsigned.apk"
(cd "$OUT/dex";zip -q "$OUT/a-unsigned.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$OUT/a-unsigned.apk" "$OUT/a-aligned.apk"
"$BT/apksigner" sign --v4-signing-enabled false --ks "$OUT/disposable.p12" --ks-pass pass:synthetic-lab-only --out "$OUT/G12-PortProbe.apk" "$OUT/a-aligned.apk"
"$BT/apksigner" verify --verbose --print-certs "$OUT/G12-PortProbe.apk"
"$BT/zipalign" -c -p 4 "$OUT/G12-PortProbe.apk"
"$BT/aapt2" dump permissions "$OUT/G12-PortProbe.apk"
sha256sum "$OUT/G12-PortProbe.apk" "$OUT/assets/update/fixture-b.apk"
