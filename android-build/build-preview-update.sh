#!/bin/bash
# R40 preview upgrade; use an authorized exact prior APK for private runtime
# assets and the original preview key. No new signing identities or releases.
set -euo pipefail
PREVIOUS="$(realpath "${1:?prior signed R39 Preview APK}")"
KEY="$(realpath "${2:?original R34 Preview keystore p12}")"
PASS="$(realpath "${3:?private keystore password file}")"
cd "$(dirname "$0")"
BUILD="$PWD"
REPO="$(realpath ..)"
BT="$BUILD/toolchain/android-15"
ANDROID_JAR="$BUILD/toolchain/android-35/android.jar"
ECJ="$BUILD/toolchain/ecj-3.40.0.jar"
PACKAGE="org.brick.bookhaven.preview.r34"
EXPECTED_CERT="b30449043f6c235776358f3417849730c5f4c0f8e8b1515553e56bd946abc5aa"
PREVIOUS_HASH="26e37970aa8be9e71d242d7e0fe3f6ec64639cbc7664c5bc26fea63ddc39a7b1"
for f in "$PREVIOUS" "$KEY" "$PASS" "$BT/aapt2" "$BT/apksigner" "$BT/zipalign" "$BT/d8" "$ANDROID_JAR" "$ECJ"; do test -s "$f"; done
test "$(sha256sum "$PREVIOUS"|cut -d' ' -f1)" = "$PREVIOUS_HASH"
"$BT/apksigner" verify --print-certs "$PREVIOUS" |grep -F "certificate SHA-256 digest: $EXPECTED_CERT"
test "$(keytool -exportcert -storetype PKCS12 -keystore "$KEY" -alias bookhaven-preview-r34 -storepass:file "$PASS" |sha256sum|cut -d' ' -f1)" = "$EXPECTED_CERT"
umask 077
ST="$BUILD/work/r40-build"
rm -rf "$ST"
mkdir -p "$ST/assets" "$ST/res/drawable" "$ST/classes" "$ST/dex" "$BUILD/dist"
export REPO ST PREVIOUS
python3 - <<'PY'
from pathlib import Path
from zipfile import ZipFile
import os,re,shutil
repo=Path(os.environ['REPO']);st=Path(os.environ['ST'])
with ZipFile(os.environ['PREVIOUS']) as z:
 for n in z.namelist():
  if not n.startswith('assets/') or n.endswith('/'):continue
  path=Path(n);assert not path.is_absolute() and '..' not in path.parts
  assert not re.search(r'(secret|/\.env(?:\.|$)|pass\.txt|\.p12$|\.jks$|\.keystore$|\.pem$|\.key$|\.pdf$|\.epub$)',n,re.I),n
  f=st/n;f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(z.read(n))
 (st/'res/drawable/ic_launcher.png').write_bytes(z.read('res/drawable/ic_launcher.png'))
