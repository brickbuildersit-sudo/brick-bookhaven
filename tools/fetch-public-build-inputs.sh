#!/usr/bin/env bash
# Fetch only already-approved, pinned public inputs. SHA verification occurs in
# reproducible.py and restore-public-vendor.py before any extraction/execution.
set -euo pipefail
CACHE="${1:?cache directory required}"
MODE="${2:-all}"
case "$MODE" in all|vendor) ;; *) echo "Invalid input scope: $MODE" >&2; exit 2;; esac
mkdir -p "$CACHE"; cd "$CACHE"
fetch(){ local url="$1" name="${1##*/}"; if [ ! -e "$name" ]; then
  curl --proto '=https' --proto-redir '=https' -fLsS --retry 2 --max-time 240 "$url" -o "$name.part"
  mv "$name.part" "$name"
fi; }
if [ "$MODE" = all ]; then
fetch https://dl.google.com/android/repository/platform-35_r02.zip
fetch https://dl.google.com/android/repository/build-tools_r35.0.1_linux.zip
fetch https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.40.0/ecj-3.40.0.jar
fi
for pair in 'pdfjs-dist/-/pdfjs-dist-6.5.438.tgz' 'fflate/-/fflate-0.8.4.tgz' 'tesseract.js/-/tesseract.js-6.0.1.tgz' 'tesseract.js-core/-/tesseract.js-core-6.0.0.tgz' '@tesseract.js-data/spa/-/spa-1.0.0.tgz' '@tesseract.js-data/eng/-/eng-1.0.0.tgz' '@wasm-zoo/libarchive/-/libarchive-0.3.4.tgz' 'page-flip/-/page-flip-2.0.7.tgz'; do fetch "https://registry.npmjs.org/$pair"; done
