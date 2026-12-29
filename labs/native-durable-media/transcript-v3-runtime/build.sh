#!/bin/bash
set -euo pipefail
: "${ECJ_JAR:?}" "${ANDROID_JAR:?}" "${BUILD_TOOLS:?}"
SRC="$(realpath "$1")";LAB="$(realpath "$2")"; OUT="$(realpath -m "$3")"
test ! -e "$OUT";mkdir -p "$OUT"
V2="$SRC/labs/native-durable-media/transcript-v2";V3="$V2/witness"
tmp="$(mktemp -d)";trap 'rm -rf "$tmp"' EXIT HUP INT TERM
umask 077;mkdir "$tmp/assets" "$tmp/generated" "$tmp/classes" "$tmp/dex"
python3 - "$V2" "$tmp/assets" "$tmp/generated" <<'PY'
import pathlib,sys
v2,assets,generated=map(pathlib.Path,sys.argv[1:]);sys.path.insert(0,str(v2/'android'))
from importlib.util import spec_from_file_location,module_from_spec
spec=spec_from_file_location('gen',v2/'android/generate-fixtures.py');mod=module_from_spec(spec);spec.loader.exec_module(mod)
large=mod.write_pdf(assets/'large.pdf',['Synthetic page '+str(p) for p in range(1,1201)])
small=mod.write_pdf(assets/'small.pdf',['Synthetic page '+str(p) for p in range(1,5)])
assert large[0]<4*1024*1024
(generated/'FixtureV3.java').write_text('package org.brick.bookhaven.r13;\nfinal class FixtureV3 {\n'+f' static final int LARGE_BYTES={large[0]}, SMALL_BYTES={small[0]};\n static final String LARGE_SHA="{large[1]}", SMALL_SHA="{small[1]}";\n}}\n')
print('exact PDF fixtures',large,small)
PY
cp "$V2/normalized-schema.sql" "$V3/witness-schema.sql" "$tmp/assets/"
python3 "$V3/android/stage-adapter.py" "$V2/android/TranscriptSqlite.java" "$tmp/staged"
"$BUILD_TOOLS/aapt2" link --manifest "$LAB/AndroidManifest.xml" -I "$ANDROID_JAR" --min-sdk-version 26 --target-sdk-version 35 -A "$tmp/assets" -o "$tmp/base.apk"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -classpath "$ANDROID_JAR" -d "$tmp/classes" "$V2"/src/lab/bookhaven/transcript/*.java "$V3"/src/lab/bookhaven/transcript/CursorWitness.java "$V3/android/AndroidWitnessProjection.java" "$tmp/staged/TranscriptSqlite.java" "$V2/android/TranscriptJsonAndroid.java" "$V2/android/NativePdfProof.java" "$V2/../game-vertical/StrictJson.java" "$tmp/generated/FixtureV3.java" "$LAB/V3RuntimeActivity.java"
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$tmp/dex" $(find "$tmp/classes" -type f -name '*.class')
(cd "$tmp/dex";zip -q -0 "$tmp/base.apk" classes*.dex)
"$BUILD_TOOLS/zipalign" -p -f 4 "$tmp/base.apk" "$tmp/aligned.apk"
pass="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"
keytool -genkeypair -keystore "$tmp/signer.p12" -storetype PKCS12 -storepass "$pass" -keypass "$pass" -alias lab -keyalg RSA -keysize 2048 -validity 30 -dname 'CN=Disposable Transcript V3 Lab' >/dev/null 2>&1
"$BUILD_TOOLS/apksigner" sign --ks "$tmp/signer.p12" --ks-pass "pass:$pass" --key-pass "pass:$pass" --ks-key-alias lab --out "$OUT/BookHaven-TranscriptV3Lab.apk" "$tmp/aligned.apk"
unset pass
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$OUT/BookHaven-TranscriptV3Lab.apk"
"$BUILD_TOOLS/zipalign" -c -p 4 "$OUT/BookHaven-TranscriptV3Lab.apk"
test "$("$BUILD_TOOLS/aapt2" dump permissions "$OUT/BookHaven-TranscriptV3Lab.apk")" = 'package: org.brick.bookhaven.transcriptv3lab'
sha256sum "$OUT/BookHaven-TranscriptV3Lab.apk"
