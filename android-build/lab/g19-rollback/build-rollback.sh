#!/bin/sh
# Separate package, independent signer. No change to original G19 lab assets.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
base="${G19_BASE_LAB:-$root/../g19-packageinstaller}"
: "${SOURCE_ROOT:?exact source checkout}"
: "${ANDROID_JAR:?SDK35}"
: "${ECJ_JAR:?ECJ 3.40}"
: "${BUILD_TOOLS:?Android build tools}"
: "${LAB_OUT:?nonexistent output path}"
test ! -e "$LAB_OUT" || { echo 'LAB_OUT exists';exit 2; }
mkdir -p "$LAB_OUT";out=$(CDPATH= cd -- "$LAB_OUT" && pwd)
mkdir -p "$out/empty" "$out/asset-v1/fixtures" "$out/asset-v2/fixtures"
keytool -genkeypair -storetype PKCS12 -keystore "$out/labrollback.p12" -alias synthetic -storepass synthetic-lab-only -keypass synthetic-lab-only -dname "CN=Disposable G19 Rollback" -keyalg RSA -keysize 2048 -validity 10 >/dev/null 2>&1
cert=$(keytool -exportcert -keystore "$out/labrollback.p12" -storetype PKCS12 -alias synthetic -storepass synthetic-lab-only|sha256sum|cut -d' ' -f1)
python3 "$base/stage.py" "$SOURCE_ROOT" "$out" "$cert"
python3 "$root/stage-rollback.py" "$base" "$out"
for impl in A B; do
 mkdir -p "$out/$impl/classes" "$out/$impl/dex"
 java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$ANDROID_JAR" -d "$out/$impl/classes" $(find "$out/$impl/src" -name '*.java')
 (cd "$out/$impl/classes";zip -qr "$out/$impl/code.jar" .)
 "$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$out/$impl/dex" "$out/$impl/code.jar"
done
make_apk(){
 name=$1;code=$2;version=$3;impl=$4;assets=$5
 "$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$out/AndroidManifest.xml" --min-sdk-version 26 --target-sdk-version 35 --version-code "$code" --version-name "$version" -A "$assets" -o "$out/$name.unsigned.apk"
 (cd "$out/$impl/dex";zip -q "$out/$name.unsigned.apk" classes*.dex)
 "$BUILD_TOOLS/zipalign" -f -p 4 "$out/$name.unsigned.apk" "$out/$name.aligned.apk"
 "$BUILD_TOOLS/apksigner" sign --ks "$out/labrollback.p12" --ks-pass pass:synthetic-lab-only --out "$out/$name.apk" "$out/$name.aligned.apk"
 "$BUILD_TOOLS/apksigner" verify --print-certs "$out/$name.apk" > "$out/$name.signer.txt"
 "$BUILD_TOOLS/aapt2" dump badging "$out/$name.apk" > "$out/$name.badging.txt"
 "$BUILD_TOOLS/aapt2" dump permissions "$out/$name.apk" > "$out/$name.permissions.txt"
 "$BUILD_TOOLS/zipalign" -c -p 4 "$out/$name.apk"
}
# Build nested artifacts backward. A dex generated once and reused exactly.
make_apk G19-Rollback-v3 4963 0.0.3 A "$out/empty"
python3 "$root/link-next.py" "$out/G19-Rollback-v3.apk" "$out/asset-v2/fixtures" 4963 0.0.3 "$cert"
make_apk G19-Rollback-v2 4962 0.0.2 B "$out/asset-v2"
python3 "$root/link-next.py" "$out/G19-Rollback-v2.apk" "$out/asset-v1/fixtures" 4962 0.0.2 "$cert"
make_apk G19-Rollback-v1 4961 0.0.1 A "$out/asset-v1"
python3 "$root/verify-chain.py" "$out" "$cert"
