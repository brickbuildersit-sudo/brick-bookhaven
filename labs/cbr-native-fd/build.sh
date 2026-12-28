#!/usr/bin/env bash
# No downloads/installations. Explicit pinned upstream tar and fresh private work directory.
set -euo pipefail
test "$#" -eq 2
tarball="$(realpath "$1")"
out="$(realpath -m "$2")"
lab="$(cd "$(dirname "$0")" && pwd)"
echo "6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454  $tarball" | sha256sum -c -
mkdir "$out"
tar -xf "$tarball" -C "$out"
cd "$out/libarchive-3.8.12"
./configure --enable-static --disable-shared --disable-bsdcat --disable-bsdcpio --disable-bsdunzip --disable-xattr --disable-acl --without-zlib --without-bz2lib --without-libb2 --without-iconv --without-lz4 --without-zstd --without-lzma --without-cng --without-openssl --without-md --without-xml2 --without-xmllite --without-bsdxml --without-expat
make -j4 libarchive.la
gcc -std=c17 -O2 -Wall -Wextra -Werror -Ilibarchive "$lab/cbr_spool.c" .libs/libarchive.a -Wl,-Map="$out/cbr-spool.linkmap" -o "$out/cbr-spool"
ldd "$out/cbr-spool" | tee "$out/dependencies.txt"
sha256sum "$out/cbr-spool" > "$out/executable.sha256"
