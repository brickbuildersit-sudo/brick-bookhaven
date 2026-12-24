#!/bin/bash
# Exact approved artifacts and existing stable signing identity only.
set -euo pipefail
BASE="$(realpath "${1:?R47 stable APK}")"
PREVIEW="$(realpath "${2:?R48 approved Preview}")"
KEY="$(realpath "${3:?private stable signing keystore}")"
PASS="$(realpath "${4:?private password file}")"
cd "$(dirname "$0")"
BT=toolchain/android-15
mkdir -p work/r48-promotion dist
ST=work/r48-promotion
CERT=40cc0c167ed2cad09fc87b4b1ee5b81edefc0704e2d6950fbf74daf96e84ca39
PREVIEWCERT=b30449043f6c235776358f3417849730c5f4c0f8e8b1515553e56bd946abc5aa
"$BT/apksigner" verify --print-certs "$BASE" | grep -F "certificate SHA-256 digest: $CERT"
"$BT/apksigner" verify --print-certs "$PREVIEW" | grep -F "certificate SHA-256 digest: $PREVIEWCERT"
test "$(keytool -exportcert -storetype PKCS12 -keystore "$KEY" -alias bookhaven -storepass:file "$PASS" | sha256sum | cut -d' ' -f1)" = "$CERT"
python3 package-stable-r48.py "$BASE" "$PREVIEW" "$ST/unsigned.apk"
"$BT/zipalign" -f -p 4 "$ST/unsigned.apk" "$ST/aligned.apk"
"$BT/apksigner" sign --ks "$KEY" --ks-type PKCS12 --ks-key-alias bookhaven --ks-pass file:"$PASS" --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true --out dist/BookHaven.apk "$ST/aligned.apk"
"$BT/apksigner" verify --verbose --print-certs dist/BookHaven.apk
"$BT/zipalign" -c -p 4 dist/BookHaven.apk
"$BT/aapt" dump badging dist/BookHaven.apk | head -n 8
sha256sum dist/BookHaven.apk
