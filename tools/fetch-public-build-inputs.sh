#!/usr/bin/env bash
# Fetch only already-approved, pinned public inputs. Reuse the canonical
# verifiers' hash pins before admitting cached or newly fetched archive bytes.
set -euo pipefail
CACHE="${1:?cache directory required}"
MODE="${2:-all}"
case "$MODE" in all|vendor) ;; *) echo "Invalid input scope: $MODE" >&2; exit 2;; esac
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mkdir -p "$CACHE"; cd "$CACHE"
verify_input(){
  python3 - "$ROOT" "$1" "$2" <<'PYTHON'
import base64, hashlib, pathlib, runpy, sys
root, name, path = pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3])
sdk = runpy.run_path(str(root/'android-build/lab/reproducible.py'))['TOOLCHAIN']
vendor = {file: integrity for file, integrity in runpy.run_path(str(root/'tools/restore-public-vendor.py'))['PACKAGES'].values()}
if path.is_symlink() or not path.is_file() or name not in sdk and name not in vendor:
    raise SystemExit('Unverified public input: '+name)
with path.open('rb') as stream:
    if name in sdk:
        valid = hashlib.file_digest(stream, 'sha256').hexdigest() == sdk[name]
    else:
        valid = base64.b64encode(hashlib.file_digest(stream, 'sha512').digest()).decode() == vendor[name]
if not valid:
    raise SystemExit('Public input hash mismatch: '+name)
print('VERIFIED public input: '+name)
PYTHON
}
fetch(){
  local url="$1" name="${1##*/}" part
  if [ -e "$name" ] || [ -L "$name" ]; then
    printf 'Checking cached public input: %s\n' "$name"
    verify_input "$name" "$name"
    return
  fi
  printf 'Fetching pinned public input: %s\n' "$name"
  part=$(mktemp "./$name.part.XXXXXX")
  # Curl's native retry set includes HTTP 429 and transient server errors,
  # honors Retry-After, and never retries every error indiscriminately.
  if ! curl --proto '=https' --proto-redir '=https' -fLsS --retry 3 --retry-delay 15 --retry-max-time 90 --max-time 240 "$url" -o "$part"; then
    rm -f -- "$part"; printf 'Public input download failed: %s\n' "$name" >&2; return 1
  fi
  if ! verify_input "$name" "$part"; then
    rm -f -- "$part"; return 1
  fi
  mv -T -- "$part" "$name"
}
if [ "$MODE" = all ]; then
fetch https://dl.google.com/android/repository/platform-35_r02.zip
fetch https://dl.google.com/android/repository/build-tools_r35.0.1_linux.zip
fetch https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.40.0/ecj-3.40.0.jar
fi
for pair in 'pdfjs-dist/-/pdfjs-dist-6.5.438.tgz' 'fflate/-/fflate-0.8.4.tgz' 'tesseract.js/-/tesseract.js-6.0.1.tgz' 'tesseract.js-core/-/tesseract.js-core-6.0.0.tgz' '@tesseract.js-data/spa/-/spa-1.0.0.tgz' '@tesseract.js-data/eng/-/eng-1.0.0.tgz' '@wasm-zoo/libarchive/-/libarchive-0.3.4.tgz' 'page-flip/-/page-flip-2.0.7.tgz'; do fetch "https://registry.npmjs.org/$pair"; done
