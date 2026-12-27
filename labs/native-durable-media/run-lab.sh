#!/bin/sh
# Desktop synthetic verification only. Supply existing verified tools explicitly.
set -eu
: "${ECJ_JAR:?Set path to verified ECJ 3.40.0 JAR}"
: "${ANDROID_JAR:?Set path to Android SDK android.jar}"
cd "$(dirname "$0")"
build="$(mktemp -d)"
trap 'rm -rf "$build"' EXIT HUP INT TERM
mkdir -p "$build/android" "$build/java" "$build/fixtures"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -classpath "$ANDROID_JAR" -d "$build/android" src/lab/bookhaven/*.java android/src/lab/bookhaven/*.java
java -jar "$ECJ_JAR" -17 -proc:none -d "$build/java" src/lab/bookhaven/MediaLab.java src/lab/bookhaven/Schema.java tests/MediaLabTest.java
java -Xmx32m -ea -cp "$build/java" lab.bookhaven.MediaLabTest "$build/fixtures"
