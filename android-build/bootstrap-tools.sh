#!/bin/bash
# Use official Android SDK downloads and Eclipse's Java compiler; no system packages.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p toolchain
cd toolchain
fetch() { local url="$1" file="$2"; [ -s "$file" ] || curl -fL --retry 2 --max-time 240 "$url" -o "$file"; }
fetch https://dl.google.com/android/repository/platform-35_r02.zip platform-35_r02.zip
fetch https://dl.google.com/android/repository/build-tools_r35.0.1_linux.zip build-tools_r35.0.1_linux.zip
fetch https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.40.0/ecj-3.40.0.jar ecj-3.40.0.jar
# Android checksums from Google's official SDK repository metadata.
printf '%s\n' '0bb560a90a7a2cbd0dd8348224d518b638fe7949  platform-35_r02.zip' 'e009a9b188cfeb1d2b4c318ab5cb4f1ddc368861  build-tools_r35.0.1_linux.zip' | sha1sum -c -
printf '%s\n' '05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b  ecj-3.40.0.jar' | sha256sum -c -
[ -d android-35 ] || unzip -q -o platform-35_r02.zip
[ -d android-15 ] || unzip -q -o build-tools_r35.0.1_linux.zip
for f in android-35/android.jar android-15/aapt2 android-15/zipalign android-15/apksigner android-15/d8 ecj-3.40.0.jar; do test -f "$f"; done
