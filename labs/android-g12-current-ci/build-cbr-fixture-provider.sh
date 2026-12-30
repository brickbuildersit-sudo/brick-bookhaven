#!/bin/bash
set -euo pipefail
# Hosted test provider only; never part of the product pair or an uploaded APK.
test "$GITHUB_ACTIONS" = true
test "$GITHUB_EVENT_NAME" = push
test "$GITHUB_REF" = refs/heads/refactor/nexo-h1
test "$BH_MIGRATION_PROFILE" = original-cbr-rar4
test "$(git -C "$GITHUB_WORKSPACE" rev-parse HEAD)" = "$GITHUB_SHA"
R="${1:?}"; fixture="${2:?}"
test "$R" = "$RUNNER_TEMP/g12-migration"
test "$fixture" = "$GITHUB_WORKSPACE/h2-migration-stage/base/external-fixtures/small4.cbr"
test -f "$fixture" && test ! -L "$fixture" && test "$(stat -c%s "$fixture")" = 850
pin=ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26
test "$(sha256sum "$fixture" | cut -d' ' -f1)" = "$pin"
H="$GITHUB_WORKSPACE/labs/android-g12-current-ci/provider"
S="$R/sdk/android-35/android.jar"; BT="$R/sdk/android-15"
O="$R/cbr-saf-provider"
test ! -e "$O"; mkdir "$O" "$O/classes" "$O/dex" "$O/assets"
cp "$fixture" "$O/assets/fixture.cbr"
"$JAVA_HOME/bin/javac" -source 8 -target 8 -proc:none -encoding UTF-8 -classpath "$S" -d "$O/classes" "$H/FixtureProvider.java"
"$JAVA_HOME/bin/jar" --create --file "$O/classes.jar" --no-manifest -C "$O/classes" .
"$JAVA_HOME/bin/java" -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --lib "$S" --output "$O/dex" "$O/classes.jar"
test -f "$O/dex/classes.dex"
"$BT/aapt2" link --manifest "$H/AndroidManifest.xml" -I "$S" --min-sdk-version 26 --target-sdk-version 35 --version-code 1 --version-name 1 -A "$O/assets" -o "$O/unsigned.apk"
"$JAVA_HOME/bin/jar" --update --file "$O/unsigned.apk" --no-manifest -C "$O/dex" classes.dex
"$BT/zipalign" -f -p 4 "$O/unsigned.apk" "$O/aligned.apk"
pass=$(openssl rand -hex 24)
"$JAVA_HOME/bin/keytool" -genkeypair -keystore "$O/test.p12" -storetype PKCS12 -storepass "$pass" -keypass "$pass" -alias qa-only -keyalg RSA -keysize 2048 -validity 30 -dname "CN=Bookhaven disposable provider"
"$BT/apksigner" sign --v4-signing-enabled false --ks "$O/test.p12" --ks-key-alias qa-only --ks-pass "pass:$pass" --out "$O/provider.apk" "$O/aligned.apk"
unset pass
"$BT/zipalign" -c -p 4 "$O/provider.apk"
python - "$O/provider.apk" "$BT" "$pin" "$GITHUB_SHA" "$R/evidence/cbr-saf-provider-build.json" <<'PY'
import hashlib,json,pathlib,re,subprocess,sys,zipfile
apk,bt,pin,revision,report=sys.argv[1:]
apk=pathlib.Path(apk);bt=pathlib.Path(bt)
def run(*args):return subprocess.check_output([str(x) for x in args],text=True)
with zipfile.ZipFile(apk) as z:
 names=z.namelist()
 assert len(set(names))==len(names) and sorted(n for n in names if n.startswith('assets/'))==['assets/fixture.cbr']
 assert 'classes.dex' in names and not any(n.startswith('lib/') for n in names)
 raw=z.read('assets/fixture.cbr');assert len(raw)==850 and hashlib.sha256(raw).hexdigest()==pin
assert run(bt/'aapt2','dump','permissions',apk).splitlines()==['package: org.brick.qacbrfixture']
assert "package: name='org.brick.qacbrfixture' versionCode='1'" in run(bt/'aapt2','dump','badging',apk)
sig=run(bt/'apksigner','verify','--verbose','--print-certs',apk)
assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in sig and 'Verified using v3 scheme (APK Signature Scheme v3): true' in sig
m=re.findall(r'Signer #1 certificate SHA-256 digest: ([a-f0-9]{64})',sig);assert len(m)==1
record=dict(status='PASS_LOCAL_BUILD',scope='separate hosted read-only test provider, no product assets or APK publication',revision=revision,package='org.brick.qacbrfixture',versionCode=1,signer=m[0],apk_sha256=hashlib.sha256(apk.read_bytes()).hexdigest(),bytes=apk.stat().st_size,fixture_sha256=pin,fixture_bytes=850)
with open(report,'x') as f:json.dump(record,f,sort_keys=True);f.write('\n')
print('Verified disposable SAF fixture provider package and pinned asset')
PY
