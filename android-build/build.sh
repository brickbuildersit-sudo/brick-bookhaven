#!/bin/bash
# Packaging only: source assets are read-only, staging is under android-build.
# Usage: ./build.sh [source-directory] [output-filename]
set -euo pipefail
# The refactored official package requires native-product-v1. The frozen
# R50.5 legacy signer path is not a valid product builder on this branch.
printf '%s\n' 'Legacy build disabled on the refactor branch. Use android-build/build-product-candidate.py (unsigned PRODUCT candidate). For R50.5 legacy packaging use frozen commit 4d84849711d51963e719a6e50d749e483e4dec2f.' >&2
exit 2

cd "$(dirname "$0")"
BUILD="$PWD"
SRCROOT="$(realpath "${1:-..}")"
OUTFILE="${2:-BookHaven.apk}"
case "$OUTFILE" in */*|*.apk.apk) echo "Output must be a simple filename under dist/"; exit 2;; esac
# Immutable release metadata. The lab must not alter any of these values.
RELEASE="$BUILD/../christmas/official-release.json"
release_field(){ python - "$RELEASE" "$1" <<'PYRELEASE'
import json,sys
print(json.load(open(sys.argv[1]))[sys.argv[2]])
PYRELEASE
}
VERSION_CODE="$(release_field versionCode)"
VERSION_NAME="$(release_field versionName)"
MIN_SDK="$(release_field minSdk)"
EXPECTED_CERT_SHA256="$(release_field certificateSha256)"
BT="$BUILD/toolchain/android-15"
ANDROID_JAR="$BUILD/toolchain/android-35/android.jar"
ECJ="$BUILD/toolchain/ecj-3.40.0.jar"
for f in "$BT/aapt2" "$BT/d8" "$BT/zipalign" "$BT/apksigner" "$ANDROID_JAR" "$ECJ"; do test -f "$f" || { echo "Run bootstrap-tools.sh first";exit 2;}; done
test -f "$SRCROOT/prototype/index.html"; test -f "$SRCROOT/prototype/game.mjs"
# Real experience only: never build/sign a package with an absent or substituted font.
python "$BUILD/verify-experience-font.py" --source "$SRCROOT"
for f in assets/music/herbs.ogg assets/music/snow-queen.ogg assets/music/MUSIC-SOURCES.txt assets/audio/SOUND-SOURCES.txt; do test -s "$SRCROOT/$f" || { echo "Restore approved private audio pack: $f"; exit 2; }; done
for f in prototype/vendor/libarchive-r49/bsdtar-core.js prototype/vendor/libarchive-r49/bsdtar-core.wasm prototype/vendor/libarchive-r49/LICENSE; do test -s "$SRCROOT/$f" || { echo "Restore CBR vendor: sh prototype/vendor/prepare-libarchive-r49.sh"; exit 2; }; done
for f in prototype/vendor/ocr/worker.min.js prototype/vendor/ocr/models/spa.traineddata.gz prototype/vendor/ocr/models/eng.traineddata.gz; do test -s "$SRCROOT/$f" || { echo "Restore offline OCR: bash tools/prepare-ocr-vendor.sh"; exit 2; }; done
STAGE="$BUILD/work"
rm -rf "$STAGE"; mkdir -p "$STAGE/assets" "$STAGE/classes" "$STAGE/dex" "$BUILD/dist"
for d in prototype assets motion-assets flow-assets flow-animations; do
  [ -d "$SRCROOT/$d" ] || continue
  cp -a "$SRCROOT/$d" "$STAGE/assets/$d"
done
# Include only runtime file extensions; strip authoring docs/logs, dotfiles, nested dependencies.
find "$STAGE/assets" -type f ! \( -iname '*.html' -o -iname '*.css' -o -iname '*.js' -o -iname '*.mjs' -o -iname '*.json' -o -iname '*.webp' -o -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.svg' -o -iname '*.ttf' -o -iname '*.otf' -o -iname '*.woff' -o -iname '*.woff2' -o -iname '*.webm' -o -iname '*.mp4' -o -iname '*.mp3' -o -iname '*.wav' -o -iname '*.ogg' -o -iname '*.pdf' -o -iname '*.epub' -o -iname '*.wasm' -o -iname '*.traineddata.gz' -o -path '*/prototype/vendor/ocr/NOTICE.md' -o -iname '*.bcmap' -o -iname '*.pfb' -o -iname '*.icc' -o -iname '*.txt' -o -iname '*.gif' -o -iname 'LICENSE*' -o -path '*/prototype/vendor/libarchive-r49/LICENSES/*' -o -path '*/prototype/vendor/README.md' \) -delete
find "$STAGE/assets" -type l -delete
# R13 contains a single home/reader; do not package former classic UI or inactive
# browser-only backend contract adapters. No private or demo books are embedded.
rm -rf "$STAGE/assets/prototype/qa" "$STAGE/assets/prototype/vendor/libarchive"
rm -f "$STAGE/assets/prototype/native-library-lab.mjs"
if find "$STAGE/assets" -type f \( -iname '*.pdf' -o -iname '*.epub' \) | grep -q .; then
  echo "Unexpected bundled book"; exit 3
