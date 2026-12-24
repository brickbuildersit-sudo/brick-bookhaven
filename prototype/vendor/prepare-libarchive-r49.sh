#!/bin/sh
# Pin the upstream WASM wrapper tarball and verify SHA-512 before extraction.
set -eu
cd "$(dirname "$0")"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
url=https://registry.npmjs.org/@wasm-zoo/libarchive/-/libarchive-0.3.4.tgz
curl -fsSL --retry 2 --max-time 90 "$url" -o "$tmp/package.tgz"
python3 - "$tmp/package.tgz" <<'PY'
import hashlib,base64,sys
actual=base64.b64encode(hashlib.sha512(open(sys.argv[1],'rb').read()).digest()).decode()
assert actual=='q4DkG3jdCgg7O0GHj8kbIpwwqOVdlhkQsBTB+F80sM5VuJYaOA+ArRkmjUiNp3iFnnhUWqfzTE/vZDCj0yshZA==', 'Integrity mismatch'
PY
mkdir -p libarchive-r49
tar -xzf "$tmp/package.tgz" -C libarchive-r49 --strip-components=1 package/bsdtar-core.js package/bsdtar-core.wasm package/LICENSE package/LICENSE.wasm-zoo.txt package/BUILDINFO.txt package/manifest.json package/features.json package/sbom.cdx.json package/provenance.json package/LICENSES
