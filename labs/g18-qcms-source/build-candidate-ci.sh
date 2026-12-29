#!/usr/bin/env bash
# Two clean, isolated Cargo target roots; exact locked offline dependencies.
set -euo pipefail
[[ $# == 2 ]] || exit 2
root=$1; repo=$2; export PATH="$root/toolchain/bin:$PATH" RUSTC="$root/toolchain/bin/rustc" CARGO_NET_OFFLINE=true SOURCE_DATE_EPOCH=946684800 TZ=UTC LC_ALL=C.UTF-8 CARGO_BUILD_JOBS=2
for slot in a b;do
  stage="$root/$slot";mkdir "$stage" "$stage/cargo-home" "$stage/out"
  cp -a "$root/prepared/source" "$stage/source"
  mkdir "$stage/source/.cargo"
  cat > "$stage/source/.cargo/config.toml" <<EOF_CONFIG
[source.crates-io]
replace-with = "vendored-sources"
[source.vendored-sources]
directory = "$root/prepared/vendor"
[net]
offline = true
EOF_CONFIG
  export CARGO_HOME="$stage/cargo-home" CARGO_TARGET_DIR="$stage/target"
  export CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS="--remap-path-prefix=$stage/source=/qcms-source --remap-path-prefix=$root/prepared/vendor=/qcms-vendor -C link-arg=-Map=$stage/out/raw-link.map"
  (cd "$stage/source"; cargo metadata --offline --locked --format-version 1 > "$stage/out/cargo-metadata.json"; cargo build --offline --locked --target wasm32-unknown-unknown --release)
  # This is an explicitly new candidate: use exact wasm-bindgen web CLI, no unpinned wasm-opt.
  raw="$stage/target/wasm32-unknown-unknown/release/qcms_pdf_js.wasm"
  test -s "$raw";test -s "$stage/out/raw-link.map"
  "$root/cli/wasm-bindgen" --target web --no-typescript --omit-default-module-path --out-name qcms --out-dir "$stage/out" "$raw"
  test -s "$stage/out/qcms_bg.wasm";test -s "$stage/out/qcms.js"
  printf 'SLOT %s\n' "$slot";wc -c "$stage/out/qcms_bg.wasm" "$stage/out/qcms.js";sha256sum "$stage/out/qcms_bg.wasm" "$stage/out/qcms.js" "$stage/out/raw-link.map" "$stage/out/cargo-metadata.json"
  python3 - "$stage/out/cargo-metadata.json" "$repo/labs/g18-qcms-source/candidate-Cargo.lock" <<'PY'
import json,sys,tomllib
from pathlib import Path
m=json.loads(Path(sys.argv[1]).read_text());l=tomllib.loads(Path(sys.argv[2]).read_text());expected={(p['name'],p['version']) for p in l['package']};actual={(p['name'],p['version']) for p in m['packages']};assert actual==expected,(actual-expected,expected-actual);print('CARGO LOCK RESOLUTION',sorted(actual))
PY
 done
cmp "$root/a/out/qcms_bg.wasm" "$root/b/out/qcms_bg.wasm"
cmp "$root/a/out/qcms.js" "$root/b/out/qcms.js"
echo 'PASS two clean locked candidate payloads byte-identical; raw maps retained separately; browser parity pending'
