#!/bin/bash
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_OS:-}" = Linux
test "${GITHUB_REPOSITORY:-}" = brickbuildersit-sudo/brick-bookhaven
test "${GITHUB_REF:-}" = refs/heads/refactor/r50.5-engineering
: "${RUNNER_TEMP:?}" "${GITHUB_WORKSPACE:?}"
ROOT="$RUNNER_TEMP/bh-ocr-native-ci"
mkdir "$ROOT" "$ROOT/evidence" "$ROOT/sdk"
cd "$GITHUB_WORKSPACE"
bash tools/fetch-public-build-inputs.sh "$ROOT/cache"
(cd "$ROOT/cache" && printf '%s\n' \
 '0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0  platform-35_r02.zip' \
 '5993499f3229a021b89f87088c57242aeefaa62316bf3d69da7de40bfd5350f1  build-tools_r35.0.1_linux.zip' \
 '05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b  ecj-3.40.0.jar' | sha256sum -c -)
unzip -q "$ROOT/cache/platform-35_r02.zip" -d "$ROOT/sdk"
unzip -q "$ROOT/cache/build-tools_r35.0.1_linux.zip" -d "$ROOT/sdk"
python3 tools/restore-public-vendor.py --cache "$ROOT/cache" --out "$ROOT/vendor"
python3 android-build/lab/g17-webkit/fetch-deps.py "$ROOT/maven"
LAB=labs/native-durable-media/transcript-v2/combined-ocr
python3 "$LAB/stage.py" . "$LAB" "$ROOT/vendor" "$ROOT/staged"
python3 "$LAB/build.py" . "$ROOT/staged" "$ROOT" "$ROOT/out"
cp "$ROOT/out/build-report.json" "$ROOT/evidence/build-report.json"