# Explicit overlay of R40 public code. No unrelated files or protected assets.
files=['comic-reader.mjs', 'pdf-audio.mjs', 'pdf-ocr.mjs', 'physical-shelf.mjs', 'radial-layout.mjs', 'reader-document.mjs', 'reader-page-turn.mjs', 'reader-v2.css', 'vendor/README.md', 'vendor/page-flip/page-flip.mjs']
for f in files:
 source=repo/'prototype'/f;dest=st/'assets/prototype'/f
 dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(source,dest)
 for raw in [dest.read_bytes()]:
  assert not re.search(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',raw)
shutil.copytree(repo/'android-build/res/values',st/'res/values',dirs_exist_ok=True)
manifest=(repo/'android-build/AndroidManifest.xml').read_text().replace('package="org.brick.bookhaven"','package="org.brick.bookhaven.preview.r34"').replace('android:label="BookHaven"','android:label="BookHaven Preview"')
(st/'AndroidManifest.xml').write_text(manifest)
PY
bash "$REPO/tools/prepare-ocr-vendor.sh" "$ST/assets/prototype/vendor/ocr"
"$BT/aapt2" compile --dir "$ST/res" -o "$ST/res.zip"
"$BT/aapt2" link --manifest "$ST/AndroidManifest.xml" -I "$ANDROID_JAR" --min-sdk-version 26 --target-sdk-version 35 --version-code 4000 --version-name 0.40.0-preview --no-auto-version -A "$ST/assets" -o "$ST/unsigned-res.apk" "$ST/res.zip"
java -jar "$ECJ" -8 -proc:none -nowarn -classpath "$ANDROID_JAR" -d "$ST/classes" $(find "$BUILD/src" -name '*.java' -print)
(cd "$ST/classes";zip -q -r "$ST/classes.jar" .)
"$BT/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$ST/dex" "$ST/classes.jar"
(cd "$ST/dex";zip -q -X -0 "$ST/unsigned-res.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$ST/unsigned-res.apk" "$ST/aligned.apk"
APK="$BUILD/dist/BookHaven-Preview.apk"
"$BT/apksigner" sign --ks "$KEY" --ks-key-alias bookhaven-preview-r34 --ks-pass file:"$PASS" --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --out "$APK" "$ST/aligned.apk"
"$BT/apksigner" verify --verbose --print-certs "$APK" > "$ST/signature.txt"
"$BT/aapt2" dump badging "$APK" > "$ST/badging.txt"
"$BT/aapt2" dump permissions "$APK" > "$ST/permissions.txt"
"$BT/zipalign" -c -p 4 "$APK"
export APK EXPECTED_CERT PACKAGE
python3 - <<'PY'
from pathlib import Path
from zipfile import ZipFile
from hashlib import sha256
import os,re,json
apk=Path(os.environ['APK']);st=Path(os.environ['ST']);cert=os.environ['EXPECTED_CERT'];package=os.environ['PACKAGE']
sig=(st/'signature.txt').read_text();bad=(st/'badging.txt').read_text();p=(st/'permissions.txt').read_text()
assert f'certificate SHA-256 digest: {cert}' in sig and 'Verified using v2 scheme (APK Signature Scheme v2): true' in sig and 'Verified using v3 scheme (APK Signature Scheme v3): true' in sig
assert f"name='{package}'" in bad and "versionCode='4000'" in bad and "versionName='0.40.0-preview'" in bad and "application-label:'BookHaven Preview'" in bad
assert "minSdkVersion:'26'" in bad and "targetSdkVersion:'35'" in bad and "launchable-activity: name='org.brick.bookhaven.r13.MainActivity'" in bad
permissions=sorted(re.findall(r"uses-permission(?:-sdk-\d+)?: name='([^']+)'",p))
assert permissions==['android.permission.FOREGROUND_SERVICE','android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK','android.permission.INTERNET']
assets={f.relative_to(st).as_posix():sha256(f.read_bytes()).hexdigest() for f in (st/'assets').rglob('*') if f.is_file()}
with ZipFile(apk) as z:
 assert z.testzip() is None and z.read('classes.dex').startswith(b'dex\n')
 assert sha256(z.read('classes.dex')).digest()==sha256((st/'dex/classes.dex').read_bytes()).digest()
 assert set(n for n in z.namelist() if n.startswith('assets/') and not n.endswith('/'))==set(assets)
 assert all(sha256(z.read(n)).hexdigest()==d for n,d in assets.items())
 assert not any(n.endswith(('.p12','.jks','.keystore','.key','.pem','pass.txt','.pdf','.epub')) for n in z.namelist())
info={'status':'PASS_SIGNATURE_AND_ASSET_INTEGRITY','package':package,'version':'0.40.0-preview','code':4000,'bytes':apk.stat().st_size,'sha256':sha256(apk.read_bytes()).hexdigest(),'cert_sha256':cert,'assets':len(assets),'permissions':permissions,'v2':True,'v3':True,'zipalign':'PASS','physical_android':'NOT_RUN'}
print(json.dumps(info,indent=2));(st/'verification.json').write_text(json.dumps(info,indent=2))
PY
