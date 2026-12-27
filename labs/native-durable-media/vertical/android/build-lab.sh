#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
: "${SOURCE_ROOT:?actual checkout}"
: "${AUTHORITY_ROOT:?integrated labs/native-durable-media}"
: "${G17_ROOT:?verified hardened source}"
: "${PDF_VENDOR:?verified public PDF.js folder}"
: "${DEPS_CACHE:?verified G17 dependencies cache}"
: "${DEPS_LOCK:?pinned G17 dependencies.lock.json}"
: "${ANDROID_JAR:?verified SDK35}"
: "${ECJ_JAR:?verified ECJ}"
: "${BUILD_TOOLS:?verified Android build tools}"
: "${LAB_OUT:?new output}"
test ! -e "$LAB_OUT";mkdir -p "$LAB_OUT";out=$(cd "$LAB_OUT";pwd)
mkdir "$out/deps" "$out/jars" "$out/res" "$out/gen" "$out/classes" "$out/dex"
python3 "$root/android/stage.py" "$root" "$SOURCE_ROOT" "$AUTHORITY_ROOT" "$G17_ROOT" "$PDF_VENDOR" "$out/deps" "$out"
python3 - "$DEPS_LOCK" "$DEPS_CACHE" "$out/deps" <<'PY'
import json,pathlib,hashlib,shutil,sys
lock,cache,out=map(pathlib.Path,sys.argv[1:]);data=json.loads(lock.read_text())
for a in data['artifacts']:
 p=cache/a['file'];assert p.stat().st_size==a['bytes'] and hashlib.sha256(p.read_bytes()).hexdigest()==a['sha256'],p
 shutil.copyfile(p,out/p.name)
PY
for a in "$out"/deps/*.aar; do
 name=$(basename "$a" .aar);unzip -p "$a" classes.jar > "$out/jars/$name.jar"
 mkdir -p "$out/res/$name";unzip -qo "$a" 'res/*' -d "$out/res/$name" || true
 if [ -d "$out/res/$name/res" ];then "$BUILD_TOOLS/aapt2" compile --dir "$out/res/$name/res" -o "$out/$name.flat.zip";fi
done
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$root/android/AndroidManifest.xml" -A "$out/assets" --java "$out/gen" --extra-packages androidx.core --auto-add-overlay -o "$out/undexed.apk" "$out"/*.flat.zip
cp="$ANDROID_JAR:$(find "$out/jars" -name '*.jar' -printf '%p:')$(find "$out/deps" -maxdepth 1 -name '*.jar' -printf '%p:')"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$cp" -d "$out/classes" $(find "$out/src" "$out/gen" -name '*.java')
(cd "$out/classes";zip -qr "$out/lab-code.jar" .)
runtime=$(python3 - "$DEPS_LOCK" "$out" <<'PY'
import json,pathlib,sys
lock,out=map(pathlib.Path,sys.argv[1:])
for a in json.loads(lock.read_text())['artifacts']:
 if a['runtime']:print(out/'jars'/(a['file'][:-4]+'.jar') if a['file'].endswith('.aar') else out/'deps'/a['file'])
PY
)
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$out/dex" "$out/lab-code.jar" $runtime
cp "$out/undexed.apk" "$out/unsigned.apk";(cd "$out/dex";zip -q "$out/unsigned.apk" classes*.dex)
"$BUILD_TOOLS/zipalign" -f -p 4 "$out/unsigned.apk" "$out/aligned.apk"
signer=$(mktemp -d);trap 'rm -rf "$signer"' EXIT HUP INT TERM
PASS=$(python3 -c 'import secrets;print(secrets.token_hex(24))')
keytool -genkeypair -storetype PKCS12 -keystore "$signer/key.p12" -alias test-only -storepass "$PASS" -keypass "$PASS" -dname "CN=Disposable Native Library Vertical Lab" -keyalg RSA -keysize 2048 -validity 10 >/dev/null 2>&1
"$BUILD_TOOLS/apksigner" sign --ks "$signer/key.p12" --ks-pass "pass:$PASS" --out "$out/BookHaven-NativeVerticalLab.apk" "$out/aligned.apk"
unset PASS
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$out/BookHaven-NativeVerticalLab.apk"
"$BUILD_TOOLS/zipalign" -c -p 4 "$out/BookHaven-NativeVerticalLab.apk"
if "$BUILD_TOOLS/aapt2" dump permissions "$out/BookHaven-NativeVerticalLab.apk"|grep -q uses-permission;then exit 1;fi
sha256sum "$out/BookHaven-NativeVerticalLab.apk"
