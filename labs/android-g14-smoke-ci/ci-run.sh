#!/bin/bash
set -euo pipefail
test "${GITHUB_ACTIONS:?}" = true
test "${GITHUB_REPOSITORY:?}" = brickbuildersit-sudo/brick-bookhaven
test "${GITHUB_REF:?}" = refs/heads/refactor/r50.5-engineering
P=$(realpath "$(dirname "$0")");R="${RUNNER_TEMP:?}/g14-smoke";ADB=$(command -v adb)
test -d "$R/build-final"; test ! -e "$R/runtime"; mkdir "$R/runtime"
# Disjoint profile and exact fresh package preflight; only disposable AVD settings.
python "$P/offline-oracle.py" --adb "$ADB" --serial emulator-5554 --setup --report "$R/runtime/offline-before.json"
python "$P/run-pair.py" "$ADB" "$R" "$P"
