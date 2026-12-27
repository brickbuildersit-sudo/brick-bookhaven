#!/bin/sh
set -eu
: "${ECJ_JAR:?Verified ECJ}"
: "${ANDROID_JAR:?Verified SDK android.jar}"
: "${BUILD_TOOLS:?Verified Linux build tools}"
: "${1:?New output directory}"
out="$(mkdir -p "$1" && cd "$1" && pwd)"
cd "$(dirname "$0")/../../.."
CORE_DIR="${CORE_DIR:-src/lab/bookhaven}"
test ! -e "$out/BookHaven-DerivedLab.apk" || exit 1
tmp="$(mktemp -d)";trap 'rm -rf "$tmp"' EXIT HUP INT TERM
umask 077;mkdir "$tmp/classes" "$tmp/dex"
"$BUILD_TOOLS/aapt2" link --manifest logical/derived/android/AndroidManifest.xml -I "$ANDROID_JAR" --min-sdk-version 26 --target-sdk-version 35 -o "$tmp/base.apk"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -classpath "$ANDROID_JAR" -d "$tmp/classes" "$CORE_DIR"/*.java logical/src/lab/bookhaven/logical/*.java logical/normalized/src/lab/bookhaven/logical/*.java logical/derived/src/lab/bookhaven/logical/*.java logical/derived/android/DerivedLabActivity.java
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$tmp/dex" $(find "$tmp/classes" -type f -name '*.class')
(cd "$tmp/dex";zip -q -0 "$tmp/base.apk" classes*.dex)
"$BUILD_TOOLS/zipalign" -p -f 4 "$tmp/base.apk" "$tmp/aligned.apk"
PASS="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"
keytool -genkeypair -keystore "$tmp/signer.p12" -storetype PKCS12 -storepass "$PASS" -keypass "$PASS" -alias lab -keyalg RSA -keysize 2048 -validity 30 -dname 'CN=Disposable BookHaven Derived Lab' >/dev/null 2>&1
"$BUILD_TOOLS/apksigner" sign --ks "$tmp/signer.p12" --ks-pass "pass:$PASS" --key-pass "pass:$PASS" --ks-key-alias lab --out "$out/BookHaven-DerivedLab.apk" "$tmp/aligned.apk"
unset PASS
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$out/BookHaven-DerivedLab.apk"
"$BUILD_TOOLS/zipalign" -c -p 4 "$out/BookHaven-DerivedLab.apk"
"$BUILD_TOOLS/aapt2" dump badging "$out/BookHaven-DerivedLab.apk" | grep "^package: name='org.brick.bookhaven.derivedlab'"
if "$BUILD_TOOLS/aapt2" dump permissions "$out/BookHaven-DerivedLab.apk" | grep -q 'uses-permission';then exit 1;fi
sha256sum "$out/BookHaven-DerivedLab.apk"
