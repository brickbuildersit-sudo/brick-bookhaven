#!/usr/bin/env bash
# Two synthetic permissionless packages. No product assets or signer.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
: "${SOURCE_ROOT:?exact source root}" "${ANDROID_JAR:?SDK35}" "${ECJ_JAR:?ECJ3.40}" "${BUILD_TOOLS:?build tools35}" "${DEPS_CACHE:?existing pinned Maven closure}" "${LAB_OUT:?fresh output}"
test ! -e "$LAB_OUT";mkdir -p "$LAB_OUT"/{jars,res};OUT="$(cd "$LAB_OUT"&&pwd)"
test "$(sha256sum "$ANDROID_JAR"|cut -d' ' -f1)" = 4566663c3876e022b4fa4ced8c8697c4ab1688267f090114fd92d027b32e619b
test "$(sha256sum "$ECJ_JAR"|cut -d' ' -f1)" = 05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b
U="$SOURCE_ROOT/labs/g17-product-update-cut"
test "$(git hash-object "$U/SecureUpdateChannel.java")" = d45c605249508ba4bd632dab69e11c4a8a8e530c
test "$(git hash-object "$U/ProductUpdateProtocol.java")" = a1819a0464114798cb80fdc6c5793867e2eeb699
python3 - "$SOURCE_ROOT" "$DEPS_CACHE" "$OUT" <<'PY'
import hashlib,json,pathlib,sys,zipfile
root,cache,out=map(pathlib.Path,sys.argv[1:])
runtime=[]
for a in json.loads((root/'android-build/lab/g17-webkit/dependencies.lock.json').read_text())['artifacts']:
 p=cache/a['file'];b=p.read_bytes()
 assert len(b)==a['bytes'] and hashlib.sha256(b).hexdigest()==a['sha256'],'PIN_MISMATCH '+a['file']
 print('VERIFIED',a['file'])
 if p.suffix=='.aar':
  target=out/'jars'/(p.stem+'.jar')
  with zipfile.ZipFile(p) as z:
   target.write_bytes(z.read('classes.jar'))
   for entry in z.infolist():
    if entry.filename.startswith('res/') and not entry.is_dir():
     rel=pathlib.PurePosixPath(entry.filename)
     assert '..' not in rel.parts and not rel.is_absolute()
     dest=out/'res'/p.stem/rel;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(z.read(entry))
 elif p.suffix=='.jar':
  target=out/'jars'/p.name;target.write_bytes(b)
 else:continue
 if a['runtime']:runtime.append(str(target))
(out/'runtime.list').write_text('\n'.join(runtime)+'\n')
PY
flats=()
for r in "$OUT"/res/*/res; do
 if [ -d "$r" ];then n="$(basename "$(dirname "$r")")";"$BUILD_TOOLS/aapt2" compile --dir "$r" -o "$OUT/$n.flat.zip";flats+=("$OUT/$n.flat.zip");fi
done
CP="$ANDROID_JAR:$(find "$OUT/jars" -name '*.jar' -printf '%p:')"
mapfile -t runtime < "$OUT/runtime.list"
B="$HERE/binary";F="$HERE/frame"
common=("$B/ProductDriveWindowProtocol.java" "$B/DriveWindowHeader.java" "$B/ProductDriveWindowSession.java" "$B/SecureDriveWindowChannel.java" "$U/SecureUpdateChannel.java" "$U/ProductUpdateProtocol.java")
for arm in binary frame; do
 D="$OUT/$arm";mkdir -p "$D"/{assets/prototype,gen,classes,dex}
 if [ "$arm" = binary ];then
  cp "$B/fixture/"{index.html,frame.html,frame.mjs,fixture.mjs} "$B/drive-window-port.mjs" "$D/assets/prototype/"
  manifest="$B/fixture/AndroidManifest.xml"; activity="$B/fixture/WindowProbeActivity.java"; package=org.brick.bookhaven.g17drivewindow
 else
  cp "$F/"{principal.html,principal.mjs,principal-child.html,principal-child.mjs} "$D/assets/prototype/"
  manifest="$F/AndroidManifest.xml";activity="$F/WindowPrincipalProbeActivity.java";package=org.brick.bookhaven.g17frameprincipal
 fi
 "$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$manifest" -A "$D/assets" --java "$D/gen" --extra-packages androidx.core --auto-add-overlay -o "$D/undexed.apk" "${flats[@]}"
 java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$CP" -d "$D/classes" "${common[@]}" "$activity" $(find "$D/gen" -name '*.java')
 (cd "$D/classes";zip -qr "$D/probe.jar" .)
 "$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$D/dex" "$D/probe.jar" "${runtime[@]}"
 cp "$D/undexed.apk" "$D/unsigned.apk";(cd "$D/dex";zip -q "$D/unsigned.apk" classes*.dex)
 "$BUILD_TOOLS/zipalign" -f -p 4 "$D/unsigned.apk" "$D/aligned.apk"
 keytool -genkeypair -storetype PKCS12 -keystore "$D/disposable.p12" -alias test-only -storepass synthetic-lab-only -keypass synthetic-lab-only -dname "CN=Disposable G17 $arm" -keyalg RSA -keysize 2048 -validity 10 >/dev/null 2>&1
 "$BUILD_TOOLS/apksigner" sign --ks "$D/disposable.p12" --ks-pass pass:synthetic-lab-only --out "$D/probe.apk" "$D/aligned.apk"
 "$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$D/probe.apk" > "$D/signature.txt"
 "$BUILD_TOOLS/zipalign" -c -p 4 "$D/probe.apk"
 test "$("$BUILD_TOOLS/aapt2" dump permissions "$D/probe.apk")" = "package: $package"
 sha256sum "$D/probe.apk"
done
mkdir "$OUT/core"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -d "$OUT/core" "$B/ProductDriveWindowProtocol.java" "$B/DriveWindowHeader.java" "$B/ProductDriveWindowSession.java" "$B/ProductDriveWindowSessionTest.java"
java -cp "$OUT/core" org.brick.bookhaven.r13.ProductDriveWindowSessionTest
node "$B/drive-window-port.test.mjs"
