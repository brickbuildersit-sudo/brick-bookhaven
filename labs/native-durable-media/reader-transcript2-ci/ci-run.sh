#!/bin/bash
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_OS:-}" = Linux
test "${GITHUB_REPOSITORY:-}" = brickbuildersit-sudo/brick-bookhaven
test "${GITHUB_REF:-}" = refs/heads/refactor/r50.5-engineering
ROOT="${RUNNER_TEMP:?}/g15-reader-transcript2"
STAGE="$ROOT/work/stage"
SHA=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["sha256"])' "$STAGE/build-report.json")
SIGNER=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["signerSha256"])' "$STAGE/build-report.json")
python3 "$ROOT/run.py" --apk "$STAGE/NativeGameLab.apk" --sha256 "$SHA" --signer-sha256 "$SIGNER" --aapt2 "$ROOT/sdk/android-15/aapt2" --apksigner "$ROOT/sdk/android-15/apksigner" --report "$ROOT/evidence/runtime.json" --package-name org.brick.bookhaven.nativegamelab65 --saf --transcript --adb "$(command -v adb)" --adb-port 5037 --serial emulator-5554 --avd-name BookHavenReaderTranscript2CI35
