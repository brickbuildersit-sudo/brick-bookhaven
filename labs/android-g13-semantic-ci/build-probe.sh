#!/usr/bin/env bash
# Disposable synthetic CI build only; no signing credentials outside this run.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_OS:-}" = Linux
: "${RUNNER_TEMP:?}" "${GITHUB_WORKSPACE:?}" "${JAVA_HOME:?}"
cd "$GITHUB_WORKSPACE"
D="$RUNNER_TEMP/bh-g13-semantic-probe"
B="$RUNNER_TEMP/bh-ui-ci"
mkdir "$D" "$D/classes" "$D/dex"
S=labs/android-g13-semantic-ci/probe
SDK="$B/sdk/android-35/android.jar"
TOOLS="$B/sdk/android-15"
ECJ="$B/cache/ecj-3.40.0.jar"
printf '%s\n' "05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b  $ECJ" "4566663c3876e022b4fa4ced8c8697c4ab1688267f090114fd92d027b32e619b  $SDK" | sha256sum -c -
java -jar "$ECJ" -8 -proc:none -encoding UTF-8 -classpath "$SDK" -d "$D/classes" "$S/src/org/brick/bookhaven/g13semanticprobe/SemanticProbe.java"
"$JAVA_HOME/bin/jar" cf "$D/code.jar" -C "$D/classes" .
"$TOOLS/d8" --min-api 26 --lib "$SDK" --output "$D/dex" "$D/code.jar"
"$TOOLS/aapt2" link -I "$SDK" --manifest "$S/AndroidManifest.xml" --min-sdk-version 26 --target-sdk-version 35 --version-code 1 --version-name 0.1 -o "$D/undexed.apk"
python - "$D" <<'PY'
import pathlib,sys,zipfile
d=pathlib.Path(sys.argv[1])
with zipfile.ZipFile(d/'undexed.apk') as src,zipfile.ZipFile(d/'unsigned.apk','w') as out:
 for info in src.infolist():out.writestr(info,src.read(info.filename))
 out.write(d/'dex/classes.dex','classes.dex',compress_type=zipfile.ZIP_DEFLATED)
PY
"$TOOLS/zipalign" -f -p 4 "$D/unsigned.apk" "$D/aligned.apk"
"$JAVA_HOME/bin/keytool" -genkeypair -storetype PKCS12 -keystore "$D/disposable.p12" -alias semantic -keyalg RSA -keysize 2048 -validity 10 -storepass synthetic-lab-only -keypass synthetic-lab-only -dname 'CN=Disposable G13 semantic probe'
"$TOOLS/apksigner" sign --ks "$D/disposable.p12" --ks-pass pass:synthetic-lab-only --out "$D/probe.apk" "$D/aligned.apk"
"$TOOLS/zipalign" -c -p 4 "$D/probe.apk"
python - "$D" "$TOOLS" "$(git rev-parse HEAD)" <<'PY'
import hashlib,json,pathlib,re,subprocess,sys,zipfile
d,tools,revision=pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]),sys.argv[3]
apk=d/'probe.apk';pkg='org.brick.bookhaven.g13semanticprobe'
permissions=subprocess.check_output([tools/'aapt2','dump','permissions',apk],text=True).strip().splitlines()
assert permissions==['package: '+pkg],permissions
sig=subprocess.check_output([tools/'apksigner','verify','--verbose','--print-certs',apk],text=True)
assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in sig and 'Verified using v3 scheme (APK Signature Scheme v3): true' in sig and 'Number of signers: 1' in sig
signer=re.search(r'certificate SHA-256 digest: ([a-f0-9]{64})',sig).group(1)
with zipfile.ZipFile(apk) as z:
 names=z.namelist();assert len(names)==len(set(names)) and z.testzip() is None and 'classes.dex' in names
 assert all(not n.startswith(('assets/','lib/','res/')) for n in names),names
report={'package':pkg,'revision':revision,'sha256':hashlib.sha256(apk.read_bytes()).hexdigest(),'signerSha256':signer,'permissions':[],'compile':'PASS','runtime':'NOT_RUN'}
(d/'build-report.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report))
PY
