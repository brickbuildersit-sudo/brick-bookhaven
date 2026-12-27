#!/bin/sh
# Build only this separate synthetic lab, with a disposable signer.
set -eu
: "${ECJ_JAR:?Set verified ECJ jar path}"
: "${ANDROID_JAR:?Set Android SDK android.jar path}"
: "${BUILD_TOOLS:?Set verified Linux Android build-tools directory}"
: "${1:?Output directory (must be separate from existing APKs)}"
out="$(mkdir -p "$1" && cd "$1" && pwd)"
cd "$(dirname "$0")/.."
for t in aapt2 d8 zipalign apksigner; do test -x "$BUILD_TOOLS/$t"; done
test ! -e "$out/BookHaven-DurableLab.apk" || { echo "Refusing to replace APK";exit 1; }
build="$(mktemp -d)"
trap 'rm -rf "$build"' EXIT HUP INT TERM
umask 077
mkdir "$build/classes" "$build/dex"
"$BUILD_TOOLS/aapt2" link --manifest android/AndroidManifest.xml -I "$ANDROID_JAR" --min-sdk-version 26 --target-sdk-version 35 -o "$build/base.apk"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -classpath "$ANDROID_JAR" -d "$build/classes" src/lab/bookhaven/*.java android/src/lab/bookhaven/*.java
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$build/dex" $(find "$build/classes" -type f -name '*.class')
(cd "$build/dex"; zip -q -0 "$build/base.apk" classes*.dex)
"$BUILD_TOOLS/zipalign" -p -f 4 "$build/base.apk" "$build/aligned.apk"
PASS="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"
keytool -genkeypair -keystore "$build/signer.p12" -storetype PKCS12 -storepass "$PASS" -keypass "$PASS" -alias lab -keyalg RSA -keysize 2048 -validity 30 -dname 'CN=Disposable BookHaven Durable Lab' >/dev/null 2>&1
"$BUILD_TOOLS/apksigner" sign --ks "$build/signer.p12" --ks-pass "pass:$PASS" --key-pass "pass:$PASS" --ks-key-alias lab --out "$out/BookHaven-DurableLab.apk" "$build/aligned.apk"
unset PASS
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$out/BookHaven-DurableLab.apk"
"$BUILD_TOOLS/zipalign" -c -p 4 "$out/BookHaven-DurableLab.apk"
"$BUILD_TOOLS/aapt2" dump badging "$out/BookHaven-DurableLab.apk" | grep "^package: name='org.brick.bookhaven.durablelab'"
if "$BUILD_TOOLS/aapt2" dump permissions "$out/BookHaven-DurableLab.apk" | grep -q 'uses-permission'; then echo "Unexpected permission"; rm -f "$out/BookHaven-DurableLab.apk";exit 1;fi
sha256sum "$out/BookHaven-DurableLab.apk"
