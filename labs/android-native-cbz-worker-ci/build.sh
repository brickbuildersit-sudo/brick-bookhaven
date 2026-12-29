#!/usr/bin/env bash
# Only tracked synthetic application source, fixtures and checksum-locked public
# dependencies. No private-art restoration, accounts, or official signer.
set -euo pipefail
: "${RUNNER_TEMP:?disposable runner required}"
: "${GITHUB_WORKSPACE:?checkout required}"
APP="$GITHUB_WORKSPACE/cbz-worker-app-source"
test "$(git -C "$APP" rev-parse HEAD)" = c09f477caf79128a6bc7a016253e34cd41496574
test "$BOOKHAVEN_NATIVE_CBZ_ADMISSION" = 1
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
# Only the exact reviewed narrow worker overlay, never an existing user
# project or private assets. Source file hashes are recorded before packaging.
for rel in   labs/native-durable-media/logical/src/lab/bookhaven/logical/CbzPngAdmission.java   labs/native-durable-media/logical/src/lab/bookhaven/logical/NativeCbzAdmissionTask.java   labs/native-durable-media/logical/src/lab/bookhaven/logical/SelectedCbzLease.java   labs/native-durable-media/logical/tests/CbzPngAdmissionTest.java   labs/native-durable-media/logical/tests/NativeCbzAdmissionTaskTest.java   labs/native-durable-media/game-vertical/GameNativeCbzDecoder.java   labs/native-durable-media/game-vertical/stage-native-cbz-admission.mjs; do
  test ! -e "$APP/$rel"
  cp "$GITHUB_WORKSPACE/$rel" "$APP/$rel"
done
python - "$RUNNER_TEMP/bh-cbz-evidence/worker-source-hashes.json" <<'PYS'
import hashlib,json,pathlib,sys
paths=list(pathlib.Path('labs/native-durable-media/logical/src/lab/bookhaven/logical').glob('*Cbz*.java'))+list(pathlib.Path('labs/native-durable-media/logical/tests').glob('*Cbz*Test.java'))+[pathlib.Path('labs/native-durable-media/game-vertical/GameNativeCbzDecoder.java'),pathlib.Path('labs/native-durable-media/game-vertical/stage-native-cbz-admission.mjs')]
pathlib.Path(sys.argv[1]).write_text(json.dumps({str(x):hashlib.sha256(x.read_bytes()).hexdigest() for x in sorted(paths)},indent=2))
PYS
java -jar "$R/cache/ecj-3.40.0.jar" -17 -proc:none -d "$R/jvm" labs/native-durable-media/logical/src/lab/bookhaven/logical/{CbzPngAdmission,NativeCbzAdmissionTask}.java labs/native-durable-media/logical/tests/{CbzPngAdmissionTest,NativeCbzAdmissionTaskTest}.java
java -Xmx512m -Djava.awt.headless=true -cp "$R/jvm" lab.bookhaven.logical.CbzPngAdmissionTest "$R/new.cbz"
java -Xmx512m -Djava.awt.headless=true -cp "$R/jvm" lab.bookhaven.logical.NativeCbzAdmissionTaskTest "$R/new.cbz"
node "$LAB/stage-android.mjs" . "$R/vendor/pdfjs" "$R/stage"
node "$LAB/stage-native-cbz-admission.mjs" . "$R/stage"
test -f "$R/stage/synthetic-native-cbz-admission-enabled"
PROTO="$GITHUB_WORKSPACE/labs/native-durable-media/native-reader-prototype"
BOOKHAVEN_NATIVE_READER_SESSION=1 node "$PROTO/stage-native-reader-session.mjs" "$PROTO" "$R/stage"
test -f "$R/stage/synthetic-native-reader-session-enabled"
if BOOKHAVEN_NATIVE_READER_SESSION=1 node "$PROTO/stage-native-reader-session.mjs" "$PROTO" "$R/stage" >/dev/null 2>&1; then exit 1; fi
node --test "$PROTO/reader-session-model.test.mjs"
# Re-run retained strict archive and actual JVM pixels after reader overlay,
# not only the earlier pre-overlay worker proof.
GEN="$R/stage/src/lab/bookhaven/logical"
java -jar "$R/cache/ecj-3.40.0.jar" -17 -proc:none -d "$R/reader-jvm" "$GEN"/{CbzPngAdmission,NativeCbzAdmissionTask,SourceProof,VerifiedRangeReader,SourceRangeSession,CommittedCbzReaderLease,NativeReaderSession}.java labs/native-durable-media/logical/tests/{CbzPngAdmissionTest,NativeCbzAdmissionTaskTest}.java "$PROTO/NativeReaderSessionTest.java"
java -Xmx512m -Djava.awt.headless=true -cp "$R/reader-jvm" lab.bookhaven.logical.CbzPngAdmissionTest "$R/new.cbz"
java -Xmx512m -Djava.awt.headless=true -cp "$R/reader-jvm" lab.bookhaven.logical.NativeCbzAdmissionTaskTest "$R/new.cbz"
java -Xmx256m -Djava.awt.headless=true -cp "$R/reader-jvm" lab.bookhaven.logical.NativeReaderSessionTest "$R/new.cbz"

python - "$PROTO" "$RUNNER_TEMP/bh-cbz-evidence/reader-source-hashes.json" <<'PYR'
import pathlib,hashlib,json,sys
r=pathlib.Path(sys.argv[1]);files=sorted(x for x in r.rglob('*') if x.is_file())
pathlib.Path(sys.argv[2]).write_text(json.dumps({str(x.relative_to(r)):hashlib.sha256(x.read_bytes()).hexdigest() for x in files},indent=2))
PYR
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

