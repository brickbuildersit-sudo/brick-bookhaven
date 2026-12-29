#!/usr/bin/env bash
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true && test "${RUNNER_ENVIRONMENT:-}" = github-hosted
: "${RUNNER_TEMP:?}" "${GITHUB_WORKSPACE:?}"
HERE="$(cd "$(dirname "$0")"&&pwd)";R="$RUNNER_TEMP/bh-g17-window-frame"
if [ "$1" = build ]; then
 test ! -e "$R";mkdir -p "$R"/{cache,sdk,maven}
 download(){ curl --fail --silent --show-error --location --max-time 180 "$1" -o "$R/cache/$2"; echo "$3  $R/cache/$2"|sha256sum -c -; }
 download https://dl.google.com/android/repository/platform-35_r02.zip platform.zip 0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0
 download https://dl.google.com/android/repository/build-tools_r35.0.1_linux.zip tools.zip 5993499f3229a021b89f87088c57242aeefaa62316bf3d69da7de40bfd5350f1
 download https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.40.0/ecj-3.40.0.jar ecj.jar 05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b
 unzip -q "$R/cache/platform.zip" -d "$R/sdk";unzip -q "$R/cache/tools.zip" -d "$R/sdk"
 python "$GITHUB_WORKSPACE/android-build/lab/g17-webkit/fetch-deps.py" "$R/maven"
 export SOURCE_ROOT="$GITHUB_WORKSPACE" ANDROID_JAR="$R/sdk/android-35/android.jar" ECJ_JAR="$R/cache/ecj.jar" BUILD_TOOLS="$R/sdk/android-15" DEPS_CACHE="$R/maven" LAB_OUT="$R/probes"
 python "$HERE/test-runner.py";python "$HERE/test-offline-lane.py" "$GITHUB_WORKSPACE";bash "$HERE/build-lane.sh"
elif [ "$1" = run ]; then
 mapfile -t devices < <(adb devices|awk 'NR>1 && $2=="device"{print $1}')
 test "${#devices[@]}" = 1;serial="${devices[0]}";[[ "$serial" =~ ^emulator-[0-9]+$ ]]
 test "$(adb -s "$serial" emu avd name|head -1|tr -d '\r')" = BookHavenLabCI35
 test "$(adb -s "$serial" shell getprop ro.kernel.qemu|tr -d '\r')" = 1
 test "$(adb -s "$serial" shell getprop ro.build.type|tr -d '\r')" = user
 # Exact shared strict offline setup is part of the guarded runner, before install.
 python "$HERE/run-lane.py" --source-root "$GITHUB_WORKSPACE" --adb "$(command -v adb)" --serial "$serial" --avd-name BookHavenLabCI35 --aapt2 "$R/sdk/android-15/aapt2" --apk-dir "$R/probes" --binary-sha256 "$(sha256sum "$R/probes/binary/probe.apk"|cut -d' ' -f1)" --frame-sha256 "$(sha256sum "$R/probes/frame/probe.apk"|cut -d' ' -f1)" --report-dir "$R/evidence"
else exit 2;fi
