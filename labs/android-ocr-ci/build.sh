#!/usr/bin/env bash
set -euo pipefail
: "${RUNNER_TEMP:?disposable runner}" "${GITHUB_WORKSPACE:?}"
APP="$GITHUB_WORKSPACE/ocr-app-source"
LAB="$GITHUB_WORKSPACE/labs/android-ocr-ci"
R="$RUNNER_TEMP/bh-ocr-ci"
E="$RUNNER_TEMP/bh-ocr-evidence"
mkdir "$R" "$E"
test "$(git -C "$APP" rev-parse HEAD)" = ee1231c97c93a7f904b96ace986de5ffe62b0538
cd "$APP"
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
node labs/native-durable-media/game-vertical/stage-android.mjs . "$R/vendor/pdfjs" "$R/stage"
python "$LAB/stage.py" "$APP" "$LAB" "$R/stage" "$R/vendor"
python labs/native-durable-media/game-vertical/build-android-portable.py --checkout . --stage "$R/stage" --sdk "$R/sdk" --jdk "$JAVA_HOME" --deps "$R/maven" --package org.brick.bookhaven.nativegamelab60 --ecj "$R/cache/ecj-3.40.0.jar"
cp "$R/stage/build-report.json" "$E/build-report.json"
python - "$R/stage/NativeGameLab.apk" "$APP" "$E" <<'PY'
import sys,zipfile,pathlib,json,hashlib
apk,app,out=map(pathlib.Path,sys.argv[1:]);lock=json.loads((app/'docs/PUBLIC-VENDOR-LOCK.json').read_text())
with zipfile.ZipFile(apk) as z:
 names=z.namelist();assert len(set(names))==len(names) and z.testzip() is None
 assert {n for n in names if n.startswith('assets/fixtures/')}=={'assets/fixtures/legacy.pdf','assets/fixtures/legacy.txt','assets/fixtures/new.pdf','assets/fixtures/new.txt','assets/fixtures/ocr-corpus.pdf','assets/fixtures/ocr-reference.json'}
 assert {n for n in names if n.startswith('assets/assets/')}=={'assets/assets/r24/asset-manifest.json'}
 assert {n for n in names if n.startswith('assets/motion-assets/')}=={'assets/motion-assets/flow-manifest.json'}
 entries=[e for e in lock['files'] if e['path'].startswith('ocr/')];assert len(entries)==13
 for e in entries:
    b=z.read('assets/prototype/vendor/'+e['path']);assert len(b)==e['size'] and hashlib.sha256(b).hexdigest()==e['sha256']
 for name in ('pdf-ocr.mjs','pdf-audio.mjs','local-books.mjs'):
    assert z.read('assets/prototype/'+name)==(app/'prototype'/name).read_bytes()
 assert hashlib.sha256(z.read('assets/fixtures/ocr-corpus.pdf')).hexdigest()=='fd6be46baa4fb552d27f1578aaaae5cffb571496a4da73c97b6e031a1a188296'
 assert hashlib.sha256(z.read('assets/fixtures/ocr-reference.json')).hexdigest()=='1c49e4c0604986ed2b58119c4991bbaf5b97d9d64496b4a4bbce492dd17085cd'
(out/'archive-report.json').write_text(json.dumps({'source':'ee1231c97c93a7f904b96ace986de5ffe62b0538','fixture':'fd6be46baa4fb552d27f1578aaaae5cffb571496a4da73c97b6e031a1a188296','archive':'PASS','exactVendorFiles':13,'entries':len(names),'scope':'standalone engine/IndexedDB; no native transcript authority'},indent=2))
PY
