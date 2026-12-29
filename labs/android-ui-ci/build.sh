#!/usr/bin/env bash
# Only tracked synthetic application source, fixtures and checksum-locked public
# dependencies. No private-art restoration, accounts, or official signer.
set -euo pipefail
: "${RUNNER_TEMP:?disposable runner required}"
: "${GITHUB_WORKSPACE:?checkout required}"
cd "$GITHUB_WORKSPACE"
R="$RUNNER_TEMP/bh-ui-ci"
mkdir "$R" "$RUNNER_TEMP/bh-ui-evidence"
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
node "$LAB/stage-android.mjs" . "$R/vendor/pdfjs" "$R/stage"
node labs/android-ui-ci/stage-lab57.mjs "$R/stage" .
python "$LAB/build-android-portable.py" --checkout . --stage "$R/stage" --sdk "$R/sdk" --jdk "$JAVA_HOME" --deps "$R/maven" --package org.brick.bookhaven.nativegamelab57 --ecj "$R/cache/ecj-3.40.0.jar"
cp "$R/stage/build-report.json" "$RUNNER_TEMP/bh-ui-evidence/build-report.json"
python - "$R/stage/NativeGameLab.apk" <<'PY'
import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    names=z.namelist()
    assert len(set(names))==len(names) and z.testzip() is None
    assert {n for n in names if n.startswith('assets/fixtures/')}=={'assets/fixtures/legacy.pdf','assets/fixtures/legacy.txt','assets/fixtures/new.pdf','assets/fixtures/new.txt'}
    assert {n for n in names if n.startswith('assets/assets/')}=={'assets/assets/r24/asset-manifest.json'}
    assert {n for n in names if n.startswith('assets/motion-assets/')}=={'assets/motion-assets/flow-manifest.json'}
print('PASS exact synthetic assets roots; no private art or release package')
PY
curl --proto '=https' --proto-redir '=https' -fLsS --retry 2 --max-time 240 https://github.com/mobile-dev-inc/Maestro/releases/download/cli-2.14.0/maestro.zip -o "$R/maestro.zip"
printf '%s\n' "8ec4d45b57d8fe1cabac5063fba93fe8badd1b0768a01918be2c192b28b96500  $R/maestro.zip" | sha256sum -c -
unzip -q "$R/maestro.zip" -d "$R/maestro-release"
tool=$(find "$R/maestro-release" -type f -path '*/bin/maestro')
test "$(printf '%s\n' "$tool" | wc -l)" -eq 1
test -f "$tool"; chmod u+x "$tool"
printf '%s\n' "$tool" > "$R/maestro-executable"
"$tool" --version
"$tool" --version 2>&1 | grep -F '2.14.0'
