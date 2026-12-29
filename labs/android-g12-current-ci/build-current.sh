#!/bin/bash
set -euo pipefail
: "${STAGE:?}" "${SDK:?}" "${BT:?}" "${ECJ:?}" "${DEPS:?}" "${VENDOR:?}" "${LOCK:?}"
STAGE=$(realpath "$STAGE"); SDK=$(realpath "$SDK"); BT=$(realpath "$BT"); ECJ=$(realpath "$ECJ"); DEPS=$(realpath "$DEPS"); VENDOR=$(realpath "$VENDOR"); LOCK=$(realpath "$LOCK")
cd "$STAGE"
PKG=$(python -c 'import json; print(json.load(open("SOURCE-PINS.json"))["package"])')
test "$PKG" = org.brick.bookhaven.g12currentlab
test ! -e build
mkdir -p build/{res,classes,dex,gen,jars} assets/update assets/prototype/vendor/fflate
(cd "$VENDOR/fflate"; printf '%s\n' '5b481cfde32ce03ade6f88e8be3561ffacb56962ae4451da4506b0ed3a6c378c  index.mjs' '0a1df3a083d0c010560aa342e87959c8c1070e6fd54545741f083f22d0c8b551  LICENSE'|sha256sum -c -)
cp "$VENDOR/fflate/"{index.mjs,LICENSE} assets/prototype/vendor/fflate/
# Same disposable test signer for A and metadata-only archive B. Never production signing.
keytool -genkeypair -storetype PKCS12 -keystore build/disposable.p12 -alias lab-only -storepass synthetic-lab-only -keypass synthetic-lab-only -dname "CN=Disposable G12 Integrated Synthetic" -keyalg RSA -keysize 2048 -validity 5 >/dev/null 2>&1
printf '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="%s" android:versionCode="7002" android:versionName="0.1.1"><uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35"/><application android:allowBackup="false"/></manifest>\n' "$PKG" > build/manifest-b.xml
"$BT/aapt2" link -I "$SDK" --manifest build/manifest-b.xml -o build/b-unsigned.apk
# Fixed original synthetic archive padding keeps SLOW cancellation observable; no user contents.
mkdir -p build/b-fixture/assets
python - <<'PYPAD'
import hashlib,pathlib
pathlib.Path('build/b-fixture/assets/synthetic-padding.bin').write_bytes(b''.join(hashlib.sha256(i.to_bytes(4,'big')).digest() for i in range(1024)))
PYPAD
(cd build/b-fixture;zip -0 -q ../b-unsigned.apk assets/synthetic-padding.bin)

"$BT/zipalign" -f -p 4 build/b-unsigned.apk build/b-aligned.apk
"$BT/apksigner" sign --v4-signing-enabled false --ks build/disposable.p12 --ks-pass pass:synthetic-lab-only --out assets/update/fixture-b.apk build/b-aligned.apk
CERT=$("$BT/apksigner" verify --print-certs assets/update/fixture-b.apk|sed -n 's/^Signer #1 certificate SHA-256 digest: //p')
test "${#CERT}" = 64
python - "$PKG" "$CERT" <<'PY'
import pathlib,sys,hashlib,json
p=pathlib.Path("assets/update");b=(p/"fixture-b.apk").read_bytes();q=pathlib.Path("src/org/brick/bookhaven/r13/PrivateUpdateClient.java");s=q.read_text();assert s.count("@@TEST_SIGNER@@")==1;q.write_text(s.replace("@@TEST_SIGNER@@",sys.argv[2]))
(p/"release.json").write_text(json.dumps(dict(packageName=sys.argv[1],certificateSha256=sys.argv[2],versionCode=7002,versionName="0.1.1",minSdk=26,bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),downloadPath="/__bookhaven/updates/v1/apk/7002",notes=["Synthetic archive verification only; no installation."])))
PY
# Exact official dependency cache verification.
python - "$DEPS" "$LOCK" <<'PYLOCK'
import hashlib,json,pathlib,sys
root=pathlib.Path(sys.argv[1]);lock=json.load(open(sys.argv[2]))
for a in lock["artifacts"]:
 p=root/a["file"];assert hashlib.sha256(p.read_bytes()).hexdigest()==a["sha256"],p
PYLOCK
for a in "$DEPS"/*.aar; do
 name=$(basename "$a" .aar);unzip -p "$a" classes.jar > "build/jars/$name.jar"
 mkdir -p "build/res/$name";unzip -qo "$a" 'res/*' -d "build/res/$name" || true
 if [ -d "build/res/$name/res" ];then "$BT/aapt2" compile --dir "build/res/$name/res" -o "build/$name.flat.zip";fi
done
"$BT/aapt2" link -I "$SDK" --manifest AndroidManifest.xml -A assets -0 ogg --java build/gen --extra-packages androidx.core --auto-add-overlay -o build/undexed.apk build/*.flat.zip
classpath="$SDK:$(find build/jars -name '*.jar' -printf '%p:')$(find "$DEPS" -maxdepth 1 -name '*.jar' -printf '%p:')"
java -jar "$ECJ" -8 -proc:none -nowarn -cp "$classpath" -d build/classes $(find src build/gen -name '*.java' -print)
(cd build/classes;zip -qr ../code.jar .)
runtime=$(python - "$DEPS" "$LOCK" <<'PY'
import json,pathlib,sys
lock=json.load(open(sys.argv[2]))
for a in lock["artifacts"]:
 if a["runtime"]:
  print("build/jars/"+a["file"][:-4]+".jar" if a["file"].endswith(".aar") else sys.argv[1]+"/"+a["file"])
PY
)
"$BT/d8" --min-api 26 --lib "$SDK" --output build/dex build/code.jar $runtime
cp build/undexed.apk build/unsigned.apk
(cd build/dex;zip -q ../unsigned.apk classes*.dex)
"$BT/zipalign" -f -p 4 build/unsigned.apk build/aligned.apk
"$BT/apksigner" sign --v4-signing-enabled false --ks build/disposable.p12 --ks-pass pass:synthetic-lab-only --out build/G12-Flow.apk build/aligned.apk
"$BT/apksigner" verify --verbose --print-certs build/G12-Flow.apk
"$BT/aapt2" dump permissions build/G12-Flow.apk
sha256sum build/G12-Flow.apk
