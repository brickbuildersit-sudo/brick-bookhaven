#!/usr/bin/env bash
# Compile-only, no downloads or installation. The NDK archive must be explicit.
set -euo pipefail
test "$#" -eq 3
tarball="$(realpath "$1")"; ndkZip="$(realpath "$2")"; out="$(realpath -m "$3")"
lab="$(cd "$(dirname "$0")" && pwd)"
echo "6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454  $tarball" | sha256sum -c -
echo "5107f898313790e449e87eee2183d9a20602dee9  $ndkZip" | sha1sum -c -
echo "753611f410d002cfcd3f3dc2ef49aad532089d3180b436c060a90bf0fcb64df2  $ndkZip" | sha256sum -c -
mkdir "$out"
unzip -q "$ndkZip" -d "$out/ndk"
test "$(sed -n 's/^Pkg.Revision = //p' "$out/ndk/android-ndk-r30/source.properties")" = 30.0.16248370
ndk="$out/ndk/android-ndk-r30/toolchains/llvm/prebuilt/linux-x86_64/bin"
for arch in x86_64 aarch64; do
 target="$out/$arch-api26";mkdir "$target"
 tar -xf "$tarball" -C "$target"
 cd "$target/libarchive-3.8.12"
 export CC="$ndk/$arch-linux-android26-clang" AR="$ndk/llvm-ar" RANLIB="$ndk/llvm-ranlib" STRIP="$ndk/llvm-strip"
 export CFLAGS="-O2 -fPIC -fstack-protector-strong -D_FORTIFY_SOURCE=2"
 export CPPFLAGS="-I$target/libarchive-3.8.12/contrib/android/include"
 ./configure --host="$arch-linux-android" --enable-static --disable-shared --disable-bsdcat --disable-bsdcpio --disable-bsdunzip --disable-xattr --disable-acl --without-zlib --without-bz2lib --without-libb2 --without-iconv --without-lz4 --without-zstd --without-lzma --without-cng --without-openssl --without-md --without-xml2 --without-xmllite --without-bsdxml --without-expat >"$target/configure.log" 2>&1
 make -j4 libarchive.la >"$target/make.log" 2>&1
 "$CC" $CFLAGS -std=c17 -Wall -Wextra -Werror -Ilibarchive "$lab/cbr_spool.c" .libs/libarchive.a -Wl,-Map="$target/cbr-spool.linkmap" -Wl,-z,relro,-z,now -o "$target/cbr-spool"
 "$CC" $CFLAGS -shared -std=c17 -Wall -Wextra -Werror -DCBR_LIBRARY -Ilibarchive "$lab/cbr_spool.c" "$lab/android/cbr_jni.c" .libs/libarchive.a -Wl,-Map="$target/libcbrfd.linkmap" -Wl,-z,relro,-z,now -o "$target/libcbrfd.so"
 "$ndk/llvm-readelf" -h -d "$target/libcbrfd.so" > "$target/jni-elf.txt"
 sha256sum "$target/libcbrfd.so" > "$target/jni.sha256"
 "$ndk/llvm-readelf" -h -d "$target/cbr-spool" > "$target/elf.txt"
 sha256sum "$target/cbr-spool" > "$target/executable.sha256"
done
