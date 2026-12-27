#!/bin/sh
# ASSET-FREE actual native source + synthetic fixture. Never uses retail certificate.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
: "${SOURCE_ROOT:?exact candidate checkout}"
: "${ANDROID_JAR:?SDK35 android.jar}"
: "${ECJ_JAR:?ECJ 3.40.0 jar}"
: "${BUILD_TOOLS:?Android SDK build tools}"
: "${LAB_OUT:?new isolated output path}"
test ! -e "$LAB_OUT" || { echo 'LAB_OUT must not exist';exit 2; }
mkdir -p "$LAB_OUT";out=$(CDPATH= cd -- "$LAB_OUT" && pwd)
mkdir -p "$out/deps" "$out/jars" "$out/res" "$out/gen" "$out/classes" "$out/dex"
manifest="$root/AndroidManifest.xml"
python3 "$root/stage.py" "$SOURCE_ROOT" "$out"
if [ "${LAB_GAME:-0}" = 1 ]; then manifest="$root/GameAndroidManifest.xml"; python3 "$root/stage-game.py" "$SOURCE_ROOT" "$out" "$out/src/org/brick/bookhaven/r13"; fi
if [ "${LAB_DRIVE:-0}" = 1 ]; then
 test "${LAB_GAME:-0}" = 1; : "${VENDOR_ROOT:?verified public fflate vendor directory}"
 manifest="$root/DriveAndroidManifest.xml"
 python3 "$root/stage-drive.py" "$SOURCE_ROOT" "$out" "$VENDOR_ROOT" "$out/src/org/brick/bookhaven/r13"
fi
# Reuse the independently pinned official dependency closure, never latest.
deps="$root/../g17-webkit"
if [ -n "${DEPS_CACHE:-}" ]; then cp "$DEPS_CACHE"/*.aar "$DEPS_CACHE"/*.jar "$DEPS_CACHE"/*.pom "$out/deps/";fi
python3 "$deps/fetch-deps.py" "$out/deps"
for a in "$out"/deps/*.aar; do
 name=$(basename "$a" .aar);unzip -p "$a" classes.jar > "$out/jars/$name.jar"
 mkdir -p "$out/res/$name";unzip -qo "$a" 'res/*' -d "$out/res/$name" || true
 if [ -d "$out/res/$name/res" ]; then "$BUILD_TOOLS/aapt2" compile --dir "$out/res/$name/res" -o "$out/$name.flat.zip"; fi
done
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$manifest" -A "$out/assets" --java "$out/gen" --extra-packages androidx.core --auto-add-overlay -o "$out/undexed.apk" "$out"/*.flat.zip
classpath="$ANDROID_JAR:$(find "$out/jars" -name '*.jar' -printf '%p:')$(find "$out/deps" -maxdepth 1 -name '*.jar' -printf '%p:')"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$classpath" -d "$out/classes" $(find "$out/src" "$out/gen" -name '*.java' -print)
(cd "$out/classes";zip -qr "$out/lab-code.jar" .)
runtime=$(python3 - "$deps" "$out" <<'PY'
import json,sys,pathlib
root,out=map(pathlib.Path,sys.argv[1:]);lock=json.loads((root/'dependencies.lock.json').read_text())
for a in lock['artifacts']:
 if a['runtime']:
  p=out/'jars'/(a['file'][:-4]+'.jar') if a['file'].endswith('.aar') else out/'deps'/a['file']
  print(p)
PY
)
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$out/dex" "$out/lab-code.jar" $runtime
cp "$out/undexed.apk" "$out/unsigned.apk"
(cd "$out/dex";zip -q "$out/unsigned.apk" classes*.dex)
"$BUILD_TOOLS/zipalign" -f -p 4 "$out/unsigned.apk" "$out/aligned.apk"
keytool -genkeypair -storetype PKCS12 -keystore "$out/disposable.p12" -alias test-only -storepass synthetic-lab-only -keypass synthetic-lab-only -dname "CN=Disposable G17 Real Controller Lab" -keyalg RSA -keysize 2048 -validity 10 >/dev/null 2>&1
"$BUILD_TOOLS/apksigner" sign --ks "$out/disposable.p12" --ks-pass pass:synthetic-lab-only --out "$out/G17-Real-Controller-Lab.apk" "$out/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$out/G17-Real-Controller-Lab.apk"
python3 "$root/verify-apk-zip.py" "$out/G17-Real-Controller-Lab.apk"
permissions=$("$BUILD_TOOLS/aapt2" dump permissions "$out/G17-Real-Controller-Lab.apk")
expected="org.brick.bookhaven.labsecure";if [ "${LAB_GAME:-0}" = 1 ]; then expected="org.brick.bookhaven.labsecure5";fi
if [ "${LAB_DRIVE:-0}" = 1 ]; then expected="org.brick.bookhaven.labsecure6";fi
test "$permissions" = "package: $expected" || { echo "Lab APK identity/permissions mismatch";exit 3; }
printf "%s\n" "$permissions"
sha256sum "$out/G17-Real-Controller-Lab.apk"
