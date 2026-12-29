// Separate synthetic Drive + historical-derived profile. Retail unchanged.
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
function patch(file,changes){let s=readFileSync(file,'utf8');for(const [a,b] of changes){if(s.split(a).length!==2)throw Error('Native Drive preimage '+file+' '+a.slice(0,80));s=s.replace(a,b);}writeFileSync(file,s);}
export function stageNativeDrive(root,out){
 const lab=join(root,'labs/native-durable-media/game-vertical'),target=join(out,'src/org/brick/bookhaven/r13'),logical=join(out,'src/lab/bookhaven/logical'),proto=join(out,'assets/prototype');
 const original=readFileSync(join(root,'android-build/src/org/brick/bookhaven/r13/OriginalDriveClient.java'),'utf8').replaceAll('\r\n','\n');
 if(createHash('sha1').update('blob '+Buffer.byteLength(original)+'\0').update(original).digest('hex')!=='089b497c0cad282045f76107628bc1c02f3b627a')throw Error('Original transport preimage');
 const start=original.indexOf('    private static Response https(String method,String path,String cookie,byte[] body,String range)throws IOException{'),end=original.indexOf('    static String validCookie(',start);
 if(start<0||end<start)throw Error('Network cut anchor');
 const loopback=process.env.BOOKHAVEN_NATIVE_LOOPBACK_TLS==='1';
 if(loopback){
  if(process.env.BOOKHAVEN_NATIVE_COMBINED!=='1'||process.env.BOOKHAVEN_SELECTED_VENDOR_STAGE!=='1')throw Error('Exact network lab profile');
  const ca=readFileSync(process.env.BOOKHAVEN_LOOPBACK_CA_DER);if(ca.length<400||ca.length>4096)throw Error('Invalid synthetic CA');
  // No default client may initiate real network I/O; require instance-owned scoped opener.
  const transport=original.replace('private static Response https(String method,String path,String cookie,byte[] body,String range)','static Response https(String method,String path,String cookie,byte[] body,String range)').replace('(opener==null?url.openConnection():opener.open(url))','(opener==null?denyNetwork():opener.open(url))').replace('    static String validCookie(','    private static java.net.URLConnection denyNetwork()throws IOException{throw new IOException("FIXTURE_NETWORK_DISABLED");}\n    static String validCookie(');
  if(!transport.includes('opener==null?denyNetwork():opener.open(url)'))throw Error('Loopback fail-closed anchor');
  writeFileSync(join(logical,'OriginalDriveClient.java'),transport.replace('package org.brick.bookhaven.r13;','package lab.bookhaven.logical;'));
  copyFileSync(join(lab,'LoopbackDriveTransport.java'),join(logical,'LoopbackDriveTransport.java'));
  writeFileSync(join(logical,'LoopbackCertificate.java'),'package lab.bookhaven.logical; final class LoopbackCertificate { static byte[] bytes(){ return android.util.Base64.decode("'+ca.toString('base64')+'",0); }}\n');
  writeFileSync(join(out,'synthetic-loopback-tls-enabled'),createHash('sha256').update(ca).digest('hex'));
 }else{
 writeFileSync(join(logical,'OriginalDriveClient.java'),(original.slice(0,start)+'    private static Response https(String method,String path,String cookie,byte[] body,String range)throws IOException{throw new IOException("FIXTURE_NETWORK_DISABLED");}\n'+original.slice(end)).replace('package org.brick.bookhaven.r13;','package lab.bookhaven.logical;'));
 }
 copyFileSync(join(lab,'NativeDriveFixture.java'),join(logical,'NativeDriveFixture.java'));
 if(loopback)patch(join(logical,'NativeDriveFixture.java'),[['client=new OriginalDriveClient(this::request,this::range);','client=new LoopbackDriveTransport(LoopbackCertificate.bytes()).client();']]);
 copyFileSync(join(lab,'native-drive-facade.mjs'),join(proto,'native-drive-facade.mjs'));
 patch(join(logical,'VerticalStoragePort.java'),[
  ['MAX_BOOKS=4,','MAX_BOOKS=5,'],
  ['private final Source source;', 'private final NativeDriveFixture drive; private final Source source;'],
  ['final String name,kind,hash,fingerprint;final int size;final SelectedRangeSession selected;','final String name,kind,hash,fingerprint;final int size;final SelectedRangeSession selected;final boolean remote;final byte[] downloaded;'],
  ['this.name=name;this.kind=kind;this.hash=raw;this.fingerprint=fingerprint;this.size=size;this.selected=selected;','this(name,kind,raw,fingerprint,size,selected,false,null);}\n        Fixture(String name,String kind,String raw,int size,boolean remote,byte[] downloaded){this(name,kind,raw,raw,size,null,remote,downloaded);}\n        Fixture(String name,String kind,String raw,String fingerprint,int size,SelectedRangeSession selected,boolean remote,byte[] downloaded){this.name=name;this.kind=kind;this.hash=raw;this.fingerprint=fingerprint;this.size=size;this.selected=selected;this.remote=remote;this.downloaded=downloaded;'],
  ['this.source=source;this.selection=selection;', 'this.source=source;try(InputStream in=source.open("new.txt")){ByteArrayOutputStream out=new ByteArrayOutputStream();OriginalDriveClient.copyBounded(in,out,128*1024);drive=new NativeDriveFixture(root,out.toByteArray());}this.selection=selection;'],
  ['return f.selected==null?source.open(f.name):f.selected.takeForIngest();','if(f.remote){require(f.downloaded!=null,"Remote download missing");return new ByteArrayInputStream(f.downloaded);}return f.selected==null?source.open(f.name):f.selected.takeForIngest();'],
  ['"sourceRepresentation","legacyDerivedHash");','"sourceRepresentation","legacyDerivedHash","driveId","driveVersion","collectionPath");\n        require(record.has("driveId")==f.remote&&record.has("driveVersion")==f.remote&&record.has("collectionPath")==f.remote,"Drive metadata ownership");if(f.remote)NativeDriveFixture.validateRecord(record);'],
  ['require(expected.equals(text(record.get("title"),200)),"Fixture title mismatch");','require((f.remote?"TXT Drive QA":expected).equals(text(record.get("title"),200)),"Fixture title mismatch");'],
  ['JSONObject record=projectedRecord(b);require(exactBook(b,book(record,f,b.page))','JSONObject record=projectedRecord(b);if(record.has("driveId"))f=new Fixture(f.name,f.kind,f.hash,f.size,true,null);require(exactBook(b,book(record,f,b.page))'],
  ['arity(a,1);Fixture f=inspect(text(a.get(0),16));admitSource(f);UUID token=tickets.issue(f);','arity(a,1);Fixture f=inspect(text(a.get(0),16));State pending=store.read();require(pending.mode==Mode.ACTIVE&&pending.pending.size()==1&&"new.txt".equals(f.name),"Only exact remote recovery");Book reserved=pending.pending.values().iterator().next();JSONObject record=projectedRecord(reserved);NativeDriveFixture.validateRecord(record);Ref ref=reserved.refs.get("source");require(ref.sha.equals(f.hash)&&ref.size==f.size,"Recovery source hash");f=new Fixture(f.name,f.kind,f.hash,f.size,true,drive.recover());UUID token=tickets.issue(f);'],
  ['case "librarySnapshot":arity(a,0);return snapshot();','case "librarySnapshot":arity(a,0);return snapshot();\n            case "libraryDriveConnect":arity(a,0);tickets.clear();return drive.connect();\n            case "libraryDrivePage":arity(a,2);return drive.page(text(a.get(0),128),text(a.get(1),128));\n            case "libraryDriveStart":arity(a,4);tickets.clear();State current=store.read();require(current.mode==Mode.ACTIVE&&current.pending.isEmpty(),"Authority unavailable");return drive.start(text(a.get(0),128),text(a.get(1),4),text(a.get(2),80),whole(a.get(3),MAX_BYTES),current.revision).toString();\n            case "libraryDrivePoll":arity(a,1);return drive.poll(uuid(a.get(0)));\n            case "libraryDriveCancel":arity(a,0);tickets.clear();drive.cancel();return JSONObject.NULL;\n            case "libraryDriveDisconnect":arity(a,0);tickets.clear();drive.disconnect();return JSONObject.NULL;\n            case "libraryDriveClaim":return driveClaim(a);'],
  ['    public RangeResponse range(', '    private JSONObject driveClaim(JSONArray a)throws IOException,JSONException{\n        arity(a,4);require(NativeDriveFixture.GOOD.equals(a.get(0))&&NativeDriveFixture.VERSION.equals(a.get(1)),"Drive identity");Fixture f=inspect("new.txt");require(f.hash.equals(a.get(2))&&f.size==whole(a.get(3),MAX_BYTES),"Drive source witness");State state=store.read();require(state.mode==Mode.ACTIVE&&state.pending.isEmpty()&&state.books.size()<MAX_BOOKS,"Drive authority unavailable");for(Book b:state.books.values())require(!b.refs.get("source").sha.equals(f.hash),"Duplicate Drive content");byte[] bytes=drive.take(state.revision);UUID token=tickets.issue(new Fixture(f.name,f.kind,f.hash,f.size,true,bytes));return new JSONObject().put("token",token.toString()).put("kind",f.kind).put("size",f.size).put("hash",f.hash);\n    }\n    public RangeResponse range('],
  ['require(!revoked,"Closed");if(CBR_PACK&&url!=null','require(!revoked,"Closed");if(url!=null&&url.startsWith("https://appassets.androidplatform.net/__native_drive/"))return drive.open(method,url,mainFrame,header,store.read().revision);if(CBR_PACK&&url!=null'],
  ['revoked=true;closeLargeSelection();largeWork.shutdownNow();session.revoke();','revoked=true;drive.close();closeLargeSelection();largeWork.shutdownNow();session.revoke();']
 ]);
 patch(join(target,'GameStorageOwner.java'),[
  ['"libraryLegacyFinish"));','"libraryLegacyFinish","libraryDriveConnect","libraryDrivePage","libraryDriveStart","libraryDrivePoll","libraryDriveCancel","libraryDriveDisconnect","libraryDriveClaim"));'],
  ['case "librarySnapshot":case "libraryStartSelection":return n==0;','case "librarySnapshot":case "libraryStartSelection":case "libraryDriveConnect":case "libraryDriveCancel":case "libraryDriveDisconnect":return n==0;\n            case "libraryDrivePage":return n==2;case "libraryDriveStart":case "libraryDriveClaim":return n==4;case "libraryDrivePoll":return n==1;']
 ]);
 patch(join(target,'NativeGameLabActivity.java'),[
  [process.env.BOOKHAVEN_NATIVE_COMBINED==='1'?'if(path.startsWith("/__native_book/")||path.startsWith("/__native_selected/")){':'if(path.startsWith("/__native_book/")){',process.env.BOOKHAVEN_NATIVE_COMBINED==='1'?'if(path.startsWith("/__native_book/")||path.startsWith("/__native_selected/")||path.startsWith("/__native_drive/")){':'if(path.startsWith("/__native_book/")||path.startsWith("/__native_drive/")){'],
  ['return new WebResourceResponse(res.mime,null,res.status,"Partial Content",res.headers,lease.body);','boolean remote=path.startsWith("/__native_drive/");return new WebResourceResponse(res.mime,null,remote?200:res.status,remote?"OK":"Partial Content",res.headers,lease.body);']
 ]);
 patch(join(proto,'game-native-authority.mjs'),[
  ['r.books.length<=4','r.books.length<=5'],
  ['x.prior.length<4','x.prior.length<5'],
  ["const hasCover=Object.hasOwn(b,'coverFront');","if(Object.hasOwn(b,'driveId'))require(b.driveId==='fixture-new-txt'&&b.driveVersion==='fixture-v1'&&b.format==='txt'&&b.title==='TXT Drive QA'&&same(b.collectionPath,[{id:'fixture-parent',title:'Archivo QA'},{id:'fixture-child',title:'Lecturas QA'}]),'Drive witness mismatch');\n const hasCover=Object.hasOwn(b,'coverFront');"],
  ["!staged&&fixtureNames.has(file.name)&&!opts.source&&file.size>0","!staged&&opts.source?.id==='fixture-new-txt'&&opts.source?.modifiedTime==='fixture-v1'&&file.name==='TXT Drive QA.txt'&&file.size>0"],
  ["staged={file,fixture:null};try{","file=new File([file],'new.txt',{type:file.type});staged={file,fixture:null};try{"],
  ["const fixture=await secure.call('libraryFixture',file.name);staged.fixture=fixture;","const fixture=await secure.call('libraryDriveClaim',opts.source.id,opts.source.modifiedTime,digest,file.size);staged.fixture=fixture;"]
 ]);
 patch(join(proto,'library-import.mjs'),[["record.driveId=source.id;","record.driveId=source.id;record.driveVersion=source.modifiedTime;"]]);
 patch(join(proto,'native-game-composition.mjs'),[
  ["import {createSecureNative} from './secure-native.mjs';","import {createSecureNative} from './secure-native.mjs';\nimport {installNativeDrive} from './native-drive-facade.mjs';\nimport {serialStorageTransport} from './serial-storage-transport.mjs';"],
  ["await activate(secure,localStorage);authority=","await activate(secure,localStorage);secure=serialStorageTransport(secure);const drive=installNativeDrive(secure);window.addEventListener('pagehide',()=>drive.close(),{once:true});authority="]
 ]);
 // The local fixture chooser is intentionally disabled in this remote-only synthetic profile.
 if(process.env.BOOKHAVEN_NATIVE_COMBINED!=='1')writeFileSync(join(proto,'android-fixture-chooser.mjs'),"export function installChooser(){ }\n");
 if(process.env.BOOKHAVEN_NATIVE_DRIVE_PROOF==='1'){
  copyFileSync(join(lab,'native-drive-proof.mjs'),join(proto,'native-drive-proof.mjs'));
  patch(join(proto,'native-game-composition.mjs'),[["secure=serialStorageTransport(secure);const drive=installNativeDrive(secure);","secure=serialStorageTransport(secure);await (await import('./native-drive-proof.mjs')).proveNativeDrive(secure);const drive=installNativeDrive(secure);"]]);
 }
 if(process.env.BOOKHAVEN_NATIVE_DRIVE_KILL==='1'){
  patch(join(logical,'VerticalStoragePort.java'),[
   ['repo.begin(rev,op,b);','repo.begin(rev,op,b);if(f.remote){android.util.Log.i("BH_DRIVE_KILL","RESERVED_BEFORE_INGEST");android.os.Process.killProcess(android.os.Process.myPid());}'],
   ['repo.commit(rev+1,op);','repo.commit(rev+1,op);if(f.remote&&resume){android.util.Log.i("BH_DRIVE_KILL","COMMITTED_BEFORE_ACK");android.os.Process.killProcess(android.os.Process.myPid());}']
  ]);
 }
 writeFileSync(join(out,'synthetic-native-drive-enabled'),'1');
}
