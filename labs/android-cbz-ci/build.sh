#!/usr/bin/env bash
# Only tracked synthetic application source, fixtures and checksum-locked public
# dependencies. No private-art restoration, accounts, or official signer.
set -euo pipefail
: "${RUNNER_TEMP:?disposable runner required}"
: "${GITHUB_WORKSPACE:?checkout required}"
APP="$GITHUB_WORKSPACE/cbz-app-source"
BASE="$GITHUB_WORKSPACE/cbz-pre-fused-app-source"
test "$(git -C "$BASE" rev-parse HEAD)" = dbfed0833c7e9fe2880f991be9f4869f5c6fa47b
test "$(git -C "$APP" rev-parse HEAD)" = ee1231c97c93a7f904b96ace986de5ffe62b0538
cd "$APP"
R="$RUNNER_TEMP/bh-cbz-ci"
mkdir "$R" "$RUNNER_TEMP/bh-cbz-evidence"
bash tools/fetch-public-build-inputs.sh "$R/cache"
(cd "$R/cache" && printf '%s\n' \
 '0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0  platform-35_r02.zip' \
 '5993499f3229a021b89f87088c57242aeefaa62316bf3d69da7de40bfd5350f1  build-tools_r35.0.1_linux.zip' \
 '05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b  ecj-3.40.0.jar' | sha256sum -c -)
mkdir "$R/sdk"
unzip -q "$R/cache/platform-35_r02.zip" -d "$R/sdk"
unzip -q "$R/cache/build-tools_r35.0.1_linux.zip" -d "$R/sdk"
python tools/restore-public-vendor.py --cache "$R/cache" --out "$R/vendor"
python android-build/lab/g17-webkit/fetch-deps.py "$R/maven"
LAB=labs/native-durable-media/game-vertical
export BOOKHAVEN_NATIVE_CBZ="$R/new.cbz"
node labs/rar-only-wasm/make-cbz-high-count-fixture.mjs "$BOOKHAVEN_NATIVE_CBZ" > "$RUNNER_TEMP/bh-cbz-evidence/fixture.json"
python - "$RUNNER_TEMP/bh-cbz-evidence/fixture.json" <<'PYC'
import json,sys
assert json.load(open(sys.argv[1]))==dict(size=73805267,sha256="a9e71689f1fc509a7d72d566a0fc0959872f75ac9dad3b60bb0ab9bca366fe8e",pages=110,width=1600,height=2400,directoryDigest="58ab1c00cc70a39c7938f06f89c627f9e45171b92a3a442056c09d329cfeb9a7")
PYC
node "$LAB/stage-android.mjs" . "$R/vendor/pdfjs" "$R/stage"
node "$GITHUB_WORKSPACE/labs/android-cbz-ci/trace-saf-stage.mjs" "$R/stage"
python "$LAB/build-android-portable.py" --checkout . --stage "$R/stage" --sdk "$R/sdk" --jdk "$JAVA_HOME" --deps "$R/maven" --package org.brick.bookhaven.nativegamelab31 --ecj "$R/cache/ecj-3.40.0.jar"
cp "$R/stage/build-report.json" "$RUNNER_TEMP/bh-cbz-evidence/build-report.json"
python - "$R/stage/NativeGameLab.apk" <<'PY'
import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    names=z.namelist()
    assert len(set(names))==len(names) and z.testzip() is None
    assert {n for n in names if n.startswith('assets/fixtures/')}=={'assets/fixtures/legacy.pdf','assets/fixtures/legacy.txt','assets/fixtures/new.pdf','assets/fixtures/new.txt','assets/fixtures/new.cbz'}
    assert {n for n in names if n.startswith('assets/assets/')}=={'assets/assets/r24/asset-manifest.json'}
    assert {n for n in names if n.startswith('assets/motion-assets/')}=={'assets/motion-assets/flow-manifest.json'}
print('PASS exact synthetic assets roots; no private art or release package')
PY

# Same fixture, SDK, public dependencies and diagnostics; distinct checkout.
cd "$BASE"
node "$LAB/stage-android.mjs" . "$R/vendor/pdfjs" "$R/baseline-stage"
node "$GITHUB_WORKSPACE/labs/android-cbz-ci/trace-saf-stage.mjs" "$R/baseline-stage"
python "$LAB/build-android-portable.py" --checkout . --stage "$R/baseline-stage" --sdk "$R/sdk" --jdk "$JAVA_HOME" --deps "$R/maven" --package org.brick.bookhaven.nativegamelab31 --ecj "$R/cache/ecj-3.40.0.jar"
BT="$R/sdk/android-15"
"$BT/apksigner" sign --ks "$R/stage/disposable.p12" --ks-pass pass:synthetic-lab-only --out "$R/baseline-stage/Comparable.apk" "$R/baseline-stage/aligned.apk"
python - "$R" "$RUNNER_TEMP/bh-cbz-evidence" <<'PYPAIR'
import sys,pathlib,zipfile,hashlib,json,subprocess,re
r,out=map(pathlib.Path,sys.argv[1:]);a=r/'baseline-stage/Comparable.apk';b=r/'stage/NativeGameLab.apk';bt=r/'sdk/android-15'
signer=json.loads((r/'stage/build-report.json').read_text())['signerSha256']
def verify(p):
 sig=subprocess.check_output([str(bt/'apksigner'),'verify','--verbose','--print-certs',str(p)],text=True)
 assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in sig and 'Verified using v3 scheme (APK Signature Scheme v3): true' in sig and 'Number of signers: 1' in sig and signer in sig.lower()
 assert subprocess.check_output([str(bt/'aapt2'),'dump','permissions',str(p)],text=True).strip()=='package: org.brick.bookhaven.nativegamelab31'
 with zipfile.ZipFile(p) as z:
  assert z.testzip() is None and len(z.namelist())==len(set(z.namelist()))
  return {x:hashlib.sha256(z.read(x)).hexdigest() for x in z.namelist() if not x.startswith('META-INF/')}
x,y=verify(a),verify(b);assert set(x)==set(y)
diff=sorted(k for k in x if x[k]!=y[k]);assert diff==['assets/prototype/comic-library.mjs','assets/prototype/game-native-authority.mjs','assets/prototype/zip-range-reader.mjs'],diff
record={'baseline':{'sha256':hashlib.sha256(a.read_bytes()).hexdigest(),'bytes':a.stat().st_size,'source':'dbfed0833c7e9fe2880f991be9f4869f5c6fa47b'},'fused':{'sha256':hashlib.sha256(b.read_bytes()).hexdigest(),'bytes':b.stat().st_size,'source':'ee1231c97c93a7f904b96ace986de5ffe62b0538'},'signerSha256':signer,'exactChangedMembers':diff,'otherNonSignatureMembers':'IDENTICAL','memberCount':len(x),'scope':'isolated admission A/B, not main performance'}
(out/'pair-proof.json').write_text(json.dumps(record,indent=2))
PYPAIR
