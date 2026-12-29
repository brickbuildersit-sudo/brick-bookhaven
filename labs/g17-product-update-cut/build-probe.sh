#!/usr/bin/env bash
# Zero-permission synthetic WebView updater probe. No production signer/data.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
: "${SOURCE_ROOT:?exact candidate source checkout}" "${ANDROID_JAR:?SDK35}" "${ECJ_JAR:?ECJ3.40}" "${BUILD_TOOLS:?build-tools35}" "${DEPS_CACHE:?verified public Maven cache}" "${LAB_OUT:?new output folder}"
test ! -e "$LAB_OUT"
mkdir -p "$LAB_OUT"; OUT="$(cd "$LAB_OUT" && pwd)"
mkdir -p "$OUT"/{src,assets/prototype,deps,jars,res,gen,classes,dex}
python "$HERE/stage-update-cut.py" "$SOURCE_ROOT" "$OUT/candidate"
cp "$OUT/candidate/prototype/"*.mjs "$OUT/assets/prototype/"
cp "$HERE/fixture/"*.html "$HERE/fixture/"*.mjs "$OUT/assets/prototype/"
cp "$HERE/fixture/UpdateProbeActivity.java" "$HERE/SecureUpdateChannel.java" "$HERE/ProductUpdateProtocol.java" "$OUT/src/"
cp "$DEPS_CACHE/"*.aar "$DEPS_CACHE/"*.jar "$DEPS_CACHE/"*.pom "$OUT/deps/"
python "$SOURCE_ROOT/android-build/lab/g17-webkit/fetch-deps.py" "$OUT/deps"
for a in "$OUT"/deps/*.aar; do
 n=$(basename "$a" .aar);unzip -p "$a" classes.jar > "$OUT/jars/$n.jar"
 mkdir -p "$OUT/res/$n";unzip -qo "$a" 'res/*' -d "$OUT/res/$n" || true
 if [ -d "$OUT/res/$n/res" ]; then "$BUILD_TOOLS/aapt2" compile --dir "$OUT/res/$n/res" -o "$OUT/$n.flat.zip";fi
done
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$HERE/fixture/AndroidManifest.xml" -A "$OUT/assets" --java "$OUT/gen" --extra-packages androidx.core --auto-add-overlay -o "$OUT/undexed.apk" "$OUT"/*.flat.zip
CP="$ANDROID_JAR:$(find "$OUT/jars" "$OUT/deps" -name '*.jar' -printf '%p:')"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$CP" -d "$OUT/classes" $(find "$OUT/src" "$OUT/gen" -name '*.java')
(cd "$OUT/classes";zip -qr "$OUT/probe.jar" .)
# Compile the full staged product Java host, not an APK with a real package/signer.
mkdir "$OUT/product-classes"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$CP" -d "$OUT/product-classes" $(find "$OUT/candidate/src" -name '*.java')
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -d "$OUT/classes" "$HERE/ProductUpdateProtocol.java" "$HERE/ProductUpdateProtocolTest.java"
java -cp "$OUT/classes" org.brick.bookhaven.r13.ProductUpdateProtocolTest
python - "$SOURCE_ROOT" "$OUT" <<'PY' > "$OUT/runtime.list"
import json,sys
from pathlib import Path
root,out=map(Path,sys.argv[1:])
for a in json.loads((root/'android-build/lab/g17-webkit/dependencies.lock.json').read_text())['artifacts']:
 if a['runtime']:print(out/'jars'/(a['file'][:-4]+'.jar') if a['file'].endswith('.aar') else out/'deps'/a['file'])
PY
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$OUT/dex" "$OUT/probe.jar" $(cat "$OUT/runtime.list")
cp "$OUT/undexed.apk" "$OUT/unsigned.apk"
(cd "$OUT/dex";zip -q "$OUT/unsigned.apk" classes*.dex)
"$BUILD_TOOLS/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
keytool -genkeypair -storetype PKCS12 -keystore "$OUT/disposable.p12" -alias test-only -storepass synthetic-lab-only -keypass synthetic-lab-only -dname 'CN=Disposable G17 Update Cut' -keyalg RSA -keysize 2048 -validity 10 >/dev/null 2>&1
"$BUILD_TOOLS/apksigner" sign --ks "$OUT/disposable.p12" --ks-pass pass:synthetic-lab-only --out "$OUT/G17UpdateCut.apk" "$OUT/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$OUT/G17UpdateCut.apk" > "$OUT/signature.txt"
"$BUILD_TOOLS/zipalign" -c -p 4 "$OUT/G17UpdateCut.apk"
test "$("$BUILD_TOOLS/aapt2" dump permissions "$OUT/G17UpdateCut.apk")" = "package: org.brick.bookhaven.g17updatecut"
sha256sum "$OUT/G17UpdateCut.apk"
