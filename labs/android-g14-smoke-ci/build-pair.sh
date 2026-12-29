#!/bin/bash
# Private, offline synthetic paired build only. No device or CI commands.
set -euo pipefail
umask 077
: "${STAGES:?}" "${CACHE:?}" "${OUT:?}"
STAGES=$(realpath "$STAGES"); CACHE=$(realpath "$CACHE"); OUT=$(realpath -m "$OUT")
test ! -e "$OUT"; mkdir "$OUT"
trap 'rm -f "$OUT/disposable.p12"' EXIT
(cd "$CACHE"; printf '%s\n'  '0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0  platform-35_r02.zip'  '5993499f3229a021b89f87088c57242aeefaa62316bf3d69da7de40bfd5350f1  build-tools_r35.0.1_linux.zip'  '05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b  ecj-3.40.0.jar' | sha256sum -c -)
unzip -q "$CACHE/platform-35_r02.zip" -d "$OUT/sdk"
unzip -q "$CACHE/build-tools_r35.0.1_linux.zip" -d "$OUT/sdk"
SDK="$OUT/sdk/android-35/android.jar"; BT="$OUT/sdk/android-15"
test -f "$SDK"; test -x "$BT/aapt2"
keytool -genkeypair -storetype PKCS12 -keystore "$OUT/disposable.p12" -alias g14lab -storepass synthetic-g14-only -dname 'CN=Disposable G14 Synthetic' -keyalg RSA -keysize 2048 -validity 5 >/dev/null 2>&1
for ARM in base candidate; do
 STAGE="$STAGES/$ARM"; B="$OUT/$ARM"; mkdir -p "$B/gen" "$B/classes" "$B/dex"
 python "$(dirname "$0")/verify-stage.py" "$STAGE" "$ARM"
 "$BT/aapt2" compile --dir "$STAGE/res" -o "$B/res.zip"
 "$BT/aapt2" link -I "$SDK" --manifest "$STAGE/AndroidManifest.xml" -A "$STAGE/assets" --java "$B/gen" -o "$B/undexed.apk" "$B/res.zip"
 java -jar "$CACHE/ecj-3.40.0.jar" -8 -proc:none -nowarn -cp "$SDK" -d "$B/classes" $(find "$STAGE/src" "$B/gen" -name '*.java' -print)
 (cd "$B/classes";zip -qr "$B/code.jar" .)
 "$BT/d8" --min-api 26 --lib "$SDK" --output "$B/dex" "$B/code.jar"
 cp "$B/undexed.apk" "$B/unsigned.apk"
 (cd "$B/dex";zip -q "$B/unsigned.apk" classes*.dex)
 "$BT/zipalign" -f -p 4 "$B/unsigned.apk" "$B/aligned.apk"
 "$BT/apksigner" sign --v4-signing-enabled false --ks "$OUT/disposable.p12" --ks-pass pass:synthetic-g14-only --out "$B/G14-$ARM.apk" "$B/aligned.apk"
 "$BT/apksigner" verify --verbose --print-certs "$B/G14-$ARM.apk" > "$B/signer.txt"
 "$BT/aapt2" dump permissions "$B/G14-$ARM.apk" > "$B/permissions.txt"
 "$BT/aapt2" dump badging "$B/G14-$ARM.apk" > "$B/badging.txt"
 python "$(dirname "$0")/verify-stage.py" "$STAGE" "$ARM" "$B"
done
diff <(grep '^Signer #1 certificate SHA-256 digest:' "$OUT/base/signer.txt") <(grep '^Signer #1 certificate SHA-256 digest:' "$OUT/candidate/signer.txt")
sha256sum "$OUT/base/G14-base.apk" "$OUT/candidate/G14-candidate.apk"
echo 'PRIVATE_PAIRED_APK_BUILD_PASS; runtime NOT_RUN; no install'
