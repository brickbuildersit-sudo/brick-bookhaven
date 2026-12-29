#!/usr/bin/env bash
set -euo pipefail
# This wrapper is exclusively for disposable GitHub-hosted CI runners.
test "$GITHUB_ACTIONS" = true && test "$RUNNER_ENVIRONMENT" = github-hosted
: "${RUNNER_TEMP:?}" "${GITHUB_WORKSPACE:?}"
HERE="$(cd "$(dirname "$0")" && pwd)"
R="$RUNNER_TEMP/bh-g17-speech-music"
if [ "$1" = build ]; then
 test ! -e "$R";mkdir -p "$R"/{cache,sdk,maven}
 download(){ curl --fail --silent --show-error --location --retry 2 "$1" -o "$R/cache/$2"; echo "$3  $R/cache/$2" | sha256sum -c -; }
 download https://dl.google.com/android/repository/platform-35_r02.zip platform.zip 0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0
 download https://dl.google.com/android/repository/build-tools_r35.0.1_linux.zip tools.zip 5993499f3229a021b89f87088c57242aeefaa62316bf3d69da7de40bfd5350f1
 download https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.40.0/ecj-3.40.0.jar ecj.jar 05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b
 unzip -q "$R/cache/platform.zip" -d "$R/sdk"
 unzip -q "$R/cache/tools.zip" -d "$R/sdk"
 python "$GITHUB_WORKSPACE/android-build/lab/g17-webkit/fetch-deps.py" "$R/maven"
 export SOURCE_ROOT="$GITHUB_WORKSPACE" ANDROID_JAR="$R/sdk/android-35/android.jar" ECJ_JAR="$R/cache/ecj.jar" BUILD_TOOLS="$R/sdk/android-15" DEPS_CACHE="$R/maven"
 LAB_OUT="$R/speech" bash "$HERE/../next-speech/build-speech-probe.sh"
 TONE_DIR="$GITHUB_WORKSPACE/labs/android-g12-ports-ci/fixtures" LAB_OUT="$R/music" bash "$HERE/build-room-music-probe.sh"

elif [ "$1" = run ]; then
 mapfile -t devices < <(adb devices | awk 'NR>1 && $2=="device"{print $1}')
 test "${#devices[@]}" = 1
 serial="${devices[0]}";[[ "$serial" =~ ^emulator-[0-9]+$ ]]
 test "$(adb -s "$serial" emu avd name | head -1 | tr -d '\r')" = BookHavenLabCI35
 test "$(adb -s "$serial" shell getprop ro.kernel.qemu | tr -d '\r')" = 1
 adb -s "$serial" shell cmd connectivity airplane-mode enable
 adb -s "$serial" shell svc wifi disable
 adb -s "$serial" shell svc data disable
 rc=0
 run_probe(){ local apk="$1" runner="$2" evidence="$3"; python "$runner" --adb "$(command -v adb)" --serial "$serial" --avd-name BookHavenLabCI35 --aapt2 "$R/sdk/android-15/aapt2" --apk "$apk" --sha256 "$(sha256sum "$apk" | cut -d' ' -f1)" --report-dir "$evidence"; }
 run_probe "$R/speech/G17SpeechCut.apk" "$HERE/../next-speech/run-speech-probe.py" "$R/speech-evidence" || rc=1
 # Preserve independent reports even if first probe failed; no retries, no alternate real device.
 run_probe "$R/music/G17MusicCut.apk" "$HERE/run-room-music-probe.py" "$R/music-evidence" || rc=1
 exit "$rc"
else exit 2;fi
