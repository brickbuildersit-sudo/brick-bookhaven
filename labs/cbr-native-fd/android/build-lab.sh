#!/usr/bin/env bash
# Explicit verified SDK paths, JNI shared libs and **synthetic** fixtures only.
set -euo pipefail
test "$#" -eq 5
tools="$(realpath "$1")"; assets="$(realpath "$2")"; x86="$(realpath "$3")"; arm="$(realpath "$4")"; out="$(realpath -m "$5")"
lab="$(cd "$(dirname "$0")" && pwd)"
manifest="$lab/AndroidManifest.xml"
sources=("$lab"/*.java)
if test "${CBR_AUTHORITY_LAB:-0}" = 1; then
  authority="$(cd "$lab/../../native-durable-media" && pwd)"
  manifest="$lab/../authority-android/AndroidManifest.xml"
  sources+=("$lab/../authority-android/CbrAuthorityActivity.java")
  while IFS= read -r file; do sources+=("$file"); done < <(find "$authority/src" "$authority/logical/src" "$authority/logical/normalized/src" "$authority/logical/derived/src" -name '*.java')
fi
(cd "$tools"; printf '%s\n' '0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0  platform-35_r02.zip' '5993499f3229a021b89f87088c57242aeefaa62316bf3d69da7de40bfd5350f1  build-tools_r35.0.1_linux.zip' '05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b  ecj-3.40.0.jar'|sha256sum -c -)
mkdir "$out";mkdir "$out/classes" "$out/dex" "$out/gen" "$out/lib" "$out/lib/x86_64" "$out/lib/arm64-v8a"
cp "$x86" "$out/lib/x86_64/libcbrfd.so";cp "$arm" "$out/lib/arm64-v8a/libcbrfd.so"
bt="$tools/android-15";jar="$tools/android-35/android.jar"
"$bt/aapt2" link -I "$jar" --manifest "$manifest" -A "$assets" --java "$out/gen" -o "$out/undexed.apk"
java -jar "$tools/ecj-3.40.0.jar" -8 -proc:none -cp "$jar" -d "$out/classes" "${sources[@]}"
(cd "$out/classes";zip -qr "$out/code.jar" .)
"$bt/d8" --min-api 26 --lib "$jar" --output "$out/dex" "$out/code.jar"
cp "$out/undexed.apk" "$out/unsigned.apk"
(cd "$out/dex";zip -q "$out/unsigned.apk" classes*.dex)
(cd "$out";zip -q -0 -r unsigned.apk lib)
"$bt/zipalign" -f -P 16 4 "$out/unsigned.apk" "$out/aligned.apk"
signer="$out/disposable.p12";PASS="$(python -c 'import secrets;print(secrets.token_hex(24))')"
keytool -genkeypair -storetype PKCS12 -keystore "$signer" -alias test-only -storepass "$PASS" -keypass "$PASS" -dname 'CN=Disposable CBR FD Lab' -keyalg RSA -keysize 2048 -validity 10 >/dev/null 2>&1
"$bt/apksigner" sign --ks "$signer" --ks-pass "pass:$PASS" --out "$out/CbrFdLab.apk" "$out/aligned.apk"
unset PASS
"$bt/apksigner" verify --verbose --print-certs "$out/CbrFdLab.apk"
"$bt/zipalign" -c -P 16 4 "$out/CbrFdLab.apk"
if "$bt/aapt2" dump permissions "$out/CbrFdLab.apk"|grep -q uses-permission;then exit 1;fi
"$bt/aapt2" dump badging "$out/CbrFdLab.apk"|head -12
sha256sum "$out/CbrFdLab.apk"
