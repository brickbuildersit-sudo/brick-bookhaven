#!/bin/bash
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_OS:-}" = Linux
test "${GITHUB_REPOSITORY:-}" = brickbuildersit-sudo/brick-bookhaven
test "${GITHUB_REF:-}" = refs/heads/refactor/r50.5-engineering
: "${RUNNER_TEMP:?}" "${GITHUB_WORKSPACE:?}"
R="$RUNNER_TEMP/bh-transcript-v3-ci"
mkdir "$R" "$R/cache" "$R/sdk" "$R/evidence"
cd "$R/cache"
fetch() { curl --proto '=https' --proto-redir '=https' -fLsS --retry 2 --max-time 240 "$1" -o "${1##*/}"; }
fetch https://dl.google.com/android/repository/platform-35_r02.zip
fetch https://dl.google.com/android/repository/build-tools_r35.0.1_linux.zip
fetch https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.40.0/ecj-3.40.0.jar
printf '%s\n' '0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0  platform-35_r02.zip' '5993499f3229a021b89f87088c57242aeefaa62316bf3d69da7de40bfd5350f1  build-tools_r35.0.1_linux.zip' '05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b  ecj-3.40.0.jar' | sha256sum -c -
unzip -q platform-35_r02.zip -d "$R/sdk";unzip -q build-tools_r35.0.1_linux.zip -d "$R/sdk"
export ECJ_JAR="$R/cache/ecj-3.40.0.jar" ANDROID_JAR="$R/sdk/android-35/android.jar" BUILD_TOOLS="$R/sdk/android-15"
cd "$GITHUB_WORKSPACE"
L=labs/native-durable-media/transcript-v2
python3 "$L/witness/tests/sqlite_witness.py"
mkdir "$R/classes"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -d "$R/classes" "$L"/src/lab/bookhaven/transcript/*.java "$L"/witness/src/lab/bookhaven/transcript/*.java
java -ea -Xmx32m -cp "$R/classes" lab.bookhaven.transcript.WitnessVerifierTest
bash labs/native-durable-media/transcript-v3-runtime/build.sh . labs/native-durable-media/transcript-v3-runtime "$R/out"
