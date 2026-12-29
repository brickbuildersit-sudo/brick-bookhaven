#!/usr/bin/env bash
set -euo pipefail
: "${RUNNER_TEMP:?}"
python - <<'PY'
import os,pathlib
source=pathlib.Path('labs/android-ui-ci/build.sh').read_text()
anchor='node labs/android-ui-ci/stage-lab57.mjs "$R/stage" .'
assert source.count(anchor)==1
pathlib.Path(os.environ['RUNNER_TEMP'],'bh-visibility-build.sh').write_text(source.replace(anchor,anchor+'\nnode labs/android-visibility-ci/stage.mjs "$R/stage"'))
PY
bash "$RUNNER_TEMP/bh-visibility-build.sh"
