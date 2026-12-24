#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
BASE="$(realpath "${1:?base APK}")"; KEY="$(realpath "${2:?preview p12}")"; PASS="$(realpath "${3:?password file}")"; shift 3
BT="$PWD/android-build/toolchain/android-15"; ECJ="$PWD/android-build/toolchain/ecj-3.40.0.jar"; JAR="$PWD/android-build/toolchain/android-35/android.jar"
CERT=b30449043f6c235776358f3417849730c5f4c0f8e8b1515553e56bd946abc5aa
"$BT/apksigner" verify --print-certs "$BASE" | grep -F "certificate SHA-256 digest: $CERT"
test "$(keytool -exportcert -storetype PKCS12 -keystore "$KEY" -alias bookhaven-preview-r34 -storepass:file "$PASS" | sha256sum | cut -d' ' -f1)" = "$CERT"
mkdir -p android-build/work/r49-preview/{classes,dex,dist}
java -jar "$ECJ" -8 -proc:none -nowarn -classpath "$JAR" -d android-build/work/r49-preview/classes $(find android-build/src -name '*.java')
(cd android-build/work/r49-preview/classes;zip -q -r ../classes.jar .)
"$BT/d8" --min-api 26 --lib "$JAR" --output android-build/work/r49-preview/dex android-build/work/r49-preview/classes.jar
python android-build/package-preview-r49.py "$BASE" android-build/work/r49-preview/dex/classes.dex android-build/work/r49-preview/unsigned.apk "$@"
"$BT/zipalign" -f -p 4 android-build/work/r49-preview/unsigned.apk android-build/work/r49-preview/aligned.apk
APK=android-build/work/r49-preview/dist/BookHaven-Preview.apk
"$BT/apksigner" sign --ks "$KEY" --ks-key-alias bookhaven-preview-r34 --ks-pass file:"$PASS" --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --out "$APK" android-build/work/r49-preview/aligned.apk
"$BT/apksigner" verify --verbose --print-certs "$APK" > android-build/work/r49-preview/dist/signature.txt
grep -F "certificate SHA-256 digest: $CERT" android-build/work/r49-preview/dist/signature.txt
grep -F 'Verified using v2 scheme (APK Signature Scheme v2): true' android-build/work/r49-preview/dist/signature.txt
grep -F 'Verified using v3 scheme (APK Signature Scheme v3): true' android-build/work/r49-preview/dist/signature.txt
"$BT/zipalign" -c -p 4 "$APK"
"$BT/aapt2" dump badging "$APK" >android-build/work/r49-preview/dist/badging.txt
grep -F "package: name='org.brick.bookhaven.preview.r34' versionCode='4900' versionName='0.49.0-preview'" android-build/work/r49-preview/dist/badging.txt
"$BT/aapt2" dump permissions "$APK" >android-build/work/r49-preview/dist/permissions.txt
"$BT/aapt2" dump permissions "$BASE" >android-build/work/r49-preview/base-permissions.txt
python - <<'PYC'
import pathlib,re
def perm(p):return set(re.findall(r"uses-permission(?:-sdk-\d+)?: name='([^']+)'",pathlib.Path(p).read_text()))
assert perm('android-build/work/r49-preview/dist/permissions.txt')==perm('android-build/work/r49-preview/base-permissions.txt')|{'android.permission.ACCESS_NETWORK_STATE'}
PYC
python - "$BASE" "$APK" <<'PY'
import zipfile,hashlib,sys,json,re,pathlib
base,apk=map(pathlib.Path,sys.argv[1:]); patches=json.load(open('android-build/work/r49-preview/patches.json')); removed=set(json.load(open('android-build/work/r49-preview/removed.json')))
sig=lambda n:bool(re.fullmatch(r'META-INF/(?:MANIFEST\.MF|[^/]+\.(?:SF|RSA|DSA|EC))',n,re.I))
with zipfile.ZipFile(base) as a,zipfile.ZipFile(apk) as b:
 assert b.testzip() is None
 names={n for n in b.namelist() if not sig(n)}
 original={n for n in a.namelist() if not sig(n)}
 assert names==(original-removed)|set(patches)
 for n in names:
  if n in patches:assert hashlib.sha256(b.read(n)).hexdigest()==patches[n]
  else:assert b.read(n)==a.read(n)
 report={'status':'PASS','sha256':hashlib.sha256(apk.read_bytes()).hexdigest(),'bytes':apk.stat().st_size,'approved_entries':patches,'removed_entries':sorted(removed),'unchanged_entries':len(names-set(patches)),'android_physical':'NOT_RUN'}
 print(json.dumps(report,indent=2));open('android-build/work/r49-preview/dist/verification.json','w').write(json.dumps(report,indent=2))
PY
