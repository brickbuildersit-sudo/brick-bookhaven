#!/usr/bin/env python3
"""Exact source-only overlay for G12 diagnostic; no change to repo."""
from pathlib import Path
import hashlib,sys,shutil,subprocess
repo,out,cert=Path(sys.argv[1]),Path(sys.argv[2]),sys.argv[3]
assert len(cert)==64 and all(c in '0123456789abcdef' for c in cert)
base=repo/'android-build/src/org/brick/bookhaven/r13'
pins={
'NativeSpeechController.java':'4ac073877100a11b4ed38f0c958578a08aa4b51a',
'RoomMusicController.java':'80ca9315a7aa24bada9586cc1d6648e7e9bb9bf9',
'AndroidRoomMusic.java':'3c89fa87b52cf7f9ccc41e3c11164946d26805f4',
'PrivateUpdateClient.java':'0089c1867274f7c5d2313b33ba89c89041d91f0c',
'OriginalDriveClient.java':'089b497c0cad282045f76107628bc1c02f3b627a',
'UpdateController.java':'840c3a4845b2375a10d860d994baf62bfa186f5e',
'UpdateVault.java':'a03a86de7dd8c0bf48e6f25aa7f99f2e542f78bf',
'UpdateReturnActivity.java':'525dfb171b95725a8fad3a5fd5e27869d9b36a8b',
'UpdateCompletionBus.java':'26a78bf7b4bf2101831d19cd2780c32abd1b8679',
'UpdateReturnPolicy.java':'cc5a8cc0a32f32f5e15eb6fa1e9404525b4d207d',
'UpdateFinishedReceiver.java':'f4b4b3722cc7762f3ce1022f77fcb474bce43fa0',
'WavValidator.java':'51f08fd506d917a1a2bc9fe4df2b464a1fc48654'}
overlay_pins={
'labs/native-durable-media/game-vertical/stage-foreground-speech.py':'75f5cea6e768d2881026d52064c5442889fe3fe1',
'android-build/lab/g17-real-adapter/typed-stage.py':'105b1de571361c3414934779104c83b863173551',
'android-build/lab/g17-real-adapter/src/ForegroundSpeechDispatch.java':'e1bda5f45e77a3bfea0e0680ebb621a25070e815',
'android-build/lab/g17-real-adapter/src/SecureEventSchema.java':'04a74d047ee93c046b9746cbf829ea586e55e47f',
'labs/native-durable-media/game-vertical/ForegroundGameCapabilities.java':'53ebe065f9e1aee204f2996a91648e29c6c028f0'}
for name,expected in overlay_pins.items():
 b=(repo/name).read_bytes();assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==expected,name
out.mkdir(parents=True,exist_ok=False)
for name,expected in pins.items():
 f=base/name;b=f.read_bytes();assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==expected,name
 shutil.copy2(f,out/name)
subprocess.run([sys.executable,str(repo/'labs/native-durable-media/game-vertical/stage-foreground-speech.py'),str(repo),str(out)],check=True)
def change(name,edits):
 p=out/name;s=p.read_text()
 for old,new in edits:
  assert s.count(old)==1,(name,old);s=s.replace(old,new)
 p.write_text(s,newline='\n')
# Observe the actual gain immediately after native MediaPlayer.setVolume, no fake playback or changed ramps.
change('AndroidRoomMusic.java',[
 ('private NativePlayer fading;','private NativePlayer fading;\n    volatile float probeGain;'),
 ('private static final class NativePlayer','private final class NativePlayer'),
 ('mp.setVolume(gain,gain);current=gain;','mp.setVolume(gain,gain);current=gain;probeGain=gain;'),
 ('public void release(){mp.release();}','public void release(){mp.release();probeGain=0;}')])
change('PrivateUpdateClient.java',[
 ('PKG="org.brick.bookhaven"','PKG="org.brick.bookhaven.g12portprobe"'),
 ('40cc0c167ed2cad09fc87b4b1ee5b81edefc0704e2d6950fbf74daf96e84ca39',cert),
 ('(HttpsURLConnection)new URL(OriginalDriveClient.ORIGIN+path).openConnection()','FixtureUpdateTransport.open(method,path,token)')])
change('OriginalDriveClient.java',[
 ('this(OriginalDriveClient::https,(path,cookie,range)->https("GET",path,cookie,null,range));','this(FixtureUpdateTransport::request,FixtureUpdateTransport::range);')])
f=out/'OriginalDriveClient.java';s=f.read_text();a=s.index('    private static Response https(String method,String path,String cookie,byte[] body,String range)throws IOException{');b=s.index('    static String validCookie(',a);s=s[:a]+'''    private static Response https(String method,String path,String cookie,byte[] body,String range)throws IOException{
        throw new IOException("NETWORK_DISABLED_IN_FIXTURE");
    }
'''+s[b:];f.write_text(s,newline='\n')
# Return targets are never accessible in zero-installer-permission test; compile against the diagnostic launcher only.
for name in ('UpdateReturnActivity.java','UpdateFinishedReceiver.java'):
 change(name,[('MainActivity.class','G12ProbeActivity.class')])
assert 'url.openConnection()' not in (out/'OriginalDriveClient.java').read_text()
assert '.openConnection()' not in (out/'PrivateUpdateClient.java').read_text()
for name in ('FixtureUpdateTransport.java','G12ProbeActivity.java'):
 shutil.copy2(Path(__file__).with_name(name),out/name)
print('Exact native source pins PASS; only synthetic staged transport and gain observation')
