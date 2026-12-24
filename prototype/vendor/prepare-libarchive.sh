#!/bin/sh
set -eu
cd "$(dirname "$0")"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
npm pack libarchive.js@2.0.2 --ignore-scripts --cache "$tmp/cache" --pack-destination "$tmp" >/dev/null
echo "bdcc65af6654b4adbb6cad203272d045d2e25a4cb4281be05b37cc877de92584  $tmp/libarchive.js-2.0.2.tgz" | sha256sum -c -
mkdir -p libarchive
tar -xzf "$tmp/libarchive.js-2.0.2.tgz" -C libarchive --strip-components=2 package/dist/libarchive.js package/dist/worker-bundle.js package/dist/libarchive.wasm
tar -xOf "$tmp/libarchive.js-2.0.2.tgz" package/LICENSE > libarchive/LICENSE
cp LIBARCHIVE-LICENSE.txt libarchive/LICENSE-libarchive
