#!/bin/bash
set -euo pipefail
: "${GITHUB_ACTIONS:?}" "${RUNNER_TEMP:?}" "${GITHUB_WORKSPACE:?}"
test "$GITHUB_ACTIONS" = true
cd "$GITHUB_WORKSPACE"
R="$RUNNER_TEMP/g12-current";mkdir -p "$R"/{cache,sdk,vendor/fflate,evidence,public-deps}
# Exact reviewed cumulative base object and source-only overlay pins.
REV=3e0f2f34574bb377672ee27604c03eb37d95cd37
OVERLAY_SHA=868ee75e0569ccdabc4c39b40975e82885665efb5dfc2343907d11047c294fa6
git fetch --no-tags --depth=1 origin "$REV"
test "$(git rev-parse "$REV^{commit}")" = "$REV"
H=labs/android-g12-current-ci
python "$H/materialize-overlay.py" "$GITHUB_WORKSPACE" "$H/frozen-overlay" "$R/verified-overlay" "$R/overlay-manifest.json" "$REV" "$OVERLAY_SHA"
curl --proto '=https' --proto-redir '=https' -fLsS --max-time 240 https://dl.google.com/android/repository/platform-35_r02.zip -o "$R/cache/platform-35_r02.zip"
curl --proto '=https' --proto-redir '=https' -fLsS --max-time 240 https://dl.google.com/android/repository/build-tools_r35.0.1_linux.zip -o "$R/cache/build-tools_r35.0.1_linux.zip"
curl --proto '=https' --proto-redir '=https' -fLsS --max-time 240 https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.40.0/ecj-3.40.0.jar -o "$R/cache/ecj-3.40.0.jar"
curl --proto '=https' --proto-redir '=https' -fLsS --max-time 120 https://registry.npmjs.org/fflate/-/fflate-0.8.4.tgz -o "$R/cache/fflate-0.8.4.tgz"
(cd "$R/cache"; printf '%s\n' '0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0  platform-35_r02.zip' '5993499f3229a021b89f87088c57242aeefaa62316bf3d69da7de40bfd5350f1  build-tools_r35.0.1_linux.zip' '05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b  ecj-3.40.0.jar'|sha256sum -c -)
python - "$R" <<'PY'
import pathlib,hashlib,base64,tarfile,sys
r=pathlib.Path(sys.argv[1]);h=base64.b64encode(hashlib.sha512((r/'cache/fflate-0.8.4.tgz').read_bytes()).digest()).decode()
assert h=='31zLjOeUJqsPvFbeH42HtJbWsD1yuoqmx8qkBr34rC7FbWbN8R8wdFydoXLcT2zM+LjOdXZxUQ6e7lcub5vuoQ=='
with tarfile.open(r/'cache/fflate-0.8.4.tgz','r:gz') as t:
 for source,target in [('package/esm/browser.js','index.mjs'),('package/LICENSE','LICENSE')]:
  matches=[m for m in t.getmembers() if m.name==source]
  assert len(matches)==1 and matches[0].isfile()
  (r/'vendor/fflate'/target).write_bytes(t.extractfile(matches[0]).read())
PY
unzip -q "$R/cache/platform-35_r02.zip" -d "$R/sdk"
unzip -q "$R/cache/build-tools_r35.0.1_linux.zip" -d "$R/sdk"
for n in fetch-deps.py dependencies.lock.json; do git show "${REV}:android-build/lab/g17-webkit/$n" > "$R/public-deps/$n";done
python "$R/public-deps/fetch-deps.py" "$R/maven"
export SDK="$R/sdk/android-35/android.jar" BT="$R/sdk/android-15" ECJ="$R/cache/ecj-3.40.0.jar" DEPS="$R/maven" LOCK="$R/public-deps/dependencies.lock.json" VENDOR="$R/vendor"
python labs/android-g12-current-ci/test_flow_evidence.py
python labs/android-g12-current-ci/test_strict_touch.py
node labs/android-g12-current-ci/test-touch-witness.mjs
mkdir "$R/evidence-policy-classes"
java -jar "$ECJ" -8 -proc:none -d "$R/evidence-policy-classes" labs/android-g12-current-ci/{EvidencePolicy,EvidencePolicyTest,FixtureConstraints,FixtureConstraintsTest}.java
java -cp "$R/evidence-policy-classes" org.brick.bookhaven.r13.EvidencePolicyTest
java -cp "$R/evidence-policy-classes" org.brick.bookhaven.r13.FixtureConstraintsTest
arm=current
python "$H/stage-current.py" "$GITHUB_WORKSPACE" "$R/$arm" "$R/verified-overlay" "$R/overlay-manifest.json" "$REV"
python "$H/diagnose-current.py" "$R/$arm" "$arm"
STAGE="$R/$arm" bash "$H/build-current.sh"
 python - "$R" "$arm" "$BT" <<'PY'
import hashlib,json,pathlib,re,subprocess,sys,zipfile
r=pathlib.Path(sys.argv[1]);arm=sys.argv[2];bt=pathlib.Path(sys.argv[3]);apk=r/arm/'build/G12-Flow.apk';pkg='org.brick.bookhaven.g12currentlab'
perms=subprocess.check_output([str(bt/'aapt2'),'dump','permissions',str(apk)],text=True).strip().splitlines()
assert perms==['package: '+pkg]+["uses-permission: name='android.permission."+p+"'" for p in ('ACCESS_NETWORK_STATE','FOREGROUND_SERVICE','FOREGROUND_SERVICE_MEDIA_PLAYBACK')]
s=subprocess.check_output([str(bt/'apksigner'),'verify','--verbose','--print-certs',str(apk)],text=True)
assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in s and 'Verified using v3 scheme (APK Signature Scheme v3): true' in s
cert=re.search(r'Signer #1 certificate SHA-256 digest: ([a-f0-9]{64})',s).group(1)
with zipfile.ZipFile(apk) as z:
 names=z.namelist();assert len(names)==len(set(names)) and z.testzip() is None
 assert {n for n in names if n.startswith('assets/') and not n.startswith('assets/prototype/')}=={'assets/assets/music/herbs.ogg','assets/assets/music/snow-queen.ogg','assets/assets/r24/asset-manifest.json','assets/fixtures/g12.cbz','assets/motion-assets/flow-manifest.json','assets/update/fixture-b.apk','assets/update/release.json'}
 assert not any(n.startswith('assets/prototype/') and n.endswith(('.png','.jpg','.webp','.mp3','.mp4','.wav','.key','.pem','.jks','.p12')) for n in names)
 assert hashlib.sha256(z.read('assets/fixtures/g12.cbz')).hexdigest()=='1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1'
meta={'arm':arm,'package':pkg,'apk_sha256':hashlib.sha256(apk.read_bytes()).hexdigest(),'signer':cert,'permissions':perms,'source_pins':json.loads((r/arm/'SOURCE-PINS.json').read_text()),'diagnostic_pins':json.loads((r/arm/'DIAGNOSTIC-PINS.json').read_text())}
(r/'evidence'/('build-'+arm+'.json')).write_text(json.dumps(meta,indent=2))
assert hashlib.sha256((r/arm/'synthetic-local-g12.txt').read_bytes()).hexdigest()=='b5eafbf384a909de82451b5976e0bf942e9b9d2de2cb5f1c0a67fa172089f841'
PY

