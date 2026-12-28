// LAB only. Build inputs: verified public PDF.js and exact repository source.
import {mkdirSync,readFileSync,writeFileSync,copyFileSync,cpSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {stagedSource} from './stage.mjs';
import {loadLargeProfile,stageLargeProfile} from './large-profile-stage.mjs';
import {stageImportKill} from './stage-import-kill.mjs';
import {stageImportFault,stageQuotaStore} from './stage-import-fault.mjs';
import {stageSafActivity} from './stage-saf.mjs';
import {stageNativeDrive} from './stage-native-drive.mjs';
import {stageCombinedNative} from './stage-native-combined.mjs';
import {makeFixtures} from './mock-native-authority.mjs';
import {reflowFixture} from './reflow-epub-fixture.mjs';
const [root,vendor,out]=process.argv.slice(2).map(x=>resolve(x));
const lab=join(root,'labs/native-durable-media/game-vertical'),base=join(root,'labs/native-durable-media');
const largeName=process.env.BOOKHAVEN_NATIVE_LARGE_PROFILE||'seven',largeProfile=loadLargeProfile(lab,largeName).chosen;
const largePdf=largeName==='pdf',largeCbr=largeName==='cbr';
if(largeCbr&&(!process.env.BOOKHAVEN_NATIVE_CBR_PACK||process.env.BOOKHAVEN_NATIVE_CBZ||process.env.BOOKHAVEN_NATIVE_CBR||largePdf||process.env.BOOKHAVEN_NATIVE_SAF!=='1'||process.env.BOOKHAVEN_NATIVE_RANGE_CBZ!=='1'))throw Error('Exact CBR pack profile');
if(largeName!=='seven'&&process.env.BOOKHAVEN_NATIVE_LARGE_CBZ!=='1')throw Error('High count requires explicit large profile');
if(largePdf&&(!process.env.BOOKHAVEN_NATIVE_PDF||process.env.BOOKHAVEN_NATIVE_CBZ||process.env.BOOKHAVEN_NATIVE_RANGE_CBZ!=='1'||process.env.BOOKHAVEN_NATIVE_SAF!=='1'||process.env.BOOKHAVEN_NATIVE_TRANSCRIPT))throw Error('Exact isolated large PDF profile');
const assets=join(out,'assets'),prototype=join(assets,'prototype'),target=join(out,'src/org/brick/bookhaven/r13');
mkdirSync(prototype,{recursive:true});mkdirSync(target,{recursive:true});
for(const filename of readdirSync(join(root,'prototype'))){
 if(!/\.(mjs|js|html|css|json)$/.test(filename))continue;
 const staged=stagedSource(root,filename);if(staged!==null)writeFileSync(join(prototype,filename),staged);else copyFileSync(join(root,'prototype',filename),join(prototype,filename));
}
for(const filename of ['native-game-bootstrap.mjs','native-game-composition.mjs','game-native-authority.mjs','native-large-profile.mjs','native-cbr-pages.mjs','secure-host-contract.mjs','android-fixture-chooser.mjs','serial-storage-transport.mjs','legacy-derived.mjs','legacy-derived-migration.mjs','native-activation-receipt.mjs'])copyFileSync(join(lab,filename),join(prototype,filename));
if(process.env.BOOKHAVEN_NATIVE_READER_PROJECTION==='1'){
 const composition=join(prototype,'native-game-composition.mjs');let source=readFileSync(composition,'utf8');
 const marker='writeState:state=>';
 if(source.split(marker).length!==2)throw Error('Reader projection stage anchor');
 source=source.replace(marker,'projectReaderDelta:true,'+marker);writeFileSync(composition,source);
}
// Touch fix now belongs to candidate source; diagnostic trace is historical only.
if(process.env.BOOKHAVEN_NATIVE_TOUCH_TRACE==='1')throw Error('Replay diagnostic trace at 3446c3e');
if(process.env.BOOKHAVEN_NATIVE_PROOF==='1'){
 const name='native-android-proof.mjs';copyFileSync(join(lab,name),join(prototype,name));
 const composition=join(prototype,'native-game-composition.mjs');let source=readFileSync(composition,'utf8');const anchor='await activate(secure,localStorage);authority=';
 if(source.split(anchor).length!==2)throw Error('Proof anchor');
 source=source.replace(anchor,"await activate(secure,localStorage);await (await import('./native-android-proof.mjs')).runNativeAndroidProof(secure);authority=");writeFileSync(composition,source);
}
if(!process.env.BOOKHAVEN_NATIVE_RANGE_CBZ&&(process.env.BOOKHAVEN_NATIVE_IMPORT_KILL==='1'||process.env.BOOKHAVEN_NATIVE_IMPORT_FAULT==='1'||process.env.BOOKHAVEN_NATIVE_EPUB==='1'||process.env.BOOKHAVEN_NATIVE_CBZ||process.env.BOOKHAVEN_NATIVE_CBR)){
 const name='native-import-recovery-proof.mjs';copyFileSync(join(lab,name),join(prototype,name));
 const composition=join(prototype,'native-game-composition.mjs');let source=readFileSync(composition,'utf8');const anchor="window.addEventListener('pagehide',()=>authority?.close(),{once:true});";
 if(source.split(anchor).length!==2)throw Error('Recovery proof anchor');
 source=source.replace(anchor,anchor+"\n  await (await import('./native-import-recovery-proof.mjs')).verifyRecoveredNativeImport(secure,"+(process.env.BOOKHAVEN_NATIVE_CBR?"'cbr'":process.env.BOOKHAVEN_NATIVE_CBZ?"'cbz'":process.env.BOOKHAVEN_NATIVE_EPUB==='1'?"'epub'":"'txt'")+");");writeFileSync(composition,source);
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
 const large=process.env.BOOKHAVEN_NATIVE_LARGE_CBZ==='1';
 if(large&&process.env.BOOKHAVEN_NATIVE_RANGE_CBZ!=='1')throw Error('Large range profile required');
 const expected=large?[largeProfile.rawSha,largeProfile.size]:['1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1',114490];
 if(hash!==expected[0]||fixture.length!==expected[1])throw Error('Exact synthetic CBZ input');
 const fflate=join(vendor,'../fflate/index.mjs');await reflowFixture(fflate); // same pinned public decoder input
 mkdirSync(join(prototype,'vendor/fflate'),{recursive:true});copyFileSync(fflate,join(prototype,'vendor/fflate/index.mjs'));copyFileSync(join(vendor,'../fflate/LICENSE'),join(prototype,'vendor/fflate/LICENSE'));
 writeFileSync(join(assets,'fixtures/new.cbz'),fixture);writeFileSync(join(out,'synthetic-cbz-enabled'),'1');console.log('Synthetic CBZ '+fixture.length+' '+hash);
}
if(largePdf){
 const fixture=readFileSync(process.env.BOOKHAVEN_NATIVE_PDF),hash=createHash('sha256').update(fixture).digest('hex');
 if(hash!==largeProfile.rawSha||fixture.length!==largeProfile.size)throw Error('Exact synthetic PDF fixture');
 writeFileSync(join(assets,'fixtures/new.pdf'),fixture);console.log('Synthetic PDF '+fixture.length+' '+hash);
}
if(largeCbr){
 const source=readFileSync(process.env.BOOKHAVEN_NATIVE_CBR_PACK),sha=createHash('sha256').update(source).digest('hex');
 if(sha!==largeProfile.rawSha||source.length!==largeProfile.size)throw Error('Exact synthetic CBR source');
 writeFileSync(join(assets,'fixtures/new.cbr'),source);writeFileSync(join(out,'synthetic-cbr-pack-enabled'),'1');
 for(const [abi,env,sha] of [['x86_64','BOOKHAVEN_NATIVE_CBR_X86_SO','787030990303a483c95da7ad18bd55cc128fdaa0529a4fb13c42c433766d2ac7'],['arm64-v8a','BOOKHAVEN_NATIVE_CBR_ARM_SO','127a0361c81577de8362cb2439fb9d7a52f8ca6e0b1a61385b091226d1c19ae7']]){
  const lib=readFileSync(process.env[env]);if(createHash('sha256').update(lib).digest('hex')!==sha)throw Error('Exact tested JNI artifact');
  mkdirSync(join(out,'lib',abi),{recursive:true});writeFileSync(join(out,'lib',abi,'libcbrfd.so'),lib);
 }
}
if(process.env.BOOKHAVEN_NATIVE_CBR){
 if(process.env.BOOKHAVEN_NATIVE_EPUB==='1'||process.env.BOOKHAVEN_NATIVE_CBZ||process.env.BOOKHAVEN_NATIVE_SAF!=='1')throw Error('Separate CBR SAF profile');
 for(const [name,size,sha] of [['small4.cbr',850,'ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26'],['small5.cbr',816,'e27b86896cd781b2a045565b9f4ba03d9d77463171d967a9067277b974d5120d']]){
  const bytes=readFileSync(join(process.env.BOOKHAVEN_NATIVE_CBR,name));if(bytes.length!==size||createHash('sha256').update(bytes).digest('hex')!==sha)throw Error('Exact synthetic CBR input');writeFileSync(join(assets,'fixtures',name),bytes);
 }
 const rar=join(vendor,'../libarchive-r49'),wasm=readFileSync(join(rar,'bsdtar-core.wasm'));
 if(wasm.length!==789597||createHash('sha256').update(wasm).digest('hex')!=='32a805935a2034b8c5be67eea61349c2861669b3a5ec803e710578bc660ada66')throw Error('Exact existing runtime RAR WASM');
 const worker=readFileSync(join(root,'prototype/rar-worker-r49.js'),'utf8').replaceAll('\r\n','\n');
 if(createHash('sha1').update('blob '+Buffer.byteLength(worker)+'\0').update(worker).digest('hex')!=='adf1f2ed0ba7a423ffc4a358e3f5887aac64e407')throw Error('Exact existing runtime RAR worker');
 writeFileSync(join(prototype,'rar-worker-r49.js'),worker);const target=join(prototype,'vendor/libarchive-r49');mkdirSync(target,{recursive:true});
 for(const name of ['bsdtar-core.wasm','LICENSE','LICENSE.wasm-zoo.txt','BUILDINFO.txt','provenance.json','sbom.cdx.json'])copyFileSync(join(rar,name),join(target,name));
 writeFileSync(join(out,'synthetic-cbr-enabled'),'1');console.log('Synthetic CBR pair; existing pinned runtime only');
}
if(process.env.BOOKHAVEN_NATIVE_LEGACY_DERIVED==='1'){
 if((process.env.BOOKHAVEN_NATIVE_SAF&&process.env.BOOKHAVEN_NATIVE_COMBINED!=='1')||process.env.BOOKHAVEN_NATIVE_EPUB||process.env.BOOKHAVEN_NATIVE_CBR||process.env.BOOKHAVEN_NATIVE_CBZ||process.env.BOOKHAVEN_NATIVE_TRANSCRIPT)throw Error('Separate derived migration lab');
 const fixtures=[['new.cbz',process.env.BOOKHAVEN_LEGACY_CBZ,'1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1'],['new.epub',process.env.BOOKHAVEN_LEGACY_EPUB_FILE,'b4c26049c630d218404daea27f7fa4ff80df5b2b449f29e875725cb1c1e9d1fc'],['small4.cbr',join(process.env.BOOKHAVEN_LEGACY_CBR,'small4.cbr'),'ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26'],['small5.cbr',join(process.env.BOOKHAVEN_LEGACY_CBR,'small5.cbr'),'e27b86896cd781b2a045565b9f4ba03d9d77463171d967a9067277b974d5120d']];
 for(const [name,path,sha] of fixtures){const raw=readFileSync(path);if(createHash('sha256').update(raw).digest('hex')!==sha)throw Error('Exact synthetic historical fixture');writeFileSync(join(assets,'fixtures',name),raw);}
 const fflate=join(vendor,'../fflate/index.mjs');await reflowFixture(fflate);mkdirSync(join(prototype,'vendor/fflate'),{recursive:true});copyFileSync(fflate,join(prototype,'vendor/fflate/index.mjs'));copyFileSync(join(vendor,'../fflate/LICENSE'),join(prototype,'vendor/fflate/LICENSE'));
 const rar=join(vendor,'../libarchive-r49'),wasm=readFileSync(join(rar,'bsdtar-core.wasm'));if(wasm.length!==789597||createHash('sha256').update(wasm).digest('hex')!=='32a805935a2034b8c5be67eea61349c2861669b3a5ec803e710578bc660ada66')throw Error('Exact current RAR runtime');
 const worker=readFileSync(join(root,'prototype/rar-worker-r49.js'),'utf8').replaceAll('\r\n','\n');if(createHash('sha1').update('blob '+Buffer.byteLength(worker)+'\0').update(worker).digest('hex')!=='adf1f2ed0ba7a423ffc4a358e3f5887aac64e407')throw Error('RAR worker preimage');writeFileSync(join(prototype,'rar-worker-r49.js'),worker);
 const dest=join(prototype,'vendor/libarchive-r49');mkdirSync(dest,{recursive:true});for(const name of ['bsdtar-core.wasm','LICENSE','LICENSE.wasm-zoo.txt','BUILDINFO.txt','provenance.json','sbom.cdx.json'])copyFileSync(join(rar,name),join(dest,name));
 writeFileSync(join(out,'synthetic-legacy-derived-enabled'),'1');
}
for(const dir of ['src/lab/bookhaven','logical/src/lab/bookhaven/logical','logical/normalized/src/lab/bookhaven/logical','logical/derived/src/lab/bookhaven/logical','vertical/src/lab/bookhaven/logical']){
 const dest=join(out,'src/lab/bookhaven',dir.endsWith('/logical')?'logical':'');mkdirSync(dest,{recursive:true});
 for(const name of readdirSync(join(base,dir)))if(name.endsWith('.java'))copyFileSync(join(base,dir,name),join(dest,name));
}
if(process.env.BOOKHAVEN_NATIVE_LEGACY_DERIVED==='1'){
 for(const file of [join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java'),join(prototype,'game-native-authority.mjs'),join(prototype,'native-game-composition.mjs')]){const source=readFileSync(file,'utf8');if(source.split('LEGACY_DERIVED=false').length!==2)throw Error('Legacy derived preimage');writeFileSync(file,source.replace('LEGACY_DERIVED=false','LEGACY_DERIVED=true'));}
 if(process.env.BOOKHAVEN_NATIVE_LEGACY_RECEIPT_PROOF==='1'){
  const composition=join(prototype,'native-game-composition.mjs'),s=readFileSync(composition,'utf8'),anchor="if(LEGACY_DERIVED&&boot.mode==='ACTIVE'){";
  if(s.split(anchor).length!==2)throw Error('Native receipt proof preimage');writeFileSync(composition,s.replace(anchor,anchor+`const blocked=new Set(['bookhaven-comic-v1','bookhaven-library-text-v1','bookhaven-covers-r24','bookhaven-library-r12','bookhaven-pdf-audio-v1']);let attempts=0;const original=indexedDB.open.bind(indexedDB),marker=document.createElement('p');marker.textContent='NATIVE_LEGACY_NO_IDB 0';marker.style.cssText='position:fixed;top:90px;left:4px;background:#38265a;color:white;z-index:100000;pointer-events:none';document.body.append(marker);indexedDB.open=(name,...args)=>{if(blocked.has(name)){attempts++;marker.textContent='NATIVE_LEGACY_NO_IDB '+attempts;console.warn('BH_LEGACY_IDB_DENIED '+name);throw Error('Legacy IDB disabled by diagnostic');}return original(name,...args);};console.info('BH_LEGACY_GUARD_ENABLED');`));
 }
 if(process.env.BOOKHAVEN_NATIVE_LEGACY_COVERS==='1'){
  const migration=join(prototype,'legacy-derived-migration.mjs'),m=readFileSync(migration,'utf8');if(m.split('LEGACY_COVERS=false').length!==2)throw Error('Legacy covers preimage');writeFileSync(migration,m.replace('LEGACY_COVERS=false','LEGACY_COVERS=true'));
  const covers=readFileSync(join(root,'prototype/book-covers.mjs'),'utf8').replaceAll('\r\n','\n');if(createHash('sha1').update('blob '+Buffer.byteLength(covers)+'\0').update(covers).digest('hex')!=='18a57d83679d26713e857f472039b19fbdf44dd9')throw Error('Cover renderer preimage');
  writeFileSync(join(prototype,'book-covers.mjs'),covers.replace("import {getAssignedCover,storeValidatedCover,forgetAssignedCover} from './assigned-covers.mjs';","import {nativeGameAuthority} from './native-game-composition.mjs';\nconst getAssignedCover=key=>nativeGameAuthority().getCover(key),storeValidatedCover=async()=>{throw Error('LAB direct cover writes denied');},forgetAssignedCover=async()=>false;").replace("import { getStoredPdf } from './pdf-library.mjs';","const getStoredPdf=async()=>null; // No legacy cover fallback"));
 }

}
if(process.env.BOOKHAVEN_NATIVE_TRANSCRIPT==='1'){
 if(process.env.BOOKHAVEN_NATIVE_SAF!=='1'||process.env.BOOKHAVEN_NATIVE_COVER||process.env.BOOKHAVEN_NATIVE_CBR||process.env.BOOKHAVEN_NATIVE_CBZ)throw Error('Independent transcript SAF profile');
 for(const file of [join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java'),join(prototype,'game-native-authority.mjs')]){const source=readFileSync(file,'utf8');if(source.split('DERIVED_TRANSCRIPT=false').length!==2)throw Error('Transcript preimage');writeFileSync(file,source.replace('DERIVED_TRANSCRIPT=false','DERIVED_TRANSCRIPT=true'));}
 const prepared=join(prototype,'pdf-prepared-reader.mjs'),source=readFileSync(prepared,'utf8'),anchor="import {preparedPagePorts} from './graphic-document-platform.mjs';";
 if(source.split(anchor).length!==2)throw Error('Prepared reader preimage');writeFileSync(prepared,source.replace(anchor,"import {nativeGameAuthority} from './native-game-composition.mjs';\nconst preparedPagePorts=nativeGameAuthority().preparedPorts;"));
 const delta=join(out,'src/lab/bookhaven/logical/ReaderDelta.java'),d=readFileSync(delta,'utf8'),readerKind='"text".equals(kind)&&reflow||';if(d.split(readerKind).length!==2)throw Error('Transcript reader delta preimage');writeFileSync(delta,d.replace(readerKind,'"text".equals(kind)&&(reflow||"pdf".equals(format))||'));
 if(process.env.BOOKHAVEN_NATIVE_TRANSCRIPT_KILL==='1'){
  if(process.env.BOOKHAVEN_NATIVE_TRANSCRIPT_PROOF)throw Error('Separate transcript kill profile');
  const port=join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java'),source=readFileSync(port,'utf8'),anchor='return store.transcriptCommit(rev,entry,inc,media,hash,page,obj(a.get(6)),obj(a.get(7)));';
  if(source.split(anchor).length!==2)throw Error('Transcript commit preimage');writeFileSync(port,source.replace(anchor,'JSONObject receipt=store.transcriptCommit(rev,entry,inc,media,hash,page,obj(a.get(6)),obj(a.get(7)));if(page==1){android.util.Log.i("BH_TRANSCRIPT_KILL","COMMITTED_PAGE1_BEFORE_ACK");android.os.Process.killProcess(android.os.Process.myPid());}return receipt;'));
 }
 if(process.env.BOOKHAVEN_NATIVE_TRANSCRIPT_PROOF==='1'){
  const proof='native-transcript-proof.mjs';copyFileSync(join(lab,proof),join(prototype,proof));
  const composition=join(prototype,'native-game-composition.mjs'),source=readFileSync(composition,'utf8'),anchor='await activate(secure,localStorage);authority=';
  if(source.split(anchor).length!==2)throw Error('Transcript proof preimage');writeFileSync(composition,source.replace(anchor,"await activate(secure,localStorage);await (await import('./native-transcript-proof.mjs')).proveTranscript(secure);authority="));
 }
 writeFileSync(join(out,'synthetic-transcript-enabled'),'1');
}
if(process.env.BOOKHAVEN_NATIVE_COVER==='1'){
 if(!process.env.BOOKHAVEN_NATIVE_CBZ||process.env.BOOKHAVEN_NATIVE_CBR||process.env.BOOKHAVEN_NATIVE_IMPORT_KILL!=='1')throw Error('Exact derived cover CBZ profile');
 const port=join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java'),p=readFileSync(port,'utf8');if(p.split('DERIVED_COVER=false').length!==2)throw Error('Native cover preimage');writeFileSync(port,p.replace('DERIVED_COVER=false','DERIVED_COVER=true'));
 const authority=join(prototype,'game-native-authority.mjs'),a=readFileSync(authority,'utf8');if(a.split('DERIVED_COVER=false').length!==2)throw Error('JS cover preimage');writeFileSync(authority,a.replace('DERIVED_COVER=false','DERIVED_COVER=true'));
 const covers=readFileSync(join(root,'prototype/book-covers.mjs'),'utf8').replaceAll('\r\n','\n');if(createHash('sha1').update('blob '+Buffer.byteLength(covers)+'\0').update(covers).digest('hex')!=='18a57d83679d26713e857f472039b19fbdf44dd9')throw Error('Cover renderer preimage');
 writeFileSync(join(prototype,'book-covers.mjs'),covers.replace("import {getAssignedCover,storeValidatedCover,forgetAssignedCover} from './assigned-covers.mjs';","import {nativeGameAuthority} from './native-game-composition.mjs';\nconst getAssignedCover=key=>nativeGameAuthority().getCover(key),storeValidatedCover=async()=>{throw Error('LAB direct cover writes denied');},forgetAssignedCover=async()=>false;").replace("import { getStoredPdf } from './pdf-library.mjs';","const getStoredPdf=async()=>null; // No IDB cover fallback in this profile"));
 if(process.env.BOOKHAVEN_NATIVE_COVER_TRACE==='1'){
  let traced=readFileSync(authority,'utf8');const start='const task=rangeTail.then(async()=>{verifyOpen();',finish='});rangeTail=task.catch(()=>{});return task;';
  if(traced.split(start).length!==2||traced.split(finish).length!==2)throw Error('Cover diagnostic preimage');
  traced=traced.replace(start,"const task=rangeTail.then(async()=>{console.info('BH_COVER_TRACE start '+mime);verifyOpen();").replace(finish,"});rangeTail=task.then(()=>{console.info('BH_COVER_TRACE verified '+mime);},error=>{console.warn('BH_COVER_TRACE fail '+mime+' '+String(error?.message||error).slice(0,120));});return task;");
  writeFileSync(authority,traced);
 }
 writeFileSync(join(out,'synthetic-cover-enabled'),'1');
}
if(process.env.BOOKHAVEN_NATIVE_IMPORT_KILL==='1'){
 const file=join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java');writeFileSync(file,stageImportKill(readFileSync(file,'utf8')));
}
if(process.env.BOOKHAVEN_NATIVE_IMPORT_FAULT==='1'){
 if(process.env.BOOKHAVEN_NATIVE_IMPORT_KILL==='1')throw Error('Choose one fault profile');
 const file=join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java');writeFileSync(file,stageImportFault(readFileSync(file,'utf8')));
 const store=join(out,'src/lab/bookhaven/logical/NormalizedStateStore.java');writeFileSync(store,stageQuotaStore(readFileSync(store,'utf8')));
}
const foreground=process.env.BOOKHAVEN_NATIVE_FOREGROUND_SPEECH==='1';
const updateStatus=process.env.BOOKHAVEN_NATIVE_UPDATE_STATUS==='1';
if(updateStatus&&(!foreground||process.env.BOOKHAVEN_NATIVE_COMBINED!=='1'))throw Error('Exact composed update status profile');
const admissionPath=join(g17,'src/SecureAdmission.java'),admission=readFileSync(admissionPath,'utf8').replaceAll('\r\n','\n');
const admissionAnchor='if(isReading(operation)&&!reading.take(now))return false;';
if(admission.split(admissionAnchor).length!==2)throw Error('Admission preimage drift');
writeFileSync(join(target,'SecureAdmission.java'),admission.replace('private final Bucket reading=new Bucket(8,4);','private final Bucket reading=new Bucket(8,4);\n    private final Bucket library=new Bucket(16,8);').replace(admissionAnchor,admissionAnchor+'\n        if(operation.startsWith("library")&&!library.take(now))return false;'));
if(foreground){
 const file=join(target,'SecureAdmission.java');let source=readFileSync(file,'utf8');
 const anchor='    synchronized void leave(){busy=false;}';
 if(source.split(anchor).length!==2)throw Error('Foreground admission preimage');
 source=source.replace(anchor,'    private final Bucket voice=new Bucket(12,6);\n    synchronized boolean foreground(long now){return !closed&&voice.take(now);}\n'+anchor);writeFileSync(file,source);
}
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
if(foreground){
 sub('private final GameStorageOwner dispatcher;','private final GameStorageOwner dispatcher;private ForegroundGameCapabilities capabilities;');
 sub('    String url(){return url;}','    void bindCapabilities(ForegroundGameCapabilities p){if(installed||capabilities!=null)throw new IllegalStateException("Bound");capabilities=p;}\n    String url(){return url;}');
 sub('dispatcher.close();','dispatcher.close();if(capabilities!=null)capabilities.close();');
 sub('            if(!admission.enter((String)op,System.nanoTime())){respond(reply,id,false,"BRIDGE_BUSY");return;}','');
 sub('            dispatcher.submit((String)op,(JSONArray)args,',`            if(capabilities!=null&&capabilities.handles((String)op)){
                if(!admission.foreground(System.nanoTime())){respond(reply,id,false,"BRIDGE_BUSY");return;}
                try{respond(reply,id,true,capabilities.invoke((String)op,(JSONArray)args));}
                catch(IllegalArgumentException bad){respond(reply,id,false,"DENIED");}
                catch(RuntimeException|JSONException failure){respond(reply,id,false,"NATIVE_OPERATION_FAILED");}
                return;
            }
            if(!admission.enter((String)op,System.nanoTime())){respond(reply,id,false,"BRIDGE_BUSY");return;}
            dispatcher.submit((String)op,(JSONArray)args,`);
 sub('SecureEventSchema.valid(name,detail,"org.brick.bookhaven.labsecure6".equals(owner.getContext().getPackageName()))','SecureEventSchema.valid(name,detail,false)');
}else channel=channel.slice(0,eventStart)+channel.slice(eventEnd);
if(updateStatus){
 sub('private ForegroundGameCapabilities capabilities;','private ForegroundGameCapabilities capabilities;private ForegroundUpdateCapabilities update;');
 sub('    String url(){return url;}','    void bindUpdate(ForegroundUpdateCapabilities p){if(installed||update!=null)throw new IllegalStateException("Bound");update=p;}\n    String url(){return url;}');
 sub('if(capabilities!=null)capabilities.close();','if(capabilities!=null)capabilities.close();if(update!=null)update.close();');
 sub('if(capabilities!=null&&capabilities.handles((String)op)){','if(update!=null&&update.handles((String)op)){\n                if(!admission.foreground(System.nanoTime())){respond(reply,id,false,"BRIDGE_BUSY");return;}\n                try{respond(reply,id,true,update.invoke((String)op,(JSONArray)args));}catch(IllegalArgumentException bad){respond(reply,id,false,"DENIED");}catch(RuntimeException|JSONException failure){respond(reply,id,false,"NATIVE_OPERATION_FAILED");}return;\n            }\n            if(capabilities!=null&&capabilities.handles((String)op)){');
}
writeFileSync(join(target,'SecureNativeChannel.java'),channel);
for(const name of ['GameStorageOwner.java','NativeGameLabActivity.java','RangeLease.java','BoundedRangeInput.java','WebViewRangeInput.java','StrictJson.java'])copyFileSync(join(lab,name),join(target,name));
if(foreground){
 if(process.env.BOOKHAVEN_NATIVE_RANGE_CBZ||Boolean(process.env.BOOKHAVEN_NATIVE_DRIVE)!==Boolean(process.env.BOOKHAVEN_NATIVE_COMBINED))throw Error('Dedicated foreground speech or exact combined profile');
 execFileSync(process.env.PYTHON||'python3',[join(lab,'stage-foreground-speech.py'),root,target],{stdio:'inherit'});
 const host=join(target,'NativeGameLabActivity.java');let s=readFileSync(host,'utf8');
 function patch(a,b){if(s.split(a).length!==2)throw Error('Foreground host preimage '+a);s=s.replace(a,b);}
 patch('private WebView web;','private NativeSpeechController speech;private WebView web;');
 patch('            if(!channel.install(false))','            speech=new NativeSpeechController(this,channel::active,channel::active,channel::event);channel.bindCapabilities(new ForegroundGameCapabilities(speech));speech.initialize();\n            if(!channel.install(false))');
 patch('    @Override public void onDestroy()', '    @Override protected void onPause(){if(speech!=null)speech.pause();super.onPause();}\n    @Override protected void onResume(){super.onResume();if(speech!=null){speech.resume();if(channel!=null)channel.event("bh-native-resume",org.json.JSONObject.NULL);}}\n    @Override public void onDestroy()');
 writeFileSync(host,s);
 const script=join(prototype,'native-game-composition.mjs');s=readFileSync(script,'utf8');
 patch("import {createSecureNative} from './secure-native.mjs';","import {createSecureNative} from './secure-native.mjs';\nimport {installForegroundSpeech} from './foreground-game-speech.mjs';");
 if(!process.env.BOOKHAVEN_NATIVE_COMBINED)patch("  await import('./game.mjs');","  await installForegroundSpeech(secure,window);\n  await import('./game.mjs');");
 writeFileSync(script,s);copyFileSync(join(lab,'foreground-game-speech.mjs'),join(prototype,'foreground-game-speech.mjs'));
 writeFileSync(join(out,'synthetic-foreground-speech-enabled'),'1');
}
if(updateStatus){
 execFileSync(process.env.PYTHON||'python3',[join(lab,'stage-update-status.py'),root,target],{stdio:'inherit'});
 copyFileSync(join(lab,'ForegroundUpdateCapabilities.java'),join(target,'ForegroundUpdateCapabilities.java'));
 const host=join(target,'NativeGameLabActivity.java'),source=readFileSync(host,'utf8'),anchor='speech.initialize();';
 if(source.split(anchor).length!==2)throw Error('Update host preimage');
 writeFileSync(host,source.replace(anchor,anchor+'channel.bindUpdate(new ForegroundUpdateCapabilities(new OfflineUpdateStatus(this,j->channel.event("bh-private-update",j))));'));
 const schema=join(target,'SecureEventSchema.java'),raw=readFileSync(schema,'utf8'),key='case "bh-native-tts":';
 if(raw.split(key).length!==2)throw Error('Update event schema preimage');
 writeFileSync(schema,raw.replace(key,'case "bh-private-update":return j.length()==5&&"unlinked".equals(j.opt("state"))&&Boolean.FALSE.equals(j.opt("linked"))&&text(j,"message",1024)&&text(j,"installedVersion",64)&&whole(j,"installedCode",Integer.MAX_VALUE);\n            '+key));
 writeFileSync(join(out,'synthetic-update-status-enabled'),'1');
}
if(process.env.BOOKHAVEN_NATIVE_LEGACY_KILL==='1'){
 if(process.env.BOOKHAVEN_NATIVE_LEGACY_DERIVED!=='1'||process.env.BOOKHAVEN_NATIVE_LEGACY_COVERS!=='1')throw Error('Exact legacy cover fault profile');
 const owner=join(target,'GameStorageOwner.java'),source=readFileSync(owner,'utf8'),anchor='Object value=port.invoke(op,args);';
 if(source.split(anchor).length!==2)throw Error('Legacy fault preimage');writeFileSync(owner,source.replace(anchor,anchor+`String phase=op.equals("libraryLegacyChunk")?"UPLOAD_CHUNK":op.equals("libraryShadow")?"SHADOW_BEFORE_ACK":op.equals("libraryActivate")?"ACTIVE_BEFORE_ACK":null;
 if(phase!=null)try{java.nio.file.Files.createFile(root.resolve("legacy-fault-"+phase));android.util.Log.i("BH_LEGACY_KILL",phase);android.os.Process.killProcess(android.os.Process.myPid());}catch(java.nio.file.FileAlreadyExistsException already){}`));
}
if(process.env.BOOKHAVEN_NATIVE_LEGACY_DERIVED==='1'){
 const host=join(target,'NativeGameLabActivity.java'),hostSource=readFileSync(host,'utf8'),anchor="script-src 'self'; worker-src";
 if(hostSource.split(anchor).length!==2)throw Error('Legacy worker CSP preimage');writeFileSync(host,hostSource.replace(anchor,`script-src 'self'"+(path.equals("/prototype/rar-worker-r49.js")?" 'wasm-unsafe-eval'":"")+"; worker-src`));
}
if(process.env.BOOKHAVEN_NATIVE_SAF==='1'){
 const host=join(target,'NativeGameLabActivity.java');writeFileSync(host,stageSafActivity(readFileSync(host,'utf8'),largeCbr));
 copyFileSync(join(lab,'SyntheticDocumentsProvider.java'),join(target,'SyntheticDocumentsProvider.java'));
 if(process.env.BOOKHAVEN_NATIVE_EPUB==='1'||process.env.BOOKHAVEN_NATIVE_CBZ||process.env.BOOKHAVEN_NATIVE_CBR||largeCbr){
  const provider=join(target,'SyntheticDocumentsProvider.java'),source=readFileSync(provider,'utf8'),anchor='FILES={"new.txt","new.pdf"}';
  if(source.split(anchor).length!==2)throw Error('EPUB provider preimage');writeFileSync(provider,source.replace(anchor,largeCbr?'FILES={"new.txt","new.pdf","new.cbr"}':process.env.BOOKHAVEN_NATIVE_CBR?'FILES={"new.txt","new.pdf","small4.cbr","small5.cbr"}':process.env.BOOKHAVEN_NATIVE_CBZ?'FILES={"new.txt","new.pdf","new.cbz"}':'FILES={"new.txt","new.pdf","new.epub"}'));
 }
 if(process.env.BOOKHAVEN_NATIVE_CBR){
  const hostSource=readFileSync(host,'utf8'),anchor="script-src 'self'; worker-src";
  if(hostSource.split(anchor).length!==2)throw Error('Worker CSP preimage');
  // Only the exact classic worker response needs WASM compilation, never the app document.
  writeFileSync(host,hostSource.replace(anchor,`script-src 'self'"+(path.equals("/prototype/rar-worker-r49.js")?" 'wasm-unsafe-eval'":"")+"; worker-src`));
 }
 if(process.env.BOOKHAVEN_NATIVE_COVER_TRACE==='1'){
  const channelFile=join(target,'SecureNativeChannel.java'),channelSource=readFileSync(channelFile,'utf8');
  const receiveAnchor='lastId=id;eventProxy=reply;',replyAnchor='admission.leave();';
  if(channelSource.split(receiveAnchor).length!==2||channelSource.split(replyAnchor).length!==2)throw Error('Bridge trace preimage');
  writeFileSync(channelFile,channelSource.replace(receiveAnchor,receiveAnchor+'Log.i("BH_BRIDGE_TRACE","received "+op+" id="+id);').replace(replyAnchor,replyAnchor+'Log.i("BH_BRIDGE_TRACE","reply id="+id+" ok="+success);'));
  const ownerFile=join(target,'GameStorageOwner.java'),ownerSource=readFileSync(ownerFile,'utf8'),call='Object value=port.invoke(op,args);';
  if(ownerSource.split(call).length!==2)throw Error('Queue trace preimage');writeFileSync(ownerFile,ownerSource.replace(call,'android.util.Log.i("BH_BRIDGE_TRACE","invoke "+op);'+call+'android.util.Log.i("BH_BRIDGE_TRACE","done "+op);'));
  const transport=join(prototype,'secure-native.mjs'),transportSource=readFileSync(transport,'utf8');
  writeFileSync(transport,transportSource.replace('const id=++sequence,request=JSON.stringify({nav,id,op,args});','const id=++sequence,request=JSON.stringify({nav,id,op,args});console.info("BH_BRIDGE_TRACE send "+op+" id="+id);').replace("finish(reply.id,reply.ok?'resolve':'reject'","console.info('BH_BRIDGE_TRACE received id='+reply.id+' ok='+reply.ok);finish(reply.id,reply.ok?'resolve':'reject'"));
  const hostSource=readFileSync(host,'utf8'),anchor='}catch(Exception e){return denied();}';if(hostSource.split(anchor).length!==2)throw Error('Range diagnostic host preimage');
  writeFileSync(host,hostSource.replace(anchor,'}catch(Exception e){if(path.startsWith("/__native_")){Throwable c=e;for(int i=0;c!=null&&i<3;i++,c=c.getCause())android.util.Log.i("BH_RANGE_TRACE",c.getClass().getSimpleName()+":"+c.getMessage());}return denied();}'));
 }
 copyFileSync(join(lab,'android-saf-chooser.mjs'),join(prototype,'android-fixture-chooser.mjs'));
 const screen=join(prototype,'library-screen.mjs'),original=readFileSync(screen,'utf8').replaceAll('\r\n','\n');
 if(createHash('sha1').update(`blob ${Buffer.byteLength(original)}\0`).update(original).digest('hex')!=='703e3cbcb29ba2e4ca7ca50b5108564eb00bdd24')throw Error('LAB library screen preimage');
 const register="input.onchange=()=>{const files=Array.from(input.files||[]);input.value='';if(files.length)workflow.startLocal(files);};";
 if(original.split(register).length!==2)throw Error('LAB selection anchor');
 writeFileSync(screen,"import {registerNativeSelection} from './android-fixture-chooser.mjs';\n"+original.replace(register,register+'\n  registerNativeSelection(input,files=>workflow.startLocal(files));'));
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
if(process.env.BOOKHAVEN_NATIVE_DRIVE==='1'){if(process.env.BOOKHAVEN_NATIVE_LEGACY_DERIVED!=='1'||(process.env.BOOKHAVEN_NATIVE_SAF&&process.env.BOOKHAVEN_NATIVE_COMBINED!=='1')||process.env.BOOKHAVEN_NATIVE_LEGACY_KILL)throw Error('Separate mixed Drive profile');stageNativeDrive(root,out);if(process.env.BOOKHAVEN_NATIVE_COMBINED==='1')stageCombinedNative(out);}
if(foreground&&process.env.BOOKHAVEN_NATIVE_COMBINED==='1'){
 const script=join(prototype,'native-game-composition.mjs');let s=readFileSync(script,'utf8');
 function patch(a,b){if(s.split(a).length!==2)throw Error('Composed capability preimage '+a);s=s.replace(a,b);}
 patch("import {installForegroundSpeech} from './foreground-game-speech.mjs';","import {installComposedHost} from './composed-native-facade.mjs';");
 patch('secure=serialStorageTransport(secure);','const authenticated=secure;secure=serialStorageTransport(authenticated);');
 patch('const drive=installNativeDrive(secure);','const drive=await installComposedHost(authenticated,secure,window);');
 writeFileSync(script,s);copyFileSync(join(lab,'composed-native-facade.mjs'),join(prototype,'composed-native-facade.mjs'));copyFileSync(join(lab,'offline-update-facade.mjs'),join(prototype,'offline-update-facade.mjs'));
 writeFileSync(join(out,'synthetic-composed-capabilities-enabled'),'1');
 if(updateStatus){
  s=readFileSync(script,'utf8');patch('installComposedHost(authenticated,secure,window)','installComposedHost(authenticated,secure,window,{updateStatus:true})');writeFileSync(script,s);
  const ui=join(prototype,'private-updates-ui.mjs');s=readFileSync(ui,'utf8');
  patch("if(state.state==='unlinked')add('lock','Vincular',()=>bridge.link());","if(state.state==='unlinked'&&typeof bridge.link==='function')add('lock','Vincular',()=>bridge.link());");
  writeFileSync(ui,s);
 }

}
if(process.env.BOOKHAVEN_NATIVE_COMBINED_WRITERS==='1'){
 if(process.env.BOOKHAVEN_NATIVE_COMBINED!=='1'||process.env.BOOKHAVEN_NATIVE_REPAIR!=='1')throw Error('Exact combined QA repair profile required');
 copyFileSync(join(lab,'CombinedWriter.java'),join(out,'src/lab/bookhaven/logical/CombinedWriter.java'));
 const host=join(target,'NativeGameLabActivity.java'),source=readFileSync(host,'utf8'),anchor='if(!PACKAGE.equals(getPackageName())){setContentView(new TextView(this));return;}';
 if(source.split(anchor).length!==2)throw Error('Combined writer host preimage');
 writeFileSync(host,source.replace(anchor,anchor+`if("qa27-contention-v1".equals(getIntent().getStringExtra("command"))){TextView label=new TextView(this);label.setText("COMBINED_WRITER_RUNNING");setContentView(label);new Thread(()->{String result;try{result=lab.bookhaven.logical.CombinedWriter.run(this);}catch(Exception e){result="FAIL "+e.getClass().getSimpleName()+" "+e.getMessage();}String finalResult=result;android.util.Log.i("BH_COMBINED_WRITER","FINAL "+result);runOnUiThread(()->label.setText("COMBINED_WRITER_"+finalResult));},"combined-writer-controller").start();return;}`));
 writeFileSync(join(out,'synthetic-combined-writers-enabled'),'1');
}
if(process.env.BOOKHAVEN_NATIVE_COMBINED_QUOTA==='1'){
 if(process.env.BOOKHAVEN_NATIVE_COMBINED!=='1'||process.env.BOOKHAVEN_NATIVE_REPAIR!=='1')throw Error('Exact combined profile required');
 copyFileSync(join(lab,'CombinedQuota.java'),join(out,'src/lab/bookhaven/logical/CombinedQuota.java'));
 const host=join(target,'NativeGameLabActivity.java'),source=readFileSync(host,'utf8'),anchor='if(!PACKAGE.equals(getPackageName())){setContentView(new TextView(this));return;}';
 if(source.split(anchor).length!==2)throw Error('Combined quota host preimage');
 writeFileSync(host,source.replace(anchor,anchor+`if("qa27-quota-v1".equals(getIntent().getStringExtra("command"))){TextView label=new TextView(this);label.setText("COMBINED_QUOTA_RUNNING");setContentView(label);new Thread(()->{String result;try{result=lab.bookhaven.logical.CombinedQuota.run(this);}catch(Exception e){result="FAIL "+e.getClass().getSimpleName()+" "+e.getMessage();}String finalResult=result;android.util.Log.i("BH_COMBINED_QUOTA","FINAL "+result);runOnUiThread(()->label.setText("COMBINED_QUOTA_"+finalResult));},"combined-quota-controller").start();return;}`));
 const store=join(out,'src/lab/bookhaven/logical/NormalizedStateStore.java');let sql=readFileSync(store,'utf8');
 for(const [a,b] of [
 ['private final SQLiteDatabase db;','public static final java.util.concurrent.atomic.AtomicBoolean QA_QUOTA=new java.util.concurrent.atomic.AtomicBoolean();private final SQLiteDatabase db;'],
 ['private void commit(long expected,State next,Receipt receipt,RestoreRecord restore)throws IOException{\n        db.beginTransaction();',`private void commit(long expected,State next,Receipt receipt,RestoreRecord restore)throws IOException{
        boolean quota=QA_QUOTA.getAndSet(false);long previousMax=quota?db.getMaximumSize():0;
        if(quota){long pages;try(Cursor c=db.rawQuery("PRAGMA page_count",null)){if(!c.moveToFirst())throw new IOException("Quota probe");pages=c.getLong(0);}long bytes=pages*db.getPageSize();if(bytes<=0)throw new IOException("Quota size");db.setMaximumSize(bytes);}
        db.beginTransaction();`],
 ['fault.phase("authority-before-commit");db.setTransactionSuccessful();',`fault.phase("authority-before-commit");if(quota){db.execSQL("CREATE TABLE qa_quota_probe(bytes BLOB)");db.execSQL("INSERT INTO qa_quota_probe VALUES(zeroblob(1048576))");throw new IOException("Quota unexpectedly fit");}db.setTransactionSuccessful();`],
 ['}catch(RuntimeException failure){throw new IOException("Logical transaction failed",failure);}finally{db.endTransaction();}',`}catch(RuntimeException failure){if(quota&&failure instanceof android.database.sqlite.SQLiteFullException)android.util.Log.i("BH_COMBINED_QUOTA","SQLITE_FULL");throw new IOException("Logical transaction failed",failure);}finally{try{db.endTransaction();}finally{if(quota)db.setMaximumSize(previousMax);}}`]
 ]){if(sql.split(a).length!==2)throw Error('Combined quota SQL preimage '+a.slice(0,50));sql=sql.replace(a,b);}
 writeFileSync(store,sql);writeFileSync(join(out,'synthetic-combined-quota-enabled'),'1');
}
if(process.env.BOOKHAVEN_NATIVE_RANGE_CBZ==='1'){
 if((!process.env.BOOKHAVEN_NATIVE_CBZ&&!largePdf&&!largeCbr)||process.env.BOOKHAVEN_NATIVE_SAF!=='1'||process.env.BOOKHAVEN_NATIVE_DRIVE||process.env.BOOKHAVEN_NATIVE_COMBINED)throw Error('Exact CBZ SAF range profile');
 function change(file,edits){let v=readFileSync(file,'utf8');for(const [old,next] of edits){if(v.split(old).length!==2)throw Error('Range stage preimage '+old.slice(0,60));v=v.replace(old,next);}writeFileSync(file,v);}
 change(join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java'),[['NATIVE_SOURCE_RANGES=false','NATIVE_SOURCE_RANGES=true'],['p->{},()->revoked);','p->{},()->revoked,true);']]);
 change(join(prototype,'game-native-authority.mjs'),[['NATIVE_SOURCE_RANGES=false','NATIVE_SOURCE_RANGES=true']]);
 change(join(target,'GameStorageOwner.java'),[['"librarySnapshot","libraryFixture"','"libraryOpenSourceRange","libraryIssueSourceRange","libraryCloseSourceRange","libraryCancelSourceRange","librarySnapshot","libraryFixture"'],['case "libraryReaderDelta":return n==7;','case "libraryIssueSourceRange":case "libraryReaderDelta":return n==7;'],['case "libraryMove":case "libraryRead":return n==4;','case "libraryCancelSourceRange":case "libraryOpenSourceRange":case "libraryMove":case "libraryRead":return n==4;'],['case "libraryFixture":case "libraryReleaseFixture":','case "libraryCloseSourceRange":case "libraryFixture":case "libraryReleaseFixture":']]);
 change(join(target,'NativeGameLabActivity.java'),[['path.startsWith("/__native_book/")||path.startsWith("/__native_selected/")','path.startsWith("/__native_book/")||path.startsWith("/__native_selected/")||path.startsWith("/__native_range/")'],['return new WebResourceResponse(res.mime,null,res.status,"Partial Content",res.headers,lease.body);','java.io.InputStream body=lease.body;if(path.startsWith("/__native_range/"))body=WebViewRangeInput.from(res.headers.get("Content-Range"),body);return new WebResourceResponse(res.mime,null,res.status,"Partial Content",res.headers,body);']]);
 if(process.env.BOOKHAVEN_NATIVE_LARGE_CBZ==='1'){
  stageLargeProfile(lab,out,prototype,largeName);
  change(join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java'),[['LARGE_SELECTED=false','LARGE_SELECTED=true']]);
  change(join(prototype,'game-native-authority.mjs'),[['LARGE_SELECTED=false','LARGE_SELECTED=true']]);
  change(join(target,'GameStorageOwner.java'),[['"libraryOpenSourceRange","libraryIssueSourceRange"','"libraryComicIndexRead","libraryComicIndexWrite","libraryStartLargeImport","libraryPollLargeImport","libraryIssueSelectedRange","librarySealSelectedRange","libraryOpenSourceRange","libraryIssueSourceRange"'],['case "libraryIssueSourceRange":case "libraryReaderDelta":return n==7;','case "libraryComicIndexRead":return n==4;case "libraryComicIndexWrite":case "libraryStartLargeImport":case "libraryIssueSelectedRange":return n==5;case "libraryPollLargeImport":return n==1;case "librarySealSelectedRange":return n==3;case "libraryIssueSourceRange":case "libraryReaderDelta":return n==7;']]);
  change(join(target,'NativeGameLabActivity.java'),[['path.startsWith("/__native_selected/")||path.startsWith("/__native_range/")','path.startsWith("/__native_selected/")||path.startsWith("/__native_selected_range/")||path.startsWith("/__native_range/")'],['if(path.startsWith("/__native_range/"))body=','if(path.startsWith("/__native_range/")||path.startsWith("/__native_selected_range/"))body='],['InputStream in=getContentResolver().openInputStream(SyntheticDocumentsProvider.uri(PACKAGE,name));',`InputStream in;if(name.equals("${largeProfile.fixtureName}")){android.os.ParcelFileDescriptor fd=getContentResolver().openFileDescriptor(SyntheticDocumentsProvider.uri(PACKAGE,name),"r");if(fd==null)throw new IOException("Missing selected descriptor");in=new android.os.ParcelFileDescriptor.AutoCloseInputStream(fd);}else in=getContentResolver().openInputStream(SyntheticDocumentsProvider.uri(PACKAGE,name));`]]);
  change(join(target,'SyntheticDocumentsProvider.java'),[['if(!root)try(InputStream in=',`if(!root&&"${largeProfile.fixtureName}".equals(id))row.add(DocumentsContract.Document.COLUMN_SIZE,${largeProfile.size}L);else if(!root)try(InputStream in=`],['n>4194304-total',`n>(id.equals("${largeProfile.fixtureName}")?${largeProfile.size}:4194304)-total`]]);
  if(largeCbr){
   change(join(prototype,'library-use-cases.mjs'),[["try{await repository.persist(state,token,mutation);}","try{return await repository.persist(state,token,mutation);}"],["catch{throw Error(message);}","catch(error){if(message.startsWith('No hay espacio'))throw Error(error?.message==='STORAGE_QUOTA'?message:'No se pudo confirmar el guardado del libro. Reabre BookHaven para verificar.');throw Error(message);}"],["await persist(next,'No hay espacio local suficiente para guardar este libro.'","const committed=await persist(next,'No hay espacio local suficiente para guardar este libro.'"],["return presentCommitted(async()=>{await afterCommit();applyState(next);});","return presentCommitted(async()=>{await afterCommit();applyState(committed??next);});"]]);
   change(join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java'),[['CBR_PACK=false','CBR_PACK=true']]);
   change(join(prototype,'game-native-authority.mjs'),[['CBR_PACK=false','CBR_PACK=true']]);
   change(join(target,'GameStorageOwner.java'),[['"librarySnapshot","libraryFixture"','"libraryCbrRestoreQuote","libraryStartCbrRestore","libraryCbrRestoreReceipt","libraryCbrRemove","libraryCbrCollect","libraryResumeCbrPending","libraryCbrOpen","libraryCbrCatalogue","libraryCbrIssue","libraryCbrClose","librarySnapshot","libraryFixture"'],['case "libraryComicIndexRead":return n==4;','case "libraryCbrOpen":case "libraryComicIndexRead":return n==4;case "libraryCbrCatalogue":return n==7;case "libraryCbrIssue":return n==9;case "libraryCbrRestoreQuote":case "libraryCbrClose":return n==6;case "libraryStartCbrRestore":return n==9;case "libraryCbrRestoreReceipt":return n==1;case "libraryResumeCbrPending":return n==2;case "libraryCbrRemove":return n==4;case "libraryCbrCollect":return n==3;']]);
   change(join(target,'NativeGameLabActivity.java'),[[ '},picker);','},picker,new GameCbrPreparer(this));'],['path.startsWith("/__native_range/")){','path.startsWith("/__native_range/")||path.startsWith("/__native_cbr_page/")){'],['||path.startsWith("/__native_selected_range/"))body=','||path.startsWith("/__native_selected_range/")||path.startsWith("/__native_cbr_page/"))body=']]);
   copyFileSync(join(lab,'GameCbrPreparer.java'),join(target,'GameCbrPreparer.java'));
   const cbr=join(out,'src/lab/bookhaven/cbr');mkdirSync(cbr,{recursive:true});
   for(const name of ['CbrService.java','CbrPipeReader.java'])copyFileSync(join(root,'labs/cbr-native-fd/android',name),join(cbr,name));
  }
  if(largePdf){
   change(join(out,'src/lab/bookhaven/logical/LogicalRepository.java'),[['size>ProfileLimits.maxBytes(kind)||!(FORMATS.contains(kind)','size>ProfileLimits.maxBytes(kind)&&!("pdf".equals(kind)&&size=='+largeProfile.size+'L&&"'+largeProfile.rawSha+'".equals(sha))||!(FORMATS.contains(kind)']]);
   change(join(out,'src/lab/bookhaven/MediaLab.java'),[['case "pdf": cap = 64 * MIB; break;','case "pdf": cap = size=='+largeProfile.size+'L&&"'+largeProfile.rawSha+'".equals(hash)?size:64*MIB; break;']]);
   change(join(out,'src/lab/bookhaven/logical/NormalizedSchema.java'),[["WHEN 'pdf' THEN 67108864","WHEN 'pdf' THEN CASE WHEN size="+largeProfile.size+" AND sha256='"+largeProfile.rawSha+"' THEN "+largeProfile.size+" ELSE 67108864 END"]]);
  }
  writeFileSync(join(out,largePdf?'synthetic-large-pdf-enabled':'synthetic-large-cbz-enabled'),'1');
 }
 copyFileSync(join(lab,'native-range-proof.mjs'),join(prototype,'native-range-proof.mjs'));
 if(process.env.BOOKHAVEN_NATIVE_COMIC_INDEX_FAULT==='1'){
  if(process.env.BOOKHAVEN_NATIVE_LARGE_CBZ!=='1'||process.env.BOOKHAVEN_NATIVE_RANGE_TRACE!=='1')throw Error('Exact synthetic cache fault profile');
  change(join(target,'GameStorageOwner.java'),[['"libraryComicIndexRead","libraryComicIndexWrite"','"libraryComicIndexFault","libraryComicIndexRead","libraryComicIndexWrite"'],['case "libraryComicIndexRead":return n==4;','case "libraryComicIndexFault":case "libraryComicIndexRead":return n==4;']]);
  const vertical=join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java');
  change(vertical,[['case "libraryComicIndexRead":return comicIndex(a,false);','case "libraryComicIndexFault":return comicIndexFault(a);case "libraryComicIndexRead":return comicIndex(a,false);'],['    private Object comicIndex(JSONArray a,boolean write)','    private Object comicIndexFault(JSONArray a)throws IOException,JSONException{arity(a,4);require(LARGE_SELECTED,"Fault scope");SourceRangeSession.Owner owner=new SourceRangeSession.Owner(navigation,uuid(a.get(1)),uuid(a.get(2)),uuid(a.get(3)),whole(a.get(0),MAX_REVISION-2));Book b=admitSourceOwner(owner);require(graphicPageCount(b)==LargeComicProfile.PAGES,"Fault source");store.damageComicIndex(owner,b,b.refs.get("source"));return true;}\n    private Object comicIndex(JSONArray a,boolean write)']]);
  change(join(out,'src/lab/bookhaven/logical/NormalizedStateStore.java'),[['    Object comicIndexRead(SourceRangeSession.Owner owner,Book book,Ref ref)','    void damageComicIndex(SourceRangeSession.Owner owner,Book book,Ref ref)throws IOException{db.beginTransaction();try{indexOwner(owner,book,ref);ContentValues v=new ContentValues();v.put("digest","0000000000000000000000000000000000000000000000000000000000000000");if(db.update("lab_comic_index",v,"entry_id=? AND incarnation=? AND source_id=? AND source_hash=?",new String[]{owner.entry.toString(),owner.incarnation.toString(),owner.media.toString(),ref.sha})!=1)throw new IOException("Missing exact cache row");db.setTransactionSuccessful();}finally{db.endTransaction();}}\n    Object comicIndexRead(SourceRangeSession.Owner owner,Book book,Ref ref)']]);
  const proofAnchor="console.info('BH_COMIC_INDEX_NEGATIVES_PASS cache='+Boolean(after));";
  change(join(prototype,'native-range-proof.mjs'),[[proofAnchor,proofAnchor+"if(!localStorage.getItem('bh-native-lab-cache-fault-v1')){insist(Boolean(after),'Expected exact cache');insist(await call('libraryComicIndexFault',...owner)===true,'Cache fault failed');insist(await call('libraryComicIndexRead',...owner)===null,'Damaged cache accepted');insist(JSON.stringify(await call('librarySnapshot'))===JSON.stringify(s),'Cache fault changed authority');localStorage.setItem('bh-native-lab-cache-fault-v1','1');console.info('BH_COMIC_INDEX_CORRUPT_PASS');}"]]);
 }

 if(!largeCbr)change(join(prototype,'native-game-composition.mjs'),[['await activate(secure,localStorage);authority=',"await activate(secure,localStorage);await (await import('./native-range-proof.mjs')).verifyNativeRanges(secure);authority="]]);
 if(process.env.BOOKHAVEN_NATIVE_RANGE_TRACE==='1'){
  change(join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java'),[['RANGE_METRICS=false','RANGE_METRICS=true']]);
  change(join(prototype,'game-native-authority.mjs'),[["const response=await fetcher(route+token,","console.info('BH_LARGE_RANGE_FETCH '+offset+' '+count);const response=await fetcher(route+token,"]]);
  change(join(prototype,'native-game-composition.mjs'),[["await (await import('./native-range-proof.mjs')).verifyNativeRanges(secure);","await (await import('./native-range-proof.mjs')).verifyNativeRanges(secure).catch(error=>{console.info('BH_LARGE_COLD_PROOF_ERROR '+String(error.message).slice(0,120));throw error;});"]]);
  change(join(target,'GameStorageOwner.java'),[['Object value=port.invoke(op,args);','if(op.contains("SourceRange"))android.util.Log.i("BH_NATIVE_RANGE","INVOKE "+op);Object value=port.invoke(op,args);if(op.contains("SourceRange"))android.util.Log.i("BH_NATIVE_RANGE","ACK "+op);']]);
  if(largePdf)change(join(target,'GameStorageOwner.java'),[['android.util.Log.i("BH_NATIVE_GAME","STORAGE_FAILURE "+failure.getClass().getSimpleName());','android.util.Log.i("BH_NATIVE_GAME","STORAGE_FAILURE "+op+" "+failure.getClass().getSimpleName());for(Throwable c=failure;c!=null;c=c.getCause())android.util.Log.i("BH_PDF_RANGE_DIAG",c.getClass().getSimpleName()+" "+String.valueOf(c.getMessage()).replaceAll("[^a-zA-Z0-9 _:=<>.-]","?").substring(0,Math.min(180,String.valueOf(c.getMessage()).length())));']]);
  change(join(target,'NativeGameLabActivity.java'),[['}catch(Exception e){return denied();}','}catch(Exception e){if(path.startsWith("/__native_range/")){Throwable cause=e;for(int i=0;cause!=null&&i<4;i++,cause=cause.getCause())android.util.Log.i("BH_NATIVE_RANGE","DENIED "+cause.getClass().getSimpleName()+" "+cause.getMessage());}return denied();}']]);
  change(join(prototype,'game-native-authority.mjs'),[["console.info('BH_NATIVE_RANGE_QA requests='+requests);return decoded.pages;}","console.info('BH_NATIVE_RANGE_QA requests='+requests);return decoded.pages;}catch(error){console.info('BH_NATIVE_RANGE_ERROR '+error.message);throw error;}"]]);
  change(join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java'),[["return new RangeResponse(binding.ref,start,length,stream);","android.util.Log.i(\"BH_NATIVE_RANGE\",\"OPEN_WINDOW \"+start+\" \"+length);return new RangeResponse(binding.ref,start,length,stream);"]]);
  change(join(target,'GameStorageOwner.java'),[["body=new BoundedRangeInput(response.body,Long.parseLong(response.headers.get(\"Content-Length\")),ticket::cancel);","java.io.InputStream diagnostic=new java.io.FilterInputStream(response.body){@Override public int read()throws IOException{try{return super.read();}catch(IOException failure){android.util.Log.i(\"BH_NATIVE_RANGE\",\"BODY_FAILURE \"+failure.getMessage());throw failure;}}@Override public int read(byte[] b,int off,int n)throws IOException{try{return super.read(b,off,n);}catch(IOException failure){android.util.Log.i(\"BH_NATIVE_RANGE\",\"BODY_FAILURE \"+failure.getMessage());throw failure;}}};body=new BoundedRangeInput(diagnostic,Long.parseLong(response.headers.get(\"Content-Length\")),ticket::cancel);"]]);
  change(join(prototype,'game-native-authority.mjs'),[["const response=await fetcher('/__native_range/'+token.token,","console.info('BH_NATIVE_RANGE_FETCH '+offset+' '+count);const response=await fetcher('/__native_range/'+token.token,"]]);
  change(join(prototype,'comic-reader.mjs'),[["}catch{if(!dead)status.textContent=pdfMode?","}catch(error){console.info('BH_NATIVE_READER_ERROR '+error.message);if(!dead)status.textContent=pdfMode?"]]);
  change(join(prototype,'native-range-proof.mjs'),[["}catch(error){await call('libraryCloseSourceRange',source.handle).catch(()=>{});throw error;}","}catch(error){console.info('BH_NATIVE_RANGE_PROOF_ERROR '+error.message);await call('libraryCloseSourceRange',source.handle).catch(()=>{});throw error;}"]]);
 }
 writeFileSync(join(out,'synthetic-range-cbz-enabled'),'1');
}
if(process.env.BOOKHAVEN_NATIVE_CBR_RASTER==='1'&&process.env.BOOKHAVEN_NATIVE_CBR_PHASE!=='1')throw Error('CBR raster requires exact phase diagnostic');
if(process.env.BOOKHAVEN_NATIVE_CBR_PHASE==='1'){if(!largeCbr)throw Error('Exact CBR phase profile');const {stageCbrPhaseDiagnostic}=await import('./stage-cbr-phase-diagnostic.mjs');stageCbrPhaseDiagnostic(out);}
if(process.env.BOOKHAVEN_NATIVE_PDF_WARM_DIAGNOSTIC==='1'){if(!foreground||!updateStatus||process.env.BOOKHAVEN_NATIVE_COMBINED!=='1'||process.env.BOOKHAVEN_NATIVE_RANGE_CBZ)throw Error('Exact composed warm PDF diagnostic');const {stagePdfWarmDiagnostic}=await import('./stage-pdf-warm-diagnostic.mjs');stagePdfWarmDiagnostic(out);}
if(process.env.BOOKHAVEN_NATIVE_READER_PROJECTION==='1'){
 const port=join(out,'src/lab/bookhaven/logical/VerticalStoragePort.java');let source=readFileSync(port,'utf8');
 const marker='READER_PROJECTION=false';
 if(source.split(marker).length!==2)throw Error('Native reader projection stage anchor');
 writeFileSync(port,source.replace(marker,'READER_PROJECTION=true'));writeFileSync(join(out,'synthetic-reader-projection-enabled'),'1');
}
console.log('PASS staged actual game + native SQLite source (not runtime)');

mkdirSync(join(assets,'motion-assets'),{recursive:true});writeFileSync(join(assets,'motion-assets/flow-manifest.json'),'{"schema":1,"clips":{}}');
mkdirSync(join(assets,'assets/r24'),{recursive:true});writeFileSync(join(assets,'assets/r24/asset-manifest.json'),JSON.stringify({schema:1,cabinet:{width:904,height:1482,carcass:'assets/cabinet/synthetic-carcass.png',doorLeft:{file:'assets/cabinet/synthetic-left.png',closedRect:[60,180,392,960],pivotInDoorNormalized:[0,.5],swingDeg:-105},doorRight:{file:'assets/cabinet/synthetic-right.png',closedRect:[452,180,392,960],pivotInDoorNormalized:[1,.5],swingDeg:105},shelfOpenings:[200,520,840].map(y=>({rect:[80,y,744,300],baseY:y+300}))}}));
