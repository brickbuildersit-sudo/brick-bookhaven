#!/usr/bin/env python3
"""Stage equivalent isolated actual baseline/candidate product shells. No app/repo writes.
Both exact revisions are exported source-only with generated fixtures and no INTERNET."""
import hashlib,json,pathlib,shutil,subprocess,sys
ROOT=pathlib.Path(sys.argv[1]).resolve();OUT=pathlib.Path(sys.argv[2]).resolve();STAGED=pathlib.Path(sys.argv[3]).resolve();MANIFEST=pathlib.Path(sys.argv[4]).resolve();REV=sys.argv[5];ARM='current';CURRENT=REV;PKG='org.brick.bookhaven.g12currentlab'
assert not OUT.exists() and len(REV)==40
P=OUT/'assets/prototype';J=OUT/'src/org/brick/bookhaven/r13';P.mkdir(parents=True);J.mkdir(parents=True)
def git(*args):return subprocess.check_output(['git','-C',str(ROOT),*args])
def read(rev,path):return git('show',rev+':'+path)
def blob(data):return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
def write(p,data):p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data)
def edit(p,old,new):
 s=p.read_text();assert s.count(old)==1,(p,old[:80]);p.write_text(s.replace(old,new),newline='\n')
def cut(p,start,end,new):
 s=p.read_text();assert s.count(start)==1 and s.count(end)==1,(p,start,end);a=s.index(start);b=s.index(end,a+len(start));p.write_text(s[:a]+new+'\n'+s[b:],newline='\n')
assert git('rev-parse',REV+'^{commit}').decode().strip()==REV
m=json.loads(MANIFEST.read_text());assert m['revision']==REV and isinstance(m['files'],dict)
pins={}
# Current exact source base and complete frozen overlay SHA pins, not old candidate.
for name in git('ls-tree','-r','--name-only',REV,'prototype').decode().splitlines():
 q=pathlib.PurePosixPath(name)
 if name.startswith('prototype/') and (len(q.parts)==2 and q.suffix in {'.mjs','.css','.html','.json'} or name.startswith('prototype/vendor/page-flip/')):
  data=read(REV,name);pins[name]=blob(data);write(P/pathlib.Path(*q.parts[1:]),data)
actual={str(f.relative_to(STAGED)):hashlib.sha256(f.read_bytes()).hexdigest() for f in STAGED.rglob('*') if f.is_file() and not f.is_symlink()}
assert actual==m['files'], 'overlay not exact frozen manifest'
for n,sha in actual.items():
 q=pathlib.PurePosixPath(n);assert '..' not in q.parts and not q.is_absolute()
 if n.startswith('src/org/brick/bookhaven/r13/') and q.suffix=='.java' and len(q.parts)==6:dest=J/q.name
 elif n.startswith('prototype/') and len(q.parts)==2 and q.suffix in {'.mjs','.css','.html','.json'}:dest=P/q.name
 elif n.startswith('prototype/vendor/page-flip/'):dest=P/pathlib.Path(*q.parts[1:])
 else:raise AssertionError('unexpected frozen source path '+n)
 data=(STAGED/n).read_bytes();assert hashlib.sha256(data).hexdigest()==sha;pins['overlay/'+n]=blob(data);write(dest,data)
# Enforce supplied cumulative channel surface; no legacy bridge fallback in final stage.
host=(J/'MainActivity.java').read_text()
for channel in ('SecureDriveCatalogChannel','SecureDriveTransferChannel','SecureSpeechChannel','SecureRoomMusicChannel','SecureUpdateChannel'):assert channel in host
legacy_registrations=host.count('addJavascriptInterface(')
# Report residual exact staged registrations; G17 retirement remains a separate gate.
# Shared synthetic fixture data (only original geometry, no private people/rooms/books/music).
tools=OUT/'fixture-tools';tools.mkdir()
for n,s in [('FixtureDriveTransport.java','android-build/lab/g17-real-adapter/src/FixtureDriveTransport.java'),('FixtureUpdateTransport.java','labs/android-g12-ports-ci/FixtureUpdateTransport.java'),('fixture-cbz.py','android-build/lab/g17-real-adapter/fixture-cbz.py')]:
 data=read(CURRENT,s);pins['fixture/'+n]=blob(data);write(tools/n,data)
for f in tools.glob('*.java'):shutil.copy2(f,J/f.name)
fixture_java=J/'FixtureDriveTransport.java'
edit(fixture_java,'static final String GOOD="fixture-good-cbz",BAD=', 'static final String GOOD2="fixture-good2-cbz",UNSUPPORTED="fixture-unsupported",GOOD2_TITLE="G12 Segundo comic",UNSUPPORTED_TITLE="G12 No compatible",GOOD="fixture-good-cbz",BAD=')
edit(fixture_java,'return GOOD.equals(id)||BAD.equals(id)||SLOW.equals(id);','return GOOD.equals(id)||GOOD2.equals(id)||BAD.equals(id)||SLOW.equals(id);')
edit(fixture_java,'+book(SLOW,SLOW_TITLE)+', '+book(SLOW,SLOW_TITLE)+","+book(GOOD2,GOOD2_TITLE)+","+book(UNSUPPORTED,UNSUPPORTED_TITLE).replace("\\\"importable\\\":true","\\\"importable\\\":false")+')

