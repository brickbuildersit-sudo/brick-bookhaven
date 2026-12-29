#!/bin/bash
set -euo pipefail
test "${GITHUB_ACTIONS:?}" = true
test "${GITHUB_REPOSITORY:?}" = brickbuildersit-sudo/brick-bookhaven
test "${GITHUB_REF:?}" = refs/heads/refactor/r50.5-engineering
P=$(realpath "$(dirname "$0")"); R="${RUNNER_TEMP:?}/g14-smoke"
test ! -e "$R"; mkdir -p "$R/cache" "$R/fixtures"
for arm in base candidate; do
 if test "$arm" = base;then rev=4d84849711d51963e719a6e50d749e483e4dec2f;else rev=1e7e84da57312a2a76bc4220237bea8f58d58346;fi
 git init "$R/$arm" >/dev/null
 git -C "$R/$arm" remote add origin https://github.com/brickbuildersit-sudo/brick-bookhaven.git
 git -C "$R/$arm" config remote.origin.promisor true
 git -C "$R/$arm" config remote.origin.partialclonefilter blob:none
 git -C "$R/$arm" fetch --no-tags --filter=blob:none --depth 1 origin "$rev"
 git -C "$R/$arm" sparse-checkout init --no-cone
 printf '/android-build/src/**\n/android-build/AndroidManifest.xml\n/android-build/res/values/styles.xml\n/prototype/*.mjs\n/prototype/*.css\n/prototype/*.html\n/prototype/*.json\n/prototype/*.js\n/prototype/vendor/page-flip/**\n/labs/native-durable-media/game-vertical/mock-native-authority.mjs\n' > "$R/$arm/.git/info/sparse-checkout"
 git -C "$R/$arm" checkout --detach FETCH_HEAD
 test "$(git -C "$R/$arm" rev-parse HEAD)" = "$rev"
done
G="$R/candidate/labs/native-durable-media/game-vertical/mock-native-authority.mjs"
echo "f39044f1a3a6b95d09a610211c98d2eb8a62537432460cf6432cecab4e440293  $G" | sha256sum -c -
node --input-type=module - "$G" "$R/fixtures" <<'JS'
import {pathToFileURL} from 'node:url';import{writeFileSync}from'node:fs';const {makeFixtures}=await import(pathToFileURL(process.argv[2]));const x=makeFixtures();for(const k of ['new.pdf','new.txt'])writeFileSync(process.argv[3]+'/'+k,x.get(k).bytes,{flag:'wx'});
JS
for item in 'platform-35_r02.zip' 'build-tools_r35.0.1_linux.zip';do curl --proto '=https' --proto-redir '=https' -fLsS --max-time 240 "https://dl.google.com/android/repository/$item" -o "$R/cache/$item";done
curl --proto '=https' --proto-redir '=https' -fLsS --max-time 120 https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.40.0/ecj-3.40.0.jar -o "$R/cache/ecj-3.40.0.jar"
curl --proto '=https' --proto-redir '=https' -fLsS --max-time 120 https://registry.npmjs.org/fflate/-/fflate-0.8.4.tgz -o "$R/cache/fflate-0.8.4.tgz"
curl --proto '=https' --proto-redir '=https' -fLsS --max-time 120 https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz -o "$R/cache/pdfjs-dist-6.5.438.tgz"
python "$P/stage-pair.py" --base "$R/base" --candidate "$R/candidate" --cache "$R/cache" --fixtures "$R/fixtures" --out "$R/stages"
STAGES="$R/stages" CACHE="$R/cache" OUT="$R/build-final" bash "$P/build-pair.sh"
# Tests need exact private source + generated fixtures; execute copies in isolated runner root.
cp "$P/"{stage-pair.py,verify-stage.py,test-stage.py,storage-receipt.mjs,test-receipt.mjs} "$R/"
python "$R/test-stage.py"
node --test "$R/test-receipt.mjs"
python "$P/offline-oracle.py" --self-test
python "$P/picker-shape.py"
python "$P/test-picker-flow.py"
node --test "$P/test-route-state.mjs"
python "$P/test-scope.py"
python "$P/test-provider-oracle.py"
node --test "$P/test-bootstrap-diagnostics.mjs"
node --test "$P/test-avd-console.mjs"
python "$P/test-native-bootstrap.py"
node --test "$P/test-timing-oracle.mjs"
(cd "$P"; python test_pss.py; python test_visual.py)
