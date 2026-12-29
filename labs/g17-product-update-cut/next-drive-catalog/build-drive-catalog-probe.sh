#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
: "${SOURCE_ROOT:?}" "${ANDROID_JAR:?}" "${ECJ_JAR:?}" "${BUILD_TOOLS:?}" "${DEPS_CACHE:?}" "${LAB_OUT:?}"
test ! -e "$LAB_OUT";mkdir -p "$LAB_OUT";OUT="$(cd "$LAB_OUT"&&pwd)"
python "$HERE/../stage-update-cut.py" "$SOURCE_ROOT" "$OUT/update"
python "$HERE/../next-speech/stage-speech-cut.py" "$OUT/update" "$SOURCE_ROOT" "$OUT/speech"
python "$HERE/../next-room-music/stage-room-music.py" "$OUT/speech" "$SOURCE_ROOT" "$OUT/music"
python "$HERE/../next-position-retire/stage-position-retire.py" "$OUT/music" "$OUT/position"
python "$HERE/stage-drive-catalog.py" "$OUT/position" "$SOURCE_ROOT" "$OUT/drive"
mkdir -p "$OUT"/{src,assets/prototype,deps,jars,res,gen,classes,dex,product-classes}
cp "$OUT/drive/prototype/"{original-catalog-r49,drive-catalog-port,drive-catalog-event-schema}.mjs "$OUT/assets/prototype/"
cp "$SOURCE_ROOT/prototype/"{rar-signature,library-catalog-r49,book-formats}.mjs "$OUT/assets/prototype/"
cp "$HERE/fixture/"*.html "$HERE/fixture/"*.mjs "$OUT/assets/prototype/"
echo "3df86d10346625c29394b76a764b73ff24c98ebe49d6bb3a0a35904050cbe1c5  $SOURCE_ROOT/android-build/lab/g17-real-adapter/fixture-cbz.py" | sha256sum -c -
python "$SOURCE_ROOT/android-build/lab/g17-real-adapter/fixture-cbz.py" "$OUT/assets/fixtures/g17.cbz"
python - "$OUT/assets/prototype/fixture.mjs" "$OUT/assets/fixtures/g17.cbz" <<'PYHASH'
import pathlib,sys,hashlib
p=pathlib.Path(sys.argv[1]);s=p.read_text();assert s.count('FIXTURE_HASH')==1;p.write_text(s.replace('FIXTURE_HASH',hashlib.sha256(pathlib.Path(sys.argv[2]).read_bytes()).hexdigest()))
PYHASH
N="$OUT/drive/src/org/brick/bookhaven/r13"
cp "$HERE/fixture/DriveCatalogProbeActivity.java" "$HERE/fixture/FixtureBridgeTrust.java" "$N/"{SecureUpdateChannel,ProductUpdateProtocol,SecureDriveCatalogChannel,ProductDriveCatalogProtocol,DriveNativeEventSchema,NativeDriveController,OriginalDriveClient,OfflineRequestRouter,WebAssetPolicy,DriveReadGrant,PreviewRange}.java "$OUT/src/"
echo "b738700329fe276ad2aa17310822d6f411a8fc3132847908b96d3ebbdf5c51cb  $SOURCE_ROOT/android-build/lab/g17-real-adapter/src/FixtureDriveTransport.java" | sha256sum -c -
cp "$SOURCE_ROOT/android-build/lab/g17-real-adapter/src/FixtureDriveTransport.java" "$OUT/src/"
# All production-provider socket paths disabled only in synthetic probe. Real native dialog/controller, fixture client transport.
python - "$OUT/src" <<'PYFIX'
from pathlib import Path
import sys
root=Path(sys.argv[1]);p=root/'NativeDriveController.java';s=p.read_text()
def one(a,b):
 global s
 assert s.count(a)==1,a[:100];s=s.replace(a,b)
