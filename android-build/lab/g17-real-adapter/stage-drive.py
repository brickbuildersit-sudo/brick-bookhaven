#!/usr/bin/env python3
"""Create permissions-free G12 fixture transport in staged sources only, never production."""
import pathlib,sys,hashlib,subprocess,shutil
here=pathlib.Path(__file__).resolve().parent
src,out=map(pathlib.Path,sys.argv[1:3])
# Game overlay was hash checked by stage-game.py; async changes have independent anchors below.
dest=out/'assets/prototype'
shutil.copy2(here/'assets/prototype/drive-game-bootstrap.mjs',dest/'game-secure-bootstrap.mjs')
vendor=pathlib.Path(sys.argv[3])/'fflate'
for name,expected in [('index.mjs','5b481cfde32ce03ade6f88e8be3561ffacb56962ae4451da4506b0ed3a6c378c'),('LICENSE','0a1df3a083d0c010560aa342e87959c8c1070e6fd54545741f083f22d0c8b551')]:
 if hashlib.sha256((vendor/name).read_bytes()).hexdigest()!=expected:raise SystemExit('Pinned fflate mismatch: '+name)
 (dest/'vendor/fflate').mkdir(parents=True,exist_ok=True);shutil.copy2(vendor/name,dest/'vendor/fflate'/name)
subprocess.run([sys.executable,str(here/'fixture-cbz.py'),str(out/'assets/fixtures/g12.cbz')],check=True)
subprocess.run([sys.executable,str(here/'async-drive-stage.py'),str(src),str(dest)],check=True)
if len(sys.argv)==4:raise SystemExit(0)
native=pathlib.Path(sys.argv[4])
def patch(name,changes):
 p=native/name;s=p.read_text()
 for a,b in changes:
  if s.count(a)!=1:raise SystemExit('Native fixture anchor mismatch '+name+': '+a[:80])
  s=s.replace(a,b)
 p.write_text(s)
def cut(s,start,end,replacement):
 i=s.index(start);j=s.index(end,i+len(start));return s[:i]+replacement+'\n'+s[j:]
# NativeDriveController typed-stage already verified exact blob before callback adaptation.
patch('NativeDriveController.java',[
 ('this.activity=activity;this.trusted=trusted;this.bridgeTrusted=bridgeTrusted;this.emit=emit;',
  '''this.activity=activity;this.trusted=trusted;this.bridgeTrusted=bridgeTrusted;this.emit=emit;
        if(!"org.brick.bookhaven.labsecure6".equals(activity.getPackageName()))throw new IllegalStateException("FIXTURE_PACKAGE");
        try(InputStream in=activity.getAssets().open("fixtures/g12.cbz");java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()){
            OriginalDriveClient.copyBounded(in,out,2*1024*1024);originalDrive=new FixtureDriveTransport(out.toByteArray()).client();
        }catch(IOException failure){throw new IllegalStateException("FIXTURE_UNAVAILABLE",failure);}'''),
 ('import java.io.IOException;','import java.io.IOException;\nimport java.io.InputStream;'),
 ('private final OriginalDriveClient originalDrive=new OriginalDriveClient();','private final OriginalDriveClient originalDrive;'),
 ('field.setHint("Clave original de Bookhaven");','field.setHint("Solo clave sintetica de laboratorio");'),
 ('.setTitle("Conectar biblioteca original")','.setTitle("Conectar biblioteca sintetica G12")'),
 ('.setMessage("Introduce tu clave existente. Se envía únicamente al servidor original de Bookhaven mediante HTTPS. No se guarda ni se comparte con la interfaz.")',
  '.setMessage("Sin Internet. Usa únicamente G12-synthetic-only. Se verifica mediante el cliente real y un transporte local sintético.")')
])
p=native/'NativeDriveController.java';s=p.read_text()
s=cut(s,'    private String networkState(){','    private boolean wifiStillAvailable(','''    // Compatibility enum for the in-process offline fixture only; NOT actual Wi-Fi measurement.
    private String networkState(){return "wifi";}
    private android.net.Network wifiDownloadNetwork(boolean enabled)throws IOException{return null;}''')
p.write_text(s)
# Exact OriginalDriveClient source; remove even accidental real HTTPS path in this staged lab.
p=native/'OriginalDriveClient.java';raw=p.read_bytes()
if hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()!='089b497c0cad282045f76107628bc1c02f3b627a':raise SystemExit('OriginalDriveClient drift')
s=raw.decode();s=cut(s,'    private static Response https(String method,String path,String cookie,byte[] body,String range)throws IOException{','    static String validCookie(','''    private static Response https(String method,String path,String cookie,byte[] body,String range)throws IOException{
        throw new IOException("FIXTURE_NETWORK_DISABLED");
    }''')
p.write_text(s)
# Product now owns the checked private stream and token lifetime. Do not inject
# an older generation-only wrapper or allow a stage to restore it silently.
router=(native/'OfflineRequestRouter.java').read_text()
if router.count('grant.open(generation,isDestroyed)')!=1 or router.count('RevocableDriveStream.wrap(new ByteArrayInputStream(range.bytes),current,()->{})')!=1:
 raise SystemExit('Revocable native stream anchors')
grant=(native/'DriveReadGrant.java').read_bytes()
if hashlib.sha1(b'blob '+str(len(grant)).encode()+b'\0'+grant).hexdigest()!='c85f5adb6a25b8adeee772b6f3449807f7225b6f':raise SystemExit('Revocable native stream source mismatch')
# MainActivity exact source already checked by stage.py. Gate fixture permissions by exact package.
patch('MainActivity.java',[('new UpdateBridge(()->trustedBridgeCall()?updates:null),false));','new UpdateBridge(()->trustedBridgeCall()?updates:null),"org.brick.bookhaven.labsecure6".equals(getPackageName())));')])
