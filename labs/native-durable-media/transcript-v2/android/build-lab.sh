#!/bin/sh
set -eu
: "${ECJ_JAR:?Verified ECJ}"
: "${ANDROID_JAR:?Verified SDK35}"
: "${BUILD_TOOLS:?Verified build tools}"
: "${1:?New isolated output directory}"
out="$(mkdir -p "$1" && cd "$1" && pwd)"
test ! -e "$out/BookHaven-TranscriptV2Lab.apk"
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)";trap 'rm -rf "$tmp"' EXIT HUP INT TERM
umask 077;mkdir "$tmp/assets" "$tmp/generated" "$tmp/classes" "$tmp/dex"
python3 android/generate-fixtures.py "$tmp/assets" "$tmp/generated"
cp normalized-schema.sql "$tmp/assets/"
"$BUILD_TOOLS/aapt2" link --manifest android/AndroidManifest.xml -I "$ANDROID_JAR" --min-sdk-version 26 --target-sdk-version 35 -A "$tmp/assets" -o "$tmp/base.apk"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -classpath "$ANDROID_JAR" -d "$tmp/classes" src/lab/bookhaven/transcript/*.java android/*.java "$tmp/generated/FixtureManifest.java" ../game-vertical/StrictJson.java
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$tmp/dex" $(find "$tmp/classes" -type f -name '*.class')
(cd "$tmp/dex";zip -q -0 "$tmp/base.apk" classes*.dex)
"$BUILD_TOOLS/zipalign" -p -f 4 "$tmp/base.apk" "$tmp/aligned.apk"
pass="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"
keytool -genkeypair -keystore "$tmp/signer.p12" -storetype PKCS12 -storepass "$pass" -keypass "$pass" -alias lab -keyalg RSA -keysize 2048 -validity 30 -dname 'CN=Disposable BookHaven Transcript V2 Lab' >/dev/null 2>&1
"$BUILD_TOOLS/apksigner" sign --ks "$tmp/signer.p12" --ks-pass "pass:$pass" --key-pass "pass:$pass" --ks-key-alias lab --out "$out/BookHaven-TranscriptV2Lab.apk" "$tmp/aligned.apk"
unset pass
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$out/BookHaven-TranscriptV2Lab.apk"
"$BUILD_TOOLS/zipalign" -c -p 4 "$out/BookHaven-TranscriptV2Lab.apk"
"$BUILD_TOOLS/aapt2" dump badging "$out/BookHaven-TranscriptV2Lab.apk" | grep "^package: name='org.brick.bookhaven.transcriptv2lab'"
if "$BUILD_TOOLS/aapt2" dump permissions "$out/BookHaven-TranscriptV2Lab.apk" | grep -q 'uses-permission';then exit 1;fi
sha256sum "$out/BookHaven-TranscriptV2Lab.apk"
