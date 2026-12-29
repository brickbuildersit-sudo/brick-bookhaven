#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
: "${TONE_DIR:?verified G12 synthetic tone fixtures}" "${SOURCE_ROOT:?}" "${ANDROID_JAR:?}" "${ECJ_JAR:?}" "${BUILD_TOOLS:?}" "${DEPS_CACHE:?}" "${LAB_OUT:?}"
test ! -e "$LAB_OUT";mkdir -p "$LAB_OUT";OUT="$(cd "$LAB_OUT"&&pwd)"
python "$HERE/../stage-update-cut.py" "$SOURCE_ROOT" "$OUT/update"
python "$HERE/../next-speech/stage-speech-cut.py" "$OUT/update" "$SOURCE_ROOT" "$OUT/speech"
python "$HERE/stage-room-music.py" "$OUT/speech" "$SOURCE_ROOT" "$OUT/music"
mkdir -p "$OUT"/{src,assets/prototype,deps,jars,res,gen,classes,dex,product-classes}
cp "$OUT/music/prototype/"{sound-runtime,sound-mixer,speech-port,room-music-port}.mjs "$OUT/assets/prototype/"
mkdir -p "$OUT/assets/assets/music"
( cd "$TONE_DIR"; echo '4269b7d1864efca20281250ea7955e262ddc685c9a7602887a14b0d4930a6867  herbs.ogg' | sha256sum -c -; echo '32df0f83333ab8093c8c6f4e6f1d8cc675cdafb7639451f3232c88d920d14c58  snow-queen.ogg' | sha256sum -c -; cp herbs.ogg snow-queen.ogg "$OUT/assets/assets/music/" )
cp "$HERE/fixture/"*.html "$HERE/fixture/"*.mjs "$OUT/assets/prototype/"
N="$OUT/music/src/org/brick/bookhaven/r13"
cp "$HERE/fixture/MusicProbeActivity.java" "$N/"{SecureSpeechChannel,ProductSpeechProtocol,ProductSpeechSession,SecureUpdateChannel,ProductUpdateProtocol,RoomMusicController,AndroidRoomMusic,SecureRoomMusicChannel,ProductRoomMusicProtocol}.java "$OUT/src/"
# Instrument only isolated test source immediately after real gain call; no product-side logging.
python - "$OUT/src/AndroidRoomMusic.java" <<'PYGAIN'
import pathlib,sys
p=pathlib.Path(sys.argv[1]);s=p.read_text();a='mp.setVolume(gain,gain);current=gain;';assert s.count(a)==1;s=s.replace(a,a+'android.util.Log.i("BH_G17_MUSIC","GAIN_"+Math.round(gain*10000));');p.write_text(s)
PYGAIN
cp "$DEPS_CACHE/"*.jar "$DEPS_CACHE/"*.aar "$DEPS_CACHE/"*.pom "$OUT/deps/"
python "$SOURCE_ROOT/android-build/lab/g17-webkit/fetch-deps.py" "$OUT/deps"
for a in "$OUT"/deps/*.aar;do n=$(basename "$a" .aar);unzip -p "$a" classes.jar > "$OUT/jars/$n.jar";mkdir "$OUT/res/$n";unzip -qo "$a" 'res/*' -d "$OUT/res/$n" || true;if [ -d "$OUT/res/$n/res" ];then "$BUILD_TOOLS/aapt2" compile --dir "$OUT/res/$n/res" -o "$OUT/$n.flat.zip";fi;done
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$HERE/fixture/AndroidManifest.xml" -A "$OUT/assets" --java "$OUT/gen" --extra-packages androidx.core --auto-add-overlay -o "$OUT/undexed.apk" "$OUT"/*.flat.zip
CP="$ANDROID_JAR:$(find "$OUT/jars" "$OUT/deps" -name '*.jar' -printf '%p:')"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$CP" -d "$OUT/classes" $(find "$OUT/src" "$OUT/gen" -name '*.java')
(cd "$OUT/classes";zip -qr "$OUT/probe.jar" .)
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$CP" -d "$OUT/product-classes" $(find "$OUT/music/src" -name '*.java')
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$OUT/classes" -d "$OUT/classes" "$HERE/ProductRoomMusicProtocolTest.java" "$HERE/RoomMusicObservationTest.java"
java -cp "$OUT/classes" org.brick.bookhaven.r13.ProductRoomMusicProtocolTest
java -cp "$OUT/classes" org.brick.bookhaven.r13.RoomMusicObservationTest
python - "$SOURCE_ROOT" "$OUT" <<'PY' > "$OUT/runtime.list"
import json,sys
from pathlib import Path
root,out=map(Path,sys.argv[1:])
for a in json.loads((root/'android-build/lab/g17-webkit/dependencies.lock.json').read_text())['artifacts']:
 if a['runtime']:print(out/'jars'/(a['file'][:-4]+'.jar') if a['file'].endswith('.aar') else out/'deps'/a['file'])
PY
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$OUT/dex" "$OUT/probe.jar" $(cat "$OUT/runtime.list")
cp "$OUT/undexed.apk" "$OUT/unsigned.apk";(cd "$OUT/dex";zip -q "$OUT/unsigned.apk" classes*.dex)
"$BUILD_TOOLS/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
keytool -genkeypair -storetype PKCS12 -keystore "$OUT/disposable.p12" -alias test-only -storepass synthetic-lab-only -keypass synthetic-lab-only -dname 'CN=Disposable G17 Room Music Cut' -keyalg RSA -keysize 2048 -validity 10 >/dev/null 2>&1
"$BUILD_TOOLS/apksigner" sign --ks "$OUT/disposable.p12" --ks-pass pass:synthetic-lab-only --out "$OUT/G17MusicCut.apk" "$OUT/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$OUT/G17MusicCut.apk" > "$OUT/signature.txt"
"$BUILD_TOOLS/zipalign" -c -p 4 "$OUT/G17MusicCut.apk"
test "$("$BUILD_TOOLS/aapt2" dump permissions "$OUT/G17MusicCut.apk")" = "package: org.brick.bookhaven.g17musiccut"
sha256sum "$OUT/G17MusicCut.apk"
