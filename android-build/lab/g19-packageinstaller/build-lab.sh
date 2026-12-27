#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
: "${SOURCE_ROOT:?exact candidate checkout}"
: "${ANDROID_JAR:?SDK35 android.jar}"
: "${ECJ_JAR:?ECJ 3.40.0}"
: "${BUILD_TOOLS:?Android SDK build tools}"
: "${LAB_OUT:?nonexistent isolated output directory}"
test ! -e "$LAB_OUT" || { echo 'LAB_OUT exists';exit 2; }
mkdir -p "$LAB_OUT";out=$(CDPATH= cd -- "$LAB_OUT" && pwd);mkdir -p "$out/empty" "$out/classes" "$out/dex" "$out/fixtures"
for n in lab foreign; do
 keytool -genkeypair -storetype PKCS12 -keystore "$out/$n.p12" -alias synthetic -storepass synthetic-lab-only -keypass synthetic-lab-only -dname "CN=Disposable G19 $n" -keyalg RSA -keysize 2048 -validity 10 >/dev/null 2>&1
done
cert=$(keytool -exportcert -storetype PKCS12 -keystore "$out/lab.p12" -alias synthetic -storepass synthetic-lab-only |sha256sum|cut -d' ' -f1)
other=$(keytool -exportcert -storetype PKCS12 -keystore "$out/foreign.p12" -alias synthetic -storepass synthetic-lab-only |sha256sum|cut -d' ' -f1)
test "$cert" != "$other"
python3 "$root/stage.py" "$SOURCE_ROOT" "$out" "$cert"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$ANDROID_JAR" -d "$out/classes" $(find "$out/src" -name '*.java' -print)
(cd "$out/classes";zip -qr "$out/lab-code.jar" .)
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$out/dex" "$out/lab-code.jar"
make_apk(){
 name=$1;code=$2;version=$3;key=$4;assets=$5
 "$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$root/AndroidManifest.xml" --min-sdk-version 26 --target-sdk-version 35 --version-code "$code" --version-name "$version" -A "$assets" -o "$out/$name.unsigned.apk"
 (cd "$out/dex";zip -q "$out/$name.unsigned.apk" classes*.dex)
 "$BUILD_TOOLS/zipalign" -f -p 4 "$out/$name.unsigned.apk" "$out/$name.aligned.apk"
 "$BUILD_TOOLS/apksigner" sign --ks "$out/$key.p12" --ks-pass pass:synthetic-lab-only --out "$out/$name.apk" "$out/$name.aligned.apk"
 "$BUILD_TOOLS/apksigner" verify --print-certs "$out/$name.apk" > "$out/$name.signer.txt"
 "$BUILD_TOOLS/aapt2" dump badging "$out/$name.apk" > "$out/$name.badging.txt"
 "$BUILD_TOOLS/aapt2" dump permissions "$out/$name.apk" > "$out/$name.permissions.txt"
 "$BUILD_TOOLS/zipalign" -c -p 4 "$out/$name.apk"
}
make_apk G19-Update-v2 4962 0.0.2 lab "$out/empty"
make_apk G19-Update-foreign 4962 0.0.2 foreign "$out/empty"
make_apk G19-Update-downgrade 4960 0.0.0 lab "$out/empty"
mkdir -p "$out/v1assets/fixtures"
cp "$out/G19-Update-v2.apk" "$out/v1assets/fixtures/correct.apk"
cp "$out/G19-Update-foreign.apk" "$out/v1assets/fixtures/foreign.apk"
cp "$out/G19-Update-downgrade.apk" "$out/v1assets/fixtures/downgrade.apk"
python3 "$root/fixtures.py" "$out" "$cert" "$other"
make_apk G19-Update-v1 4961 0.0.1 lab "$out/v1assets"
python3 "$root/verify-fixtures.py" "$out" "$cert" "$other"
mkdir -p "$out/jvm"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -d "$out/jvm" "$out/src/org/brick/bookhaven/r13/UpdateReturnPolicy.java" "$out/src/org/brick/bookhaven/r13/UpdateCompletionBus.java" "$root/tests/ReturnPolicyTest.java"
java -cp "$out/jvm" org.brick.bookhaven.r13.ReturnPolicyTest
sha256sum "$out"/G19-Update-*.apk
