#!/usr/bin/env bash
set -euo pipefail
: "${RUNNER_TEMP:?}" "${ANDROID_SERIAL:?}"
W="$RUNNER_TEMP/bh-g17-base"
case "$ANDROID_SERIAL" in emulator-[0-9]*) ;; *) exit 1;; esac
# ADB emu console emits CRLF and a final OK; parse exact first line rather than grep.
timeout 30 adb -s "$ANDROID_SERIAL" wait-for-device
python - <<'PY'
import os,subprocess
d=['adb','-s',os.environ['ANDROID_SERIAL']]
name=subprocess.check_output(d+['emu','avd','name'],text=True,timeout=10).splitlines()[0].strip()
assert name=='BookHavenLabCI58',f'Unexpected isolated AVD {name!r}'
props={p:subprocess.check_output(d+['shell','getprop',p],text=True,timeout=10).strip() for p in ('ro.kernel.qemu','ro.build.type','ro.debuggable','ro.build.version.sdk','sys.boot_completed')}
assert list(props.values())==['1','user','0','35','1'],props
print('PASS exact ephemeral API35 Play user AVD preflight')
PY
python labs/g17-base-ci/offline-oracle.py --self-test
python labs/g17-base-ci/offline-oracle.py --setup --adb "$(command -v adb)" --serial "$ANDROID_SERIAL" --report "$RUNNER_TEMP/bh-g17-base-evidence/offline-setup.json"
signer=$(python -c 'import json,sys;print(json.load(open(sys.argv[1]))["signerSha256"])' "$W/stageA/build-report.json")
python labs/g17-base-ci/run-g17.py --ci-isolated --repo "$GITHUB_WORKSPACE" --stage "$W/stageA" --release-apk "$W/stageA/NativeGameLab.apk" --control-apk "$W/control.apk" --cert-dir "$W/cert" --report "$RUNNER_TEMP/bh-g17-base-evidence/runtime.json" --adb "$(command -v adb)" --adb-port 5037 --avd BookHavenLabCI58 --serial "$ANDROID_SERIAL" --aapt2 "$W/sdk/android-15/aapt2" --apksigner "$W/sdk/android-15/apksigner" --signer-sha256 "$signer"
