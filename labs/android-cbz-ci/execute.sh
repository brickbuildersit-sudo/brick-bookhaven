#!/usr/bin/env bash
set -euo pipefail
export BH_CBZ_RUNTIME_START="$(date +%s)"
python labs/android-cbz-ci/run-ci.py
# ABBA is strictly conditional on full actual fused smoke; failures never
# converted into a retry or masked. Same disposable emulator, no phone.
python labs/android-cbz-ci/run-abba.py
