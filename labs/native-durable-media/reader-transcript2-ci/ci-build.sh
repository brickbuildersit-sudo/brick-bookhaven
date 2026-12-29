#!/bin/bash
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_OS:-}" = Linux
test "${GITHUB_REPOSITORY:-}" = brickbuildersit-sudo/brick-bookhaven
test "${GITHUB_REF:-}" = refs/heads/refactor/r50.5-engineering
: "${RUNNER_TEMP:?}" "${GITHUB_WORKSPACE:?}" "${JAVA_HOME:?}"
ROOT="$RUNNER_TEMP/g15-reader-transcript2"; LAB="$GITHUB_WORKSPACE/labs/native-durable-media/reader-transcript2-ci"
mkdir "$ROOT" "$ROOT/evidence" "$ROOT/sdk"
cd "$GITHUB_WORKSPACE"
export PYTHONDONTWRITEBYTECODE=1
echo "411e37c901f961fa230cabf2c719e2b2902c145f8ff083bb0d915401d40d5541  labs/android-ci-common/diagnostics.py" | sha256sum -c -
python3 labs/android-ci-common/test_diagnostics.py

git fetch --no-tags --depth=1 https://github.com/brickbuildersit-sudo/brick-bookhaven.git 324ba803a19015c5e2b627b9d7881860e3672c29
bash tools/fetch-public-build-inputs.sh "$ROOT/cache"
(cd "$ROOT/cache" && printf '%s\n' \
 '0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0  platform-35_r02.zip' \
 '5993499f3229a021b89f87088c57242aeefaa62316bf3d69da7de40bfd5350f1  build-tools_r35.0.1_linux.zip' \
 '05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b  ecj-3.40.0.jar' | sha256sum -c -)
unzip -q "$ROOT/cache/platform-35_r02.zip" -d "$ROOT/sdk"
unzip -q "$ROOT/cache/build-tools_r35.0.1_linux.zip" -d "$ROOT/sdk"
python3 tools/restore-public-vendor.py --cache "$ROOT/cache" --out "$ROOT/vendor"
python3 android-build/lab/g17-webkit/fetch-deps.py "$ROOT/maven"
python3 "$LAB/stage.py" --checkout "$GITHUB_WORKSPACE" --work "$ROOT/work" --vendor "$ROOT/vendor"
export BH_TRANSCRIPT_STAGE="$ROOT/work/stage"
node --test "$LAB"/test-*.mjs
python3 "$LAB/test-same-store.py"
# Compile real grant + header contracts under host JVM, no Android stubs.
mkdir "$ROOT/grant-host"
java -jar "$ROOT/cache/ecj-3.40.0.jar" -17 -proc:none -nowarn -d "$ROOT/grant-host" \
 "$BH_TRANSCRIPT_STAGE/src/lab/bookhaven/logical/SourceProof.java" \
 "$BH_TRANSCRIPT_STAGE/src/lab/bookhaven/logical/VerifiedRangeReader.java" \
 "$BH_TRANSCRIPT_STAGE/src/lab/bookhaven/logical/SourceRangeSession.java" \
 "$BH_TRANSCRIPT_STAGE/src/lab/bookhaven/logical/TranscriptRangeHeader.java" \
 "$LAB/TranscriptAuditGrantTest.java"
java -cp "$ROOT/grant-host" lab.bookhaven.logical.TranscriptAuditGrantTest

python3 "$ROOT/work/source/labs/native-durable-media/game-vertical/build-android-portable.py" --checkout "$ROOT/work/source" --stage "$BH_TRANSCRIPT_STAGE" --sdk "$ROOT/sdk" --jdk "$JAVA_HOME" --deps "$ROOT/maven" --package org.brick.bookhaven.nativegamelab65 --ecj "$ROOT/cache/ecj-3.40.0.jar"
python3 "$LAB/prepare-runner.py" "$ROOT/work/source/labs/native-durable-media/game-vertical/run-native-game-avd.py" "$ROOT/run.py"
python3 "$LAB/test-common-runner.py" "$ROOT/run.py"
cp "$ROOT/work/source/labs/native-durable-media/game-vertical/large-comic-profiles.json" "$ROOT/"
cp "$ROOT/work/stage-report.json" "$BH_TRANSCRIPT_STAGE/build-report.json" "$ROOT/evidence/"
