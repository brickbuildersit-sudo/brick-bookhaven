// LAB only. Build inputs: verified public PDF.js and exact repository source.
import {mkdirSync,readFileSync,writeFileSync,copyFileSync,cpSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {stagedSource} from './stage.mjs';
import {stageImportKill} from './stage-import-kill.mjs';
import {stageImportFault,stageQuotaStore} from './stage-import-fault.mjs';
import {stageSafActivity} from './stage-saf.mjs';
import {makeFixtures} from './mock-native-authority.mjs';
import {reflowFixture} from './reflow-epub-fixture.mjs';
const [root,vendor,out]=process.argv.slice(2).map(x=>resolve(x));
const lab=join(root,'labs/native-durable-media/game-vertical'),base=join(root,'labs/native-durable-media');
const assets=join(out,'assets'),prototype=join(assets,'prototype'),target=join(out,'src/org/brick/bookhaven/r13');
mkdirSync(prototype,{recursive:true});mkdirSync(target,{recursive:true});
for(const filename of readdirSync(join(root,'prototype'))){
 if(!/\.(mjs|js|html|css|json)$/.test(filename))continue;
 const staged=stagedSource(root,filename);if(staged!==null)writeFileSync(join(prototype,filename),staged);else copyFileSync(join(root,'prototype',filename),join(prototype,filename));
}
for(const filename of ['native-game-bootstrap.mjs','native-game-composition.mjs','game-native-authority.mjs','android-fixture-chooser.mjs','serial-storage-transport.mjs'])copyFileSync(join(lab,filename),join(prototype,filename));
// Touch fix now belongs to candidate source; diagnostic trace is historical only.
if(process.env.BOOKHAVEN_NATIVE_TOUCH_TRACE==='1')throw Error('Replay diagnostic trace at 3446c3e');
if(process.env.BOOKHAVEN_NATIVE_PROOF==='1'){
 const name='native-android-proof.mjs';copyFileSync(join(lab,name),join(prototype,name));
 const composition=join(prototype,'native-game-composition.mjs');let source=readFileSync(composition,'utf8');const anchor='await activate(secure,localStorage);authority=';
 if(source.split(anchor).length!==2)throw Error('Proof anchor');
 source=source.replace(anchor,"await activate(secure,localStorage);await (await import('./native-android-proof.mjs')).runNativeAndroidProof(secure);authority=");writeFileSync(composition,source);
}
if(process.env.BOOKHAVEN_NATIVE_IMPORT_KILL==='1'||process.env.BOOKHAVEN_NATIVE_IMPORT_FAULT==='1'||process.env.BOOKHAVEN_NATIVE_EPUB==='1'||process.env.BOOKHAVEN_NATIVE_CBZ){
 const name='native-import-recovery-proof.mjs';copyFileSync(join(lab,name),join(prototype,name));
 const composition=join(prototype,'native-game-composition.mjs');let source=readFileSync(composition,'utf8');const anchor="window.addEventListener('pagehide',()=>authority?.close(),{once:true});";
 if(source.split(anchor).length!==2)throw Error('Recovery proof anchor');
 source=source.replace(anchor,anchor+"\n  await (await import('./native-import-recovery-proof.mjs')).verifyRecoveredNativeImport(secure,"+(process.env.BOOKHAVEN_NATIVE_CBZ?"'cbz'":process.env.BOOKHAVEN_NATIVE_EPUB==='1'?"'epub'":"'txt'")+");");writeFileSync(composition,source);
}
writeFileSync(join(prototype,'native-game-bootstrap.mjs'),"import {startNativeGame} from './native-game-composition.mjs';\nimport {installChooser} from './android-fixture-chooser.mjs';\nstartNativeGame().then(installChooser).catch(()=>{});\n");
const g17=join(root,'android-build/lab/g17-real-adapter');
copyFileSync(join(g17,'assets/prototype/secure-native.mjs'),join(prototype,'secure-native.mjs'));
for(const [name,sha] of [['pdf.min.mjs','522ad2c83bc8a0010e7f0cc60d0892b77c8d2bf2c9702dc12288311d94270f42'],['pdf.worker.min.mjs','b4c8353ded0d88d2e2009574a29eb4e0c3ff7e942ecdf51ef5f71566a9667f31']]){
 if(createHash('sha256').update(readFileSync(join(vendor,name))).digest('hex')!==sha)throw Error('PDF vendor preimage '+name);
}
cpSync(vendor,join(prototype,'vendor/pdfjs'),{recursive:true});
const pageFlip=join(vendor,'../page-flip/page-flip.mjs');
if(createHash('sha256').update(readFileSync(pageFlip)).digest('hex')!=='6e05b18ba5f8f11b83001de22bf6ebe5835d8eb2872e573a8d4c6ad9f3ee511f')throw Error('PageFlip vendor preimage');
mkdirSync(join(prototype,'vendor/page-flip'),{recursive:true});copyFileSync(pageFlip,join(prototype,'vendor/page-flip/page-flip.mjs'));
mkdirSync(join(assets,'fixtures'),{recursive:true});for(const f of makeFixtures().values())writeFileSync(join(assets,'fixtures',f.name),f.bytes);
if(process.env.BOOKHAVEN_NATIVE_EPUB==='1'){
 const fflate=join(vendor,'../fflate/index.mjs'),fixture=await reflowFixture(fflate);
 mkdirSync(join(prototype,'vendor/fflate'),{recursive:true});copyFileSync(fflate,join(prototype,'vendor/fflate/index.mjs'));copyFileSync(join(vendor,'../fflate/LICENSE'),join(prototype,'vendor/fflate/LICENSE'));
 writeFileSync(join(assets,'fixtures',fixture.name),fixture.bytes);writeFileSync(join(out,'synthetic-epub-enabled'),'1');console.log('Synthetic EPUB '+fixture.size+' '+fixture.hash);
}
if(process.env.BOOKHAVEN_NATIVE_CBZ){
 if(process.env.BOOKHAVEN_NATIVE_EPUB==='1'||process.env.BOOKHAVEN_NATIVE_SAF!=='1')throw Error('Separate CBZ SAF profile');
 const fixture=readFileSync(process.env.BOOKHAVEN_NATIVE_CBZ),hash=createHash('sha256').update(fixture).digest('hex');
 if(hash!=='1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1'||fixture.length!==114490)throw Error('Exact synthetic CBZ input');
 const fflate=join(vendor,'../fflate/index.mjs');await reflowFixture(fflate); // same pinned public decoder input
 mkdirSync(join(prototype,'vendor/fflate'),{recursive:true});copyFileSync(fflate,join(prototype,'vendor/fflate/index.mjs'));copyFileSync(join(vendor,'../fflate/LICENSE'),join(prototype,'vendor/fflate/LICENSE'));
 writeFileSync(join(assets,'fixtures/new.cbz'),fixture);writeFileSync(join(out,'synthetic-cbz-enabled'),'1');console.log('Synthetic CBZ '+fixture.length+' '+hash);
}
for(const dir of ['src/lab/bookhaven','logical/src/lab/bookhaven/logical','logical/normalized/src/lab/bookhaven/logical','logical/derived/src/lab/bookhaven/logical','vertical/src/lab/bookhaven/logical']){
 const dest=join(out,'src/lab/bookhaven',dir.endsWith('/logical')?'logical':'');mkdirSync(dest,{recursive:true});
 for(const name of readdirSync(join(base,dir)))if(name.endsWith('.java'))copyFileSync(join(base,dir,name),join(dest,name));
}
if(process.env.BOOKHAVEN_NATIVE_IMPORT_KILL==='1'){
 const file=join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java');writeFileSync(file,stageImportKill(readFileSync(file,'utf8')));
}
if(process.env.BOOKHAVEN_NATIVE_IMPORT_FAULT==='1'){
 if(process.env.BOOKHAVEN_NATIVE_IMPORT_KILL==='1')throw Error('Choose one fault profile');
 const file=join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java');writeFileSync(file,stageImportFault(readFileSync(file,'utf8')));
 const store=join(out,'src/lab/bookhaven/logical/NormalizedStateStore.java');writeFileSync(store,stageQuotaStore(readFileSync(store,'utf8')));
}
const admissionPath=join(g17,'src/SecureAdmission.java'),admission=readFileSync(admissionPath,'utf8').replaceAll('\r\n','\n');
const admissionAnchor='if(isReading(operation)&&!reading.take(now))return false;';
if(admission.split(admissionAnchor).length!==2)throw Error('Admission preimage drift');
writeFileSync(join(target,'SecureAdmission.java'),admission.replace('private final Bucket reading=new Bucket(8,4);','private final Bucket reading=new Bucket(8,4);\n    private final Bucket library=new Bucket(16,8);').replace(admissionAnchor,admissionAnchor+'\n        if(operation.startsWith("library")&&!library.take(now))return false;'));
const canonical=readFileSync(join(g17,'src/SecureNativeChannel.java'),'utf8').replaceAll('\r\n','\n');
const hash=createHash('sha1').update('blob '+Buffer.byteLength(canonical)+'\0').update(canonical).digest('hex');
if(hash!=='37920b1ac711ef242a0f84649c799183828bcaff')throw Error('Exact channel source mismatch');
let channel=canonical;
function sub(old,value){if(channel.split(old).length!==2)throw Error('Secure channel preimage: '+old.slice(0,80));channel=channel.replace(old,value);}
sub('private final NativeCapabilityDispatcher dispatcher;','private final GameStorageOwner dispatcher;');
sub('SecureNativeChannel(WebView view,NativeCapabilityDispatcher actions){owner=view;dispatcher=actions;}','SecureNativeChannel(WebView view,GameStorageOwner actions){owner=view;dispatcher=actions;}');
sub('active=false;closed=true;eventProxy=null;admission.close();','if(closed)return;active=false;closed=true;eventProxy=null;admission.close();dispatcher.close();');
sub('JSONObject request=new JSONObject(raw);','StrictJson.check(raw);JSONObject request=new JSONObject(raw);');
const start=channel.indexOf('            try{\n                Object value=dispatcher.invoke'),end=channel.indexOf('            finally{admission.leave();}',start);
if(start<0||end<start)throw Error('Dispatcher anchor');
channel=channel.slice(0,start)+`            dispatcher.submit((String)op,(JSONArray)args,(success,value)->owner.post(()->{
                admission.leave();
                if(active())try{respond(reply,id,success,value);}catch(JSONException failure){log("DROP_REPLY");}
            }));
`+channel.slice(end+'            finally{admission.leave();}'.length);
const eventStart=channel.indexOf('    void event(String name,Object detail){'),eventEnd=channel.indexOf('    private void respond(',eventStart);
if(eventStart<0||eventEnd<eventStart)throw Error('Event method anchor');
channel=channel.slice(0,eventStart)+channel.slice(eventEnd);
writeFileSync(join(target,'SecureNativeChannel.java'),channel);
for(const name of ['GameStorageOwner.java','NativeGameLabActivity.java','RangeLease.java','StrictJson.java'])copyFileSync(join(lab,name),join(target,name));
if(process.env.BOOKHAVEN_NATIVE_SAF==='1'){
 const host=join(target,'NativeGameLabActivity.java');writeFileSync(host,stageSafActivity(readFileSync(host,'utf8')));
 copyFileSync(join(lab,'SyntheticDocumentsProvider.java'),join(target,'SyntheticDocumentsProvider.java'));
 if(process.env.BOOKHAVEN_NATIVE_EPUB==='1'||process.env.BOOKHAVEN_NATIVE_CBZ){
  const provider=join(target,'SyntheticDocumentsProvider.java'),source=readFileSync(provider,'utf8'),anchor='FILES={"new.txt","new.pdf"}';
  if(source.split(anchor).length!==2)throw Error('EPUB provider preimage');writeFileSync(provider,source.replace(anchor,process.env.BOOKHAVEN_NATIVE_CBZ?'FILES={"new.txt","new.pdf","new.cbz"}':'FILES={"new.txt","new.pdf","new.epub"}'));
 }
 copyFileSync(join(lab,'android-saf-chooser.mjs'),join(prototype,'android-fixture-chooser.mjs'));
 writeFileSync(join(out,'synthetic-saf-enabled'),'1');
}
if(process.env.BOOKHAVEN_NATIVE_MULTIWRITER==='1'){
 if(process.env.BOOKHAVEN_NATIVE_IMPORT_KILL==='1'||process.env.BOOKHAVEN_NATIVE_IMPORT_FAULT==='1'||process.env.BOOKHAVEN_NATIVE_SAF==='1')throw Error('Separate multiwriter profile');
 for(const name of ['MultiwriterProtocol.java','MultiwriterService.java','MultiwriterController.java'])copyFileSync(join(lab,name),join(out,'src/lab/bookhaven/logical',name));
 writeFileSync(join(target,'NativeGameLabActivity.java'),`package org.brick.bookhaven.r13;
import android.app.Activity;
import android.os.Bundle;
import android.widget.TextView;
public final class NativeGameLabActivity extends Activity {
 private static final String PACKAGE="org.brick.bookhaven.nativegamelab";
 @Override public void onCreate(Bundle state){super.onCreate(state);TextView label=new TextView(this);label.setText("MULTIWRITER_RUNNING");setContentView(label);
 if(!PACKAGE.equals(getPackageName())){label.setText("MULTIWRITER_FAILED_PACKAGE");return;}
 new Thread(()->{String result;try{result=new lab.bookhaven.logical.MultiwriterController(this).run();}catch(Exception failure){result="FAIL "+failure.getClass().getSimpleName()+" "+failure.getMessage();}
 final String value=result;android.util.Log.i("BH_MULTIWRITER","FINAL "+value);runOnUiThread(()->label.setText("MULTIWRITER_"+value));},"synthetic-multiwriter-coordinator").start();}
}`);
 writeFileSync(join(out,'synthetic-multiwriter-enabled'),'1');
}
console.log('PASS staged actual game + native SQLite source (not runtime)');

mkdirSync(join(assets,'motion-assets'),{recursive:true});writeFileSync(join(assets,'motion-assets/flow-manifest.json'),'{"schema":1,"clips":{}}');
mkdirSync(join(assets,'assets/r24'),{recursive:true});writeFileSync(join(assets,'assets/r24/asset-manifest.json'),JSON.stringify({schema:1,cabinet:{width:904,height:1482,carcass:'assets/cabinet/synthetic-carcass.png',doorLeft:{file:'assets/cabinet/synthetic-left.png',closedRect:[60,180,392,960],pivotInDoorNormalized:[0,.5],swingDeg:-105},doorRight:{file:'assets/cabinet/synthetic-right.png',closedRect:[452,180,392,960],pivotInDoorNormalized:[1,.5],swingDeg:105},shelfOpenings:[200,520,840].map(y=>({rect:[80,y,744,300],baseY:y+300}))}}));
