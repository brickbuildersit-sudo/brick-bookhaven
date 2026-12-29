#!/bin/bash
set -euo pipefail
: "${ECJ_JAR:?}" "${ANDROID_JAR:?}" "${BUILD_TOOLS:?}"
SRC="$(realpath "$1")";LAB="$(realpath "$2")";OUT="$(realpath -m "$3")";test ! -e "$OUT";mkdir -p "$OUT"
tmp="$(mktemp -d)";trap 'rm -rf "$tmp"' EXIT HUP INT TERM
umask 077;mkdir -p "$tmp/assets/documents" "$tmp/generated" "$tmp/classes" "$tmp/dex"
python3 "$LAB/fixture64.py" "$tmp/generated"
(cd "$SRC"; printf '%s\n' '90000669ebea680a4ca2b118214c0a1b77967e53465e5fdfcf36b903efede5ec  prototype/pdf-audio.mjs' '0314fbba024e1f5d9bbf16b60e73e25ef4de69e17bd692d60000c66e899d30de  prototype/reader-document.mjs' | sha256sum -c -)
node "$SRC/labs/native-durable-media/transcript-v2/chunk-seal/product-fixtures.mjs" "$tmp/assets/documents"
(cd "$tmp/assets/documents"; printf '%s\n' '45bfe095f335253231a606675494ab734c02af6cc54b46aaf36610f62e908966  dense.json' 'dba02a081b26766d9e8f6e6956080514bcdd9489b750d63a1dcdf0ec3badcd8d  empty.json' '6e937ced8c45a13207aa7f2ccff519aefea5085a94958a6275c07eed1bc841c4  many.json' 'be146ddc5af3ac226d14806d9c966518122df444e67b59bb289c8b49d29ac0fd  spread.json' | sha256sum -c -)
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -d "$tmp/classes" "$LAB/StreamingPageValidator.java" "$LAB/StreamingPageValidatorTest.java"
java -ea -Xmx32m -cp "$tmp/classes" lab.bookhaven.transcript.StreamingPageValidatorTest "$tmp/assets/documents"
rm -f "$tmp/classes/lab/bookhaven/transcript/"StreamingPageValidatorTest*.class
"$BUILD_TOOLS/aapt2" link --manifest "$LAB/AndroidManifest.xml" -I "$ANDROID_JAR" --min-sdk-version 26 --target-sdk-version 35 -A "$tmp/assets" -o "$tmp/base.apk"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -classpath "$ANDROID_JAR" -d "$tmp/classes" "$LAB"/{StreamingPageValidator,ProductPdfLease,NativeChunkStore,ChunkRuntimeActivity}.java "$tmp/generated/Fixture64.java"
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$tmp/dex" $(find "$tmp/classes" -name '*.class')
(cd "$tmp/dex";zip -q -0 "$tmp/base.apk" classes*.dex)
"$BUILD_TOOLS/zipalign" -p -f 4 "$tmp/base.apk" "$tmp/aligned.apk"
pass="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"
keytool -genkeypair -keystore "$tmp/signer.p12" -storetype PKCS12 -storepass "$pass" -keypass "$pass" -alias lab -keyalg RSA -keysize 2048 -validity 30 -dname 'CN=Disposable Chunk Seal 64 Lab' >/dev/null 2>&1
"$BUILD_TOOLS/apksigner" sign --ks "$tmp/signer.p12" --ks-pass "pass:$pass" --key-pass "pass:$pass" --ks-key-alias lab --out "$OUT/BookHaven-ChunkSeal64Lab.apk" "$tmp/aligned.apk"
unset pass
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$OUT/BookHaven-ChunkSeal64Lab.apk"
"$BUILD_TOOLS/zipalign" -c -p 4 "$OUT/BookHaven-ChunkSeal64Lab.apk"
test "$("$BUILD_TOOLS/aapt2" dump permissions "$OUT/BookHaven-ChunkSeal64Lab.apk")" = 'package: org.brick.bookhaven.chunkseal64lab'
sha256sum "$OUT/BookHaven-ChunkSeal64Lab.apk"
