#!/bin/bash
# R40 stable release candidate. Reuses the exact approved and signed R40 preview
# assets and verifies the original R32 stable identity before rebuilding. Never
# create a signing key or publish a gift here.
set -euo pipefail
PREVIOUS="$(realpath "${1:?approved signed R40 Preview APK}")"
BASE_STABLE="$(realpath "${2:?original signed R32 stable APK}")"
KEY="$(realpath "${3:?original stable keystore p12}")"
PASS="$(realpath "${4:?private keystore password file}")"
cd "$(dirname "$0")"
BUILD="$PWD"
REPO="$(realpath ..)"
BT="$BUILD/toolchain/android-15"
ANDROID_JAR="$BUILD/toolchain/android-35/android.jar"
ECJ="$BUILD/toolchain/ecj-3.40.0.jar"
PACKAGE="org.brick.bookhaven"
PREVIEW_CERT="b30449043f6c235776358f3417849730c5f4c0f8e8b1515553e56bd946abc5aa"
EXPECTED_CERT="40cc0c167ed2cad09fc87b4b1ee5b81edefc0704e2d6950fbf74daf96e84ca39"
PREVIOUS_HASH="752889ab766b65cf1664cedcdff04dc067007cd7c29804b5427d6424d15c3eb7"
BASE_STABLE_HASH="f6758b3a9d3a2e2c049b33186451a86ee6914e5ca86d79cb197100f76bcb49a8"
for f in "$PREVIOUS" "$BASE_STABLE" "$KEY" "$PASS" "$BT/aapt2" "$BT/apksigner" "$BT/zipalign" "$BT/d8" "$ANDROID_JAR" "$ECJ"; do test -s "$f"; done
test "$(sha256sum "$PREVIOUS"|cut -d' ' -f1)" = "$PREVIOUS_HASH"
"$BT/apksigner" verify --print-certs "$PREVIOUS" |grep -F "certificate SHA-256 digest: $PREVIEW_CERT"
test "$(sha256sum "$BASE_STABLE"|cut -d' ' -f1)" = "$BASE_STABLE_HASH"
"$BT/apksigner" verify --print-certs "$BASE_STABLE" |grep -F "certificate SHA-256 digest: $EXPECTED_CERT"
"$BT/aapt2" dump badging "$BASE_STABLE" | grep -F "name='org.brick.bookhaven' versionCode='3200' versionName='0.32.0'"
test "$(keytool -exportcert -storetype PKCS12 -keystore "$KEY" -alias bookhaven -storepass:file "$PASS" |sha256sum|cut -d' ' -f1)" = "$EXPECTED_CERT"
umask 077
ST="$BUILD/work/r40-stable-build"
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
# Refuse any divergence between the approved preview runtime and source code.
# Public code changes are checked by Git; additional private runtime assets are
# inherited verbatim from the exact approved preview (never published).
import subprocess
base='9bbf8ec5c132c87704b90e7cd75802fd13d8ad02'
for rel in subprocess.check_output(['git','-C',str(repo),'ls-tree','-r','--name-only',base,'prototype','--']).decode().splitlines():
 source=repo/rel;dest=st/'assets'/rel
 if dest.is_file(): assert source.read_bytes()==dest.read_bytes(),rel
shutil.copytree(repo/'android-build/res/values',st/'res/values',dirs_exist_ok=True)
(st/'AndroidManifest.xml').write_text((repo/'android-build/AndroidManifest.xml').read_text())
PY
test -s "$ST/assets/prototype/vendor/ocr/worker.min.js"
test -s "$ST/assets/prototype/vendor/ocr/models/spa.traineddata.gz"
test -s "$ST/assets/prototype/vendor/ocr/models/eng.traineddata.gz"
"$BT/aapt2" compile --dir "$ST/res" -o "$ST/res.zip"
"$BT/aapt2" link --manifest "$ST/AndroidManifest.xml" -I "$ANDROID_JAR" --min-sdk-version 26 --target-sdk-version 35 --version-code 4000 --version-name 0.40.0 --no-auto-version -A "$ST/assets" -o "$ST/unsigned-res.apk" "$ST/res.zip"
java -jar "$ECJ" -8 -proc:none -nowarn -classpath "$ANDROID_JAR" -d "$ST/classes" $(find "$BUILD/src" -name '*.java' -print)
(cd "$ST/classes";zip -q -r "$ST/classes.jar" .)
"$BT/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$ST/dex" "$ST/classes.jar"
(cd "$ST/dex";zip -q -X -0 "$ST/unsigned-res.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$ST/unsigned-res.apk" "$ST/aligned.apk"
APK="$BUILD/dist/BookHaven.apk"
"$BT/apksigner" sign --ks "$KEY" --ks-key-alias bookhaven --ks-pass file:"$PASS" --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --out "$APK" "$ST/aligned.apk"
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
assert f"name='{package}'" in bad and "versionCode='4000'" in bad and "versionName='0.40.0'" in bad and "application-label:'BookHaven'" in bad
assert "minSdkVersion:'26'" in bad and "targetSdkVersion:'35'" in bad and "launchable-activity: name='org.brick.bookhaven.r13.MainActivity'" in bad
permissions=sorted(re.findall(r"uses-permission(?:-sdk-\d+)?: name='([^']+)'",p))
assert permissions==['android.permission.FOREGROUND_SERVICE','android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK','android.permission.INTERNET']
assets={f.relative_to(st).as_posix():sha256(f.read_bytes()).hexdigest() for f in (st/'assets').rglob('*') if f.is_file()}
with ZipFile(apk) as z:
 assert z.testzip() is None and z.read('classes.dex').startswith(b'dex\n')
 assert sha256(z.read('classes.dex')).digest()==sha256((st/'dex/classes.dex').read_bytes()).digest()
 assert set(n for n in z.namelist() if n.startswith('assets/') and not n.endswith('/'))==set(assets)
 assert all(sha256(z.read(n)).hexdigest()==d for n,d in assets.items())
 with ZipFile(os.environ['PREVIOUS']) as prev:
  assert all(sha256(prev.read(n)).hexdigest()==d for n,d in assets.items())
  assert z.read('classes.dex')==prev.read('classes.dex'), 'Native DEX differs from approved preview'
  assert len(assets)==507
 assert not any(n.endswith(('.p12','.jks','.keystore','.key','.pem','pass.txt','.pdf','.epub')) for n in z.namelist())
info={'status':'PASS_SIGNATURE_AND_ASSET_INTEGRITY','package':package,'version':'0.40.0','code':4000,'bytes':apk.stat().st_size,'sha256':sha256(apk.read_bytes()).hexdigest(),'cert_sha256':cert,'assets':len(assets),'permissions':permissions,'v2':True,'v3':True,'zipalign':'PASS','physical_android':'NOT_RUN'}
print(json.dumps(info,indent=2));(st/'verification.json').write_text(json.dumps(info,indent=2))
PY