fixture=OUT/'assets/fixtures/g12.cbz';fixture.parent.mkdir(parents=True)
# Use exact synthetic generated fixture; zlib versions can otherwise vary archive bytes.
write(fixture,read(CURRENT,'labs/android-g12-integrated-ci/g12-fixture.cbz'))
assert hashlib.sha256(fixture.read_bytes()).hexdigest()=='1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1'
pins['fixture/g12.cbz']=blob(fixture.read_bytes())
# App storage path never gets real source; local file supplied by runner to synthetic SAF choosing Downloads.
local=OUT/'synthetic-local-g12.txt'
local.write_text('G12 synthetic reading fixture\n\n'+'The original synthetic book has three short paragraphs. The library keeps the pages in order and the reader can change the display. This test passage contains only ordinary invented English text.\n\n'*5,encoding='utf-8')
(OUT/'assets/motion-assets').mkdir();(OUT/'assets/motion-assets/flow-manifest.json').write_text('{"schema":1,"clips":{}}')
cab=OUT/'assets/assets/r24';cab.mkdir(parents=True)
(cab/'asset-manifest.json').write_text(json.dumps({'schema':1,'cabinet':{'width':904,'height':1482,'carcass':'assets/cabinet/synthetic-carcass.png','doorLeft':{'file':'assets/cabinet/synthetic-left.png','closedRect':[60,180,392,960],'pivotInDoorNormalized':[0,0.5],'swingDeg':-105},'doorRight':{'file':'assets/cabinet/synthetic-right.png','closedRect':[452,180,392,960],'pivotInDoorNormalized':[1,0.5],'swingDeg':105},'shelfOpenings':[{'rect':[80,y,744,300],'baseY':y+300} for y in (200,520,840)]}}))
music=OUT/'assets/assets/music';music.mkdir()
for n,sha in [('herbs.ogg','4269b7d1864efca20281250ea7955e262ddc685c9a7602887a14b0d4930a6867'),('snow-queen.ogg','32df0f83333ab8093c8c6f4e6f1d8cc675cdafb7639451f3232c88d920d14c58')]:
 data=read(CURRENT,'labs/android-g12-ports-ci/fixtures/'+n);assert hashlib.sha256(data).hexdigest()==sha;write(music/n,data)
# Candidate/baseline both use existing synthetic in-process fixture transports and actual client contracts.
host=J/'MainActivity.java';drive=J/'NativeDriveController.java'
edit(drive,'private final OriginalDriveClient originalDrive=new OriginalDriveClient();','private OriginalDriveClient originalDrive;')
init='''try(java.io.InputStream in=CTX.getAssets().open("fixtures/g12.cbz");java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()){
            OriginalDriveClient.copyBounded(in,out,2*1024*1024);originalDrive=new FixtureDriveTransport(out.toByteArray()).client();
        }catch(java.io.IOException e){throw new IllegalStateException("FIXTURE_UNAVAILABLE",e);}'''
edit(drive,'this.activity=activity;this.trusted=trusted;this.bridgeTrusted=bridgeTrusted;this.emit=emit;','this.activity=activity;this.trusted=trusted;this.bridgeTrusted=bridgeTrusted;this.emit=emit;\n        '+init.replace('CTX','activity'))
# Synthetic-only immutable launch enum. Product checks remain unchanged; no real radio/space inference.
shutil.copy2(pathlib.Path(__file__).with_name('FixtureConstraints.java'),J/'FixtureConstraints.java')
edit(drive,'private OriginalDriveClient originalDrive;','private OriginalDriveClient originalDrive;\n    private final FixtureConstraints fixtureConstraints;')
edit(drive,'this.activity=activity;this.trusted=trusted;this.bridgeTrusted=bridgeTrusted;this.emit=emit;','this.activity=activity;this.trusted=trusted;this.bridgeTrusted=bridgeTrusted;this.emit=emit;fixtureConstraints=new FixtureConstraints(activity.getIntent().getStringExtra("g12_constraint"));')
cut(drive,'    private String networkState(){','    private boolean wifiStillAvailable(',"""    private String networkState(){return fixtureConstraints.network();}
    private android.net.Network wifiDownloadNetwork(boolean enabled)throws java.io.IOException{if(!fixtureConstraints.available()||enabled&&!fixtureConstraints.wifi())throw new java.io.IOException("FIXTURE_CONSTRAINT");return null;}""")
