#!/bin/sh
# Separate synthetic lab APK. Does not read any existing keystore or BookHaven assets.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
: "${ANDROID_JAR:?path to Android SDK35 android.jar}"
: "${ECJ_JAR:?path to ECJ 3.40.0 jar}"
: "${BUILD_TOOLS:?path to Android SDK build-tools}"
: "${LAB_OUT:?new isolated output folder}"
mkdir -p "$LAB_OUT";out=$(CDPATH= cd -- "$LAB_OUT" && pwd)
mkdir -p "$out/deps" "$out/jars" "$out/res" "$out/gen" "$out/classes" "$out/dex"
python3 "$root/fetch-deps.py" "$out/deps"
for a in "$out"/deps/*.aar; do
 name=$(basename "$a" .aar);unzip -p "$a" classes.jar > "$out/jars/$name.jar"
 mkdir -p "$out/res/$name";unzip -qo "$a" 'res/*' -d "$out/res/$name" || true
 if [ -d "$out/res/$name/res" ]; then "$BUILD_TOOLS/aapt2" compile --dir "$out/res/$name/res" -o "$out/$name.flat.zip"; fi
done
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$root/AndroidManifest.xml" -A "$root/assets" --java "$out/gen" --extra-packages androidx.core --auto-add-overlay -o "$out/undexed.apk" "$out"/*.flat.zip
classpath="$ANDROID_JAR:$(find "$out/jars" -name '*.jar' -printf '%p:')$(find "$out/deps" -maxdepth 1 -name '*.jar' -printf '%p:')"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$classpath" -d "$out/classes" $(find "$root/src" "$out/gen" -name '*.java' -print)
(cd "$out/classes"; zip -qr "$out/lab-code.jar" .)
runtime=$(python3 - "$root" "$out" <<'PY'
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
(cd "$out/dex"; zip -q "$out/unsigned.apk" classes*.dex)
"$BUILD_TOOLS/zipalign" -f -p 4 "$out/unsigned.apk" "$out/aligned.apk"
if [ ! -f "$out/disposable-lab.p12" ]; then keytool -genkeypair -storetype PKCS12 -keystore "$out/disposable-lab.p12" -alias test-only -storepass synthetic-lab-only -keypass synthetic-lab-only -dname "CN=Disposable G17 lab only" -keyalg RSA -keysize 2048 -validity 10 >/dev/null 2>&1; fi
"$BUILD_TOOLS/apksigner" sign --ks "$out/disposable-lab.p12" --ks-pass pass:synthetic-lab-only --out "$out/G17-Bridge-Lab.apk" "$out/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$out/G17-Bridge-Lab.apk"
sha256sum "$out/G17-Bridge-Lab.apk"