fi
# Include reusable fonts and app assets only, never credentials, development tools, or user files.
if find "$STAGE/assets" -iname '*secret*' -o -iname '.env*' -o -iname '*.keystore' | grep -q .; then echo "Unsafe staged asset"; exit 3; fi
# R13 uses the Flow manifest, never the previously rejected rig atlas manifest. Strip
# only the staged R2/R3 root atlas files (not any Flow clips referenced by current manifest).
if grep -q 'flow-motion.mjs' "$STAGE/assets/prototype/game.mjs" && [ -f "$STAGE/assets/motion-assets/flow-manifest.json" ]; then
  python - "$STAGE/assets" <<'PYKEEP'
import json,pathlib,sys
base=pathlib.Path(sys.argv[1]);motion=base/'motion-assets'
m=json.loads((motion/'flow-manifest.json').read_text())
keep={'flow-manifest.json'}
for clip in m.get('clips',{}).values():
    if clip.get('file'):keep.add(clip['file'])
    for sheet in clip.get('sheets',[]):
        if sheet.get('file'):keep.add(sheet['file'])
for f in motion.rglob('*'):
    rel=f.relative_to(motion).as_posix()
    if f.is_file() and rel not in keep and (f.suffix.lower()=='.webp' or rel=='manifest.json'):f.unlink()
old=base/'prototype'/'motion.mjs'
if old.exists():old.unlink()
PYKEEP
fi
"$BT/aapt2" compile --dir "$BUILD/res" -o "$STAGE/res.zip"
"$BT/aapt2" link --manifest "$BUILD/AndroidManifest.xml" -I "$ANDROID_JAR" --min-sdk-version "$MIN_SDK" --target-sdk-version 35 --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" --no-auto-version -0 ogg -A "$STAGE/assets" -o "$STAGE/unsigned-res.apk" "$STAGE/res.zip"
java -jar "$ECJ" -8 -proc:none -nowarn -classpath "$ANDROID_JAR" -d "$STAGE/classes" $(find "$BUILD/src" -name '*.java' -print)
(cd "$STAGE/classes"; zip -q -r "$STAGE/classes.jar" .)
"$BT/d8" --min-api "$MIN_SDK" --lib "$ANDROID_JAR" --output "$STAGE/dex" "$STAGE/classes.jar"
cp "$STAGE/unsigned-res.apk" "$STAGE/unsigned.apk"
(cd "$STAGE/dex"; zip -q -X -0 "$STAGE/unsigned.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$STAGE/unsigned.apk" "$STAGE/aligned.apk"
python "$BUILD/verify-experience-font.py" --apk "$STAGE/aligned.apk"
# Stable Android identity: never generate a new signing key for subsequent updates.
# The private release key is restored separately from the source checkout.
test -s "$BUILD/signing/bookhaven-release.p12" || { echo "Missing stable release signing key"; exit 4; }
test -s "$BUILD/signing/pass.txt" || { echo "Missing stable release signing credentials"; exit 4; }
ACTUAL_CERT_SHA256="$(keytool -exportcert -storetype PKCS12 -keystore "$BUILD/signing/bookhaven-release.p12" -alias bookhaven -storepass:file "$BUILD/signing/pass.txt" | sha256sum | cut -d' ' -f1)"
test "$ACTUAL_CERT_SHA256" = "$EXPECTED_CERT_SHA256" || { echo "Signing certificate mismatch. Restore stable release key, never create a replacement."; exit 4; }

"$BT/apksigner" sign --ks "$BUILD/signing/bookhaven-release.p12" --ks-key-alias bookhaven --ks-pass file:"$BUILD/signing/pass.txt" --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --out "$BUILD/dist/$OUTFILE" "$STAGE/aligned.apk"
APK="$BUILD/dist/$OUTFILE"
"$BT/apksigner" verify --verbose --print-certs "$APK" > "$BUILD/dist/$OUTFILE.signature.txt"
"$BT/aapt2" dump badging "$APK" > "$BUILD/dist/$OUTFILE.badging.txt"
"$BT/aapt2" dump permissions "$APK" > "$BUILD/dist/$OUTFILE.permissions.txt"
"$BT/zipalign" -c -p 4 "$APK"
python "$BUILD/verify-experience-font.py" --apk "$APK"
python "$BUILD/verify-apk.py" "$APK" "$STAGE/assets" "$BUILD/dist/$OUTFILE.badging.txt" "$BUILD/dist/$OUTFILE.permissions.txt" "$SRCROOT" > "$BUILD/dist/$OUTFILE.verify.json"
sha256sum "$APK" > "$BUILD/dist/$OUTFILE.sha256"
echo "APK=$APK"
ls -lh "$APK"
cat "$BUILD/dist/$OUTFILE.verify.json"
