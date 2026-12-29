#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${RUNNER_TEMP:?}" "${GITHUB_WORKSPACE:?}"
cd "$GITHUB_WORKSPACE"
W="$RUNNER_TEMP/bh-g17-base"
mkdir "$W" "$RUNNER_TEMP/bh-g17-base-evidence"
bash tools/fetch-public-build-inputs.sh "$W/cache"
(cd "$W/cache" && printf '%s\n' \
 '0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0  platform-35_r02.zip' \
 '5993499f3229a021b89f87088c57242aeefaa62316bf3d69da7de40bfd5350f1  build-tools_r35.0.1_linux.zip' \
 '05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b  ecj-3.40.0.jar' | sha256sum -c -)
mkdir "$W/sdk"
unzip -q "$W/cache/platform-35_r02.zip" -d "$W/sdk"
unzip -q "$W/cache/build-tools_r35.0.1_linux.zip" -d "$W/sdk"
python tools/restore-public-vendor.py --cache "$W/cache" --out "$W/vendor"
python android-build/lab/g17-webkit/fetch-deps.py "$W/maven"
python labs/g17-base-ci/prepare-source.py "$GITHUB_WORKSPACE" "$W/source"
mkdir "$W/fixtures"
python android-build/lab/g17-real-adapter/fixture-cbz.py "$W/fixtures/new.cbz"
node --input-type=module -e 'import {reflowFixture} from "./labs/native-durable-media/game-vertical/reflow-epub-fixture.mjs";import {writeFileSync} from "node:fs";const f=await reflowFixture(process.argv[1]);writeFileSync(process.argv[2],f.bytes)' "$W/vendor/fflate/index.mjs" "$W/fixtures/new.epub"
python labs/rar-only-wasm/game-fixtures.py "$W/fixtures/rar"
bash labs/g17-base-ci/certificates.sh "$W/cert"
unset BOOKHAVEN_SELECTED_VENDOR_STAGE
export BOOKHAVEN_BASE_PUBLIC_LOOPBACK=1 BOOKHAVEN_NATIVE_LOOPBACK_TLS=1
export BOOKHAVEN_NATIVE_FOREGROUND_SPEECH=1 BOOKHAVEN_NATIVE_LEGACY_DERIVED=1
export BOOKHAVEN_NATIVE_SAF=1 BOOKHAVEN_NATIVE_DRIVE=1 BOOKHAVEN_NATIVE_COMBINED=1
export BOOKHAVEN_NATIVE_UPDATE_STATUS=1
export BOOKHAVEN_LOOPBACK_CA_DER="$W/cert/trusted.der"
export BOOKHAVEN_LEGACY_CBZ="$W/fixtures/new.cbz" BOOKHAVEN_LEGACY_EPUB_FILE="$W/fixtures/new.epub" BOOKHAVEN_LEGACY_CBR="$W/fixtures/rar"
L="$W/source/labs/native-durable-media/game-vertical"
node "$L/stage-android.mjs" "$W/source" "$W/vendor/pdfjs" "$W/stageA"
python labs/g17-base-ci/stage-proof.py --repo "$GITHUB_WORKSPACE" --stage "$W/stageA"
python labs/g17-base-ci/verify-base-assets.py "$W/stageA" --base "$W/vendor" --lock docs/PUBLIC-VENDOR-LOCK.json
cp -a "$W/stageA" "$W/stageB"
python - "$W/stageA" "$W/stageB" <<'PY'
import pathlib,sys
a,b=map(pathlib.Path,sys.argv[1:])
p=b/'src/org/brick/bookhaven/r13/NativeGameLabActivity.java'
source=p.read_text()
anchor='WebView.setWebContentsDebuggingEnabled(false);'
assert source.count(anchor)==1
p.write_text(source.replace(anchor,'WebView.setWebContentsDebuggingEnabled(true);'),encoding='utf-8',newline='\n')
def inventory(r):return {f.relative_to(r).as_posix():f.read_bytes() for f in r.rglob('*') if f.is_file()}
x,y=inventory(a),inventory(b)
assert set(x)==set(y) and [k for k in x if x[k]!=y[k]]==['src/org/brick/bookhaven/r13/NativeGameLabActivity.java']
PY
for d in stageA stageB; do
  python "$L/build-android-portable.py" --checkout "$W/source" --stage "$W/$d" --sdk "$W/sdk" --jdk "$JAVA_HOME" --deps "$W/maven" --ecj "$W/cache/ecj-3.40.0.jar" --package org.brick.bookhaven.nativegamelab58
done
"$W/sdk/android-15/apksigner" sign --ks "$W/stageA/disposable.p12" --ks-pass pass:synthetic-lab-only --out "$W/control.apk" "$W/stageB/aligned.apk"
# Only sanitized metadata reports, no key signers' material, no APK/cert/fixture or raw logs.
cp "$W/stageA/build-report.json" "$RUNNER_TEMP/bh-g17-base-evidence/build-report.json"
python labs/g17-base-ci/verify-base-assets.py "$W/stageA" --apk "$W/stageA/NativeGameLab.apk"
python labs/g17-base-ci/verify-base-assets.py "$W/stageA" --apk "$W/control.apk"
