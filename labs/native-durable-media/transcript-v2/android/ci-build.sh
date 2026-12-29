#!/bin/bash
# Ephemeral GitHub-hosted Linux only. Fetch three approved pinned public inputs.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_OS:-}" = Linux
: "${RUNNER_TEMP:?}" "${GITHUB_WORKSPACE:?}"
R="$RUNNER_TEMP/bh-transcript-v2-ci"
mkdir "$R" "$R/cache" "$R/sdk" "$R/out" "$RUNNER_TEMP/bh-transcript-v2-evidence"
cd "$R/cache"
fetch() { curl --proto '=https' --proto-redir '=https' -fLsS --retry 2 --max-time 240 "$1" -o "${1##*/}"; }
fetch https://dl.google.com/android/repository/platform-35_r02.zip
fetch https://dl.google.com/android/repository/build-tools_r35.0.1_linux.zip
fetch https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.40.0/ecj-3.40.0.jar
printf '%s\n' '0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0  platform-35_r02.zip' '5993499f3229a021b89f87088c57242aeefaa62316bf3d69da7de40bfd5350f1  build-tools_r35.0.1_linux.zip' '05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b  ecj-3.40.0.jar' | sha256sum -c -
unzip -q platform-35_r02.zip -d "$R/sdk"
unzip -q build-tools_r35.0.1_linux.zip -d "$R/sdk"
export ECJ_JAR="$R/cache/ecj-3.40.0.jar"
export ANDROID_JAR="$R/sdk/android-35/android.jar"
export BUILD_TOOLS="$R/sdk/android-15"
cd "$GITHUB_WORKSPACE"
L=labs/native-durable-media/transcript-v2
mkdir "$R/classes"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -d "$R/classes" "$L"/src/lab/bookhaven/transcript/*.java "$L"/tests/TranscriptV2Test.java
java -ea -Xmx32m -cp "$R/classes" lab.bookhaven.transcript.TranscriptV2Test
python3 "$L"/tests/sqlite_contract.py
sh "$L/android/build-lab.sh" "$R/out"
