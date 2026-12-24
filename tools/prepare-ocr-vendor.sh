#!/usr/bin/env bash
# Build-time only. Explicit versions and SHA-512 integrity; runtime uses only
# bundled same-origin files, no CDN or remote model service.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/prototype/vendor/ocr}"
CACHE="${BOOKHAVEN_OCR_CACHE:-$(mktemp -d)}"
mkdir -p "$CACHE" "$OUT/models"
fetch(){
 local name="$1" ver="$2" archive="$3" integrity="$4"
 if [ ! -f "$CACHE/$archive" ]; then npm pack --silent --ignore-scripts --pack-destination "$CACHE" "$name@$ver" >/dev/null;fi
 local actual
 actual="$(openssl dgst -sha512 -binary "$CACHE/$archive" | openssl base64 -A)"
 test "$actual" = "$integrity"
}
fetch tesseract.js 6.0.1 tesseract.js-6.0.1.tgz '/sPvMvrCtgxnNRCjbTYbr7BRu0yfWDsMZQ2a/T5aN/L1t8wUQN6tTWv6p6FwzpoEBA0jrN2UD2SX4QQFRdoDbA=='
fetch tesseract.js-core 6.0.0 tesseract.js-core-6.0.0.tgz '1Qncm/9oKM7xgrQXZXNB+NRh19qiXGhxlrR8EwFbK5SaUbPZnS5OMtP/ghtqfd23hsr1ZvZbZjeuAGcMxd/ooA=='
fetch @tesseract.js-data/spa 1.0.0 tesseract.js-data-spa-1.0.0.tgz '9Ln+QKq/TNu4Hy4aOp5b4nXo9U0C6IqJMzNDpAJZe/fNtz6jXG9G/hQgR/Irxj+RGf0M7Xy1MNx1yl4wQUIfeg=='
fetch @tesseract.js-data/eng 1.0.0 tesseract.js-data-eng-1.0.0.tgz 'mbTumm6KQPUHyzTPQaF3ObXYnx0SqqfV2nabqFVQBwD6Kl7PhGSLSzOlfFTWy0P3BjghaSKA2W9GB19Jk+ZcTg=='
extract(){ tar -xOzf "$CACHE/$1" "$2" > "$OUT/$3";}
extract tesseract.js-6.0.1.tgz package/dist/tesseract.esm.min.js tesseract.esm.min.js
extract tesseract.js-6.0.1.tgz package/dist/worker.min.js worker.min.js
extract tesseract.js-6.0.1.tgz package/LICENSE.md LICENSE-TESSERACT-JS.md
extract tesseract.js-6.0.1.tgz package/dist/worker.min.js.LICENSE.txt LICENSE-WORKER.txt
extract tesseract.js-6.0.1.tgz package/dist/tesseract.min.js.LICENSE.txt LICENSE-DIST.txt
extract tesseract.js-core-6.0.0.tgz package/LICENSE LICENSE-CORE.txt
for core in tesseract-core-lstm tesseract-core-simd-lstm; do
 for suffix in wasm.js wasm; do extract tesseract.js-core-6.0.0.tgz "package/$core.$suffix" "$core.$suffix";done
done
for lang in spa eng; do extract "tesseract.js-data-$lang-1.0.0.tgz" "package/4.0.0_best_int/$lang.traineddata.gz" "models/$lang.traineddata.gz";done
cp "$ROOT/docs/third-party/TESSERACT-NOTICE.md" "$OUT/NOTICE.md"
find "$OUT" -type f -printf '%P %s bytes\n' | sort