one('private final OriginalDriveClient originalDrive=new OriginalDriveClient();','private final OriginalDriveClient originalDrive;')
one('this.activity=activity;this.trusted=trusted;this.bridgeTrusted=bridgeTrusted;this.emit=emit;',"""this.activity=activity;this.trusted=trusted;this.bridgeTrusted=bridgeTrusted;this.emit=emit;
        try(java.io.InputStream in=activity.getAssets().open("fixtures/g17.cbz");java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()){
            OriginalDriveClient.copyBounded(in,out,2*1024*1024);originalDrive=new FixtureDriveTransport(out.toByteArray()).client();
        }catch(java.io.IOException e){throw new IllegalStateException("FIXTURE_UNAVAILABLE",e);}""")
a=s.index('    private String networkState(){');b=s.index('    private boolean wifiStillAvailable(',a);s=s[:a]+'    private String networkState(){return "wifi";}\n    private android.net.Network wifiDownloadNetwork(boolean enabled)throws IOException{return null;}\n'+s[b:]
a=s.index('    private void bindDownloadNetwork(');b=s.index('    private final Map<String,PreviewRange>',a);s=s[:a]+'    private void bindDownloadNetwork(android.net.Network n){}\n'+s[b:]
# Fixed lifecycle enums in fixture copy only; never credential/text, IDs or provider metadata.
one('dialog.show();if(dialog.getWindow()!=null)', 'dialog.show();android.util.Log.i("BH_G17_DRIVE","PROMPT_SHOWN");if(dialog.getWindow()!=null)')
one('submitted[0]=true;', 'submitted[0]=true;android.util.Log.i("BH_G17_DRIVE","PROMPT_POSITIVE");')
one('if(destroyed||promptGeneration!=driveGeneration||!trusted.getAsBoolean()){Arrays.fill(password,\'\\0\');return;}', 'if(destroyed||promptGeneration!=driveGeneration||!trusted.getAsBoolean()){android.util.Log.i("BH_G17_DRIVE","PROMPT_STALE_DENY");Arrays.fill(password,\'\\0\');return;}')
one('if(password.length<12||password.length>256){Arrays.fill(password,\'\\0\');', 'if(password.length<12||password.length>256){android.util.Log.i("BH_G17_DRIVE","PROMPT_LENGTH_DENY");Arrays.fill(password,\'\\0\');')
one('originalDrive.login(password);','android.util.Log.i("BH_G17_DRIVE","PROMPT_LOGIN_START");originalDrive.login(password);android.util.Log.i("BH_G17_DRIVE","PROMPT_LOGIN_OK");')
one('catch(Exception e){originalDrive.clear();driveError(generation,e);}', 'catch(Exception e){android.util.Log.i("BH_G17_DRIVE","PROMPT_LOGIN_ERROR");originalDrive.clear();driveError(generation,e);}')
one('dialog.setOnDismissListener(d->{field.getText().clear();', 'dialog.setOnDismissListener(d->{android.util.Log.i("BH_G17_DRIVE",submitted[0]?"PROMPT_DISMISS_SUBMITTED":"PROMPT_DISMISS_CANCEL");field.getText().clear();')
one('emit.accept(data);','if(state.matches("connecting|connected|disconnected|error|catalogV2|catalogLegacy|importing|importReady|previewReady|previewError|rangeReady"))android.util.Log.i("BH_G17_DRIVE","NATIVE_EVENT_"+state);emit.accept(data);')
p.write_text(s)
p=root/'SecureDriveCatalogChannel.java';s=p.read_text();a='if(active()&&s.getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=262144)p.postMessage(s);';assert s.count(a)==1;s=s.replace(a,'if(active()&&s.getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=262144){p.postMessage(s);JSONObject d=j.optJSONObject("event");if(d!=null){String state=d.optString("state");if(state.matches("connecting|connected|disconnected|error|catalogV2|catalogLegacy|importing|importReady|previewReady|previewError|rangeReady"))audit("POST_EVENT_"+state);}}');p.write_text(s)
p=root/'OriginalDriveClient.java';s=p.read_text();a=s.index('    private static Response https(String method,String path,String cookie,byte[] body,String range)throws IOException{');b=s.index('    static String validCookie(',a);s=s[:a]+'    private static Response https(String method,String path,String cookie,byte[] body,String range)throws IOException{throw new IOException("NETWORK_DISABLED_IN_FIXTURE");}\n'+s[b:];assert '.openConnection(' not in s;p.write_text(s)
p=root/'FixtureDriveTransport.java';s=p.read_text();s=s.replace('    private String cookie;','    private String cookie;private int rootCalls;');a='if(root.equals(path))data=';assert s.count(a)==1;s=s.replace(a,'if(root.equals(path)&&++rootCalls>1)try{Thread.sleep(650);}catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException("FIXTURE_INTERRUPTED",e);}\n        if(root.equals(path))data=');p.write_text(s)
PYFIX
cp "$DEPS_CACHE/"*.jar "$DEPS_CACHE/"*.aar "$DEPS_CACHE/"*.pom "$OUT/deps/"
python "$SOURCE_ROOT/android-build/lab/g17-webkit/fetch-deps.py" "$OUT/deps"
for a in "$OUT"/deps/*.aar;do n=$(basename "$a" .aar);unzip -p "$a" classes.jar > "$OUT/jars/$n.jar";mkdir "$OUT/res/$n";unzip -qo "$a" 'res/*' -d "$OUT/res/$n" || true;if [ -d "$OUT/res/$n/res" ];then "$BUILD_TOOLS/aapt2" compile --dir "$OUT/res/$n/res" -o "$OUT/$n.flat.zip";fi;done
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$HERE/fixture/AndroidManifest.xml" -A "$OUT/assets" --java "$OUT/gen" --extra-packages androidx.core --auto-add-overlay -o "$OUT/undexed.apk" "$OUT"/*.flat.zip
CP="$ANDROID_JAR:$(find "$OUT/jars" "$OUT/deps" -name '*.jar' -printf '%p:')"
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$CP" -d "$OUT/classes" $(find "$OUT/src" "$OUT/gen" -name '*.java')
(cd "$OUT/classes";zip -qr "$OUT/probe.jar" .)
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$CP" -d "$OUT/product-classes" $(find "$OUT/drive/src" -name '*.java')
java -jar "$ECJ_JAR" -8 -proc:none -nowarn -cp "$OUT/classes" -d "$OUT/classes" "$HERE/ProductDriveCatalogProtocolTest.java" "$HERE/FixtureBridgeTrustTest.java"
java -cp "$OUT/classes" org.brick.bookhaven.r13.ProductDriveCatalogProtocolTest
java -cp "$OUT/classes" org.brick.bookhaven.r13.FixtureBridgeTrustTest
node "$HERE/drive-catalog-event-schema.test.mjs"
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
keytool -genkeypair -storetype PKCS12 -keystore "$OUT/disposable.p12" -alias test-only -storepass synthetic-lab-only -keypass synthetic-lab-only -dname 'CN=Disposable G17 Drive Catalog Cut' -keyalg RSA -keysize 2048 -validity 10 >/dev/null 2>&1
"$BUILD_TOOLS/apksigner" sign --ks "$OUT/disposable.p12" --ks-pass pass:synthetic-lab-only --out "$OUT/G17DriveCatalog.apk" "$OUT/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$OUT/G17DriveCatalog.apk" > "$OUT/signature.txt"
"$BUILD_TOOLS/zipalign" -c -p 4 "$OUT/G17DriveCatalog.apk"
test "$("$BUILD_TOOLS/aapt2" dump permissions "$OUT/G17DriveCatalog.apk")" = "package: org.brick.bookhaven.g17drivecatalog"
sha256sum "$OUT/G17DriveCatalog.apk"
