#!/usr/bin/env bash
# Ephemeral, single-device CI only. No clearing/reinstall of existing data.
set -euo pipefail
: "${RUNNER_TEMP:?}" "${ANDROID_SERIAL:?}"
R="$RUNNER_TEMP/bh-ui-ci"; E="$RUNNER_TEMP/bh-ui-evidence"
export BH_UI_RUNNER_ROOT="$R" BH_UI_EVIDENCE="$E"
python labs/android-pdf-ci/test.py