# Keep original transfer/session/cancellation policy; only synthetic network and free space source differs.
cut(drive,'    private boolean wifiStillAvailable(android.net.Network network){','    private ', '    private boolean wifiStillAvailable(android.net.Network network){return fixtureConstraints.available();}') if False else None
old=drive.read_text();assert old.count('activity.getCacheDir().getUsableSpace()')>=2;drive.write_text(old.replace('activity.getCacheDir().getUsableSpace()','fixtureConstraints.bytes()'))
# Default original client is used only for update enrollment. No socket opener remains.
d=J/'OriginalDriveClient.java';edit(d,'this(OriginalDriveClient::https,(path,cookie,range)->https("GET",path,cookie,null,range));','this(FixtureUpdateTransport::request,FixtureUpdateTransport::range);')
cut(d,'    private static Response https(String method,String path,String cookie,byte[] body,String range)throws IOException{','    static String validCookie(','''    private static Response https(String method,String path,String cookie,byte[] body,String range)throws IOException{
        throw new IOException("NETWORK_DISABLED_IN_FIXTURE");
    }''')
# Product update controller uses same signed fixture archive B and native states. No installer permission.
edit(host,'super.onCreate(state);','super.onCreate(state);\n        FixtureUpdateTransport.init(this);String fixtureMode=getIntent().getStringExtra(\"g12_update\");if(fixtureMode==null)throw new IllegalArgumentException(\"FIXTURE_UPDATE_REQUIRED\");FixtureUpdateTransport.mode=FixtureUpdateTransport.Mode.valueOf(fixtureMode);')
d=J/'PrivateUpdateClient.java';edit(d,'PKG="org.brick.bookhaven"','PKG="'+PKG+'"')
edit(d,'40cc0c167ed2cad09fc87b4b1ee5b81edefc0704e2d6950fbf74daf96e84ca39','@@TEST_SIGNER@@')
edit(d,'(HttpsURLConnection)new URL(OriginalDriveClient.ORIGIN+path).openConnection()','FixtureUpdateTransport.open(method,path,token)')
# No user artwork; synthetic fallback geometry identical between baseline and candidate.
r=J/'OfflineRequestRouter.java'
edit(r,'String rel = path.substring(1);','''String rel = path.substring(1);
        if(rel.startsWith("assets/")&&rel.matches(".*\\\\.(png|webp|svg)")){
            boolean scenery=rel.contains("backgrounds/")||rel.contains("room-clean-candidate"),cabinet=rel.contains("/cabinet/");
            int w=scenery?1448:cabinet?900:200,h=scenery?1086:cabinet?1300:240;
            String svg="<svg xmlns=\\"http://www.w3.org/2000/svg\\" width=\\""+w+"\\" height=\\""+h+"\\"><rect width=\\"100%\\" height=\\"100%\\" fill=\\"#784a38\\"/><circle cx=\\""+w/2+"\\" cy=\\""+h/2+"\\" r=\\"30\\" fill=\\"#b88375\\"/></svg>";
            return new WebResourceResponse("image/svg+xml","UTF-8",200,"OK",new java.util.HashMap<>(),new java.io.ByteArrayInputStream(svg.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        }''')
# Observe actual native gains and callbacks, never test text, IDs, voice names, or credentials in logs.
edit(J/'AndroidRoomMusic.java','mp.setVolume(gain,gain);current=gain;','mp.setVolume(gain,gain);current=gain;android.util.Log.i("BH_G12_FLOW","gain="+gain);')
sp=J/'NativeSpeechController.java'
edit(sp,'private void notifySpeech(String id,String event) {','private void notifySpeech(String id,String event) {\n        if("start".equals(event)||"end".equals(event)||"error".equals(event))android.util.Log.i("BH_G12_FLOW","speech="+event);')
edit(J/'UpdateController.java','snapshot=j;activity.runOnUiThread','snapshot=j;android.util.Log.i("BH_G12_FLOW","update="+state);activity.runOnUiThread')
assert '.openConnection()' not in (J/'PrivateUpdateClient.java').read_text()
assert 'url.openConnection()' not in (J/'OriginalDriveClient.java').read_text()
# Manifest excludes INTERNET and installer, and does not expose real data. Normal FGS/NetworkState support actual audio session.
manifest=f'''<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="{PKG}" android:versionCode="7001" android:versionName="0.1.0">
<uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35"/>
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE"/>
<uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK"/>
<queries><intent><action android:name="android.intent.action.TTS_SERVICE"/></intent></queries>
<application android:label="G12 synthetic {ARM}" android:allowBackup="false" android:usesCleartextTraffic="false" android:theme="@android:style/Theme.Material.NoActionBar">
<service android:name="org.brick.bookhaven.r13.ReaderService" android:exported="false" android:foregroundServiceType="mediaPlayback"/>
<activity android:name="org.brick.bookhaven.r13.MainActivity" android:exported="true" android:screenOrientation="portrait" android:configChanges="keyboardHidden|orientation|screenSize|uiMode"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity>
</application></manifest>'''
(OUT/'AndroidManifest.xml').write_text(manifest)
(OUT/'SOURCE-PINS.json').write_text(json.dumps({'revision':REV,'arm':ARM,'package':PKG,'files':pins,'overlay_manifest_sha256':hashlib.sha256(MANIFEST.read_bytes()).hexdigest(),'legacy_registrations':legacy_registrations},sort_keys=True,indent=2))
print('STAGED '+ARM+' source pins '+str(len(pins)))
