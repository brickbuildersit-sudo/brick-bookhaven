import {LARGE_PROFILE} from './native-large-profile.mjs';
import {openNativeCbrPages} from './native-cbr-pages.mjs';
// Explicit staged-game LAB authority. Web/retail never imports this module.
import {createMutationCoordinator} from './library-mutation.mjs';
import {createBookImporter} from './library-import.mjs';
import {planImportCommit} from './shelf-storage.mjs';
import {planRemoval} from './shelf-organization.mjs';
import {createPdfPreparationRunner} from './pdf-audio.mjs';
import {searchDocument} from './reader-document.mjs';
import {readLocalBook,openPdfBlob,openPdfRangeSource,readPdfMetadata} from './local-books.mjs';
import {decodeComic,decodeComicZipSource,openComicZipIndex} from './comic-library.mjs';
import {decodeLegacyDerived} from './legacy-derived.mjs';
import {inspectCoverBlob} from './cover-processing.mjs';
import {createBookHydrator} from './book-hydrator.mjs';
import {contentFingerprint} from './content-fingerprint.mjs';
import {createReaderStorage} from './reader-storage-port.mjs';
import {serialStorageTransport,readGrantWithRetry,openSourceRangeWithRetry,closeSourceRangeRecover,cancelSourceRange,readExactNativeRange} from './serial-storage-transport.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HASH=/^[0-9a-f]{64}$/;
const MAX=4*1024*1024,DERIVED_COVER=false,DERIVED_TRANSCRIPT=false,LEGACY_DERIVED=false,NATIVE_SOURCE_RANGES=false,LARGE_SELECTED=false,CBR_PACK=false;
const {size:LARGE_SIZE,rawSha:LARGE_RAW,fingerprint:LARGE_FINGERPRINT}=LARGE_PROFILE;
const isLarge=row=>LARGE_SELECTED&&row?.record?.format===LARGE_PROFILE.kind&&row.size===LARGE_SIZE&&row.hash===LARGE_RAW&&row.record.contentHash===LARGE_FINGERPRINT;
const COVER_HASH='933678b10b7964e1771ef4ba9964846c8ac3ee07485b1865784935ce32c53c6a',COVER_SIZE=57153;
const MAX_REPLY=192*1024,MAX_RECORD=8192;
const SETTINGS='bh-native-game-lab-settings',IMPORT_INTENT='bh-native-game-import-intent-v1';
const settingsKeys=['motion','fire','window','windowOpen','chair','telescope','decorItems','packSettings','chispas'];
const fixtureNames=new Set(['legacy.txt','legacy.pdf','new.txt','new.pdf','new.epub','new.cbz','small4.cbr','small5.cbr']);if(CBR_PACK)fixtureNames.add('new.cbr');
const fail=(message)=>{throw Error(message);};
const require=(v,m)=>{if(!v)fail(m);};
const copy=v=>structuredClone(v);
const mediaKey=b=>b.pdfKey||b.textKey||b.comicKey;
const sourceMime=kind=>kind==='pdf'?'application/pdf':kind==='epub'?'application/epub+zip':kind==='cbz'?'application/vnd.comicbook+zip':kind==='cbr'?'application/vnd.comicbook-rar':'text/plain';
const integer=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
function record(book){const result={...book};for(const key of ['content','structure','nativeSha','nativeSize','textUnavailable','hasStructure'])delete result[key];return result;}
function canon(value){if(Array.isArray(value))return value.map(canon);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canon(value[k])]));return value;}
const same=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));
// In this local-only fixture profile, an absent override and an explicit empty
// override both mean no collection. Never erase source-path intent or raw migration metadata.
function collectionComparable(b){const value={...b};if(!Object.hasOwn(value,'collectionPath')&&Array.isArray(value.collectionPathOverride)&&value.collectionPathOverride.length===0)delete value.collectionPathOverride;return value;}
export function sameCollectionRecord(a,b){return same(collectionComparable(a),collectionComparable(b));}
function settingsProjection(state){return Object.fromEntries(settingsKeys.filter(k=>Object.hasOwn(state,k)).map(k=>[k,state[k]]));}
function readSettings(storage){try{return JSON.parse(storage.getItem(SETTINGS)||'{}');}catch{return {};}}
function checkedRow(row){
 const b=row?.record;require(b&&UUID.test(b.entryId)&&UUID.test(b.incarnation)&&UUID.test(mediaKey(b)),'Bad native identity');
 require(['txt','pdf','epub','cbz','cbr'].includes(b.format)&&HASH.test(row.hash)&&(b.contentHash===row.hash||isLarge(row)||LEGACY_DERIVED&&b.sourceRepresentation==='legacy-derived-v1'&&HASH.test(b.contentHash)&&b.legacyDerivedHash===row.hash)&&(b.format==='pdf'?UUID.test(b.pdfKey)&&!b.textKey&&!b.comicKey:['cbz','cbr'].includes(b.format)?UUID.test(b.comicKey)&&!b.pdfKey&&!b.textKey:UUID.test(b.textKey)&&!b.pdfKey&&!b.comicKey),'Bad native source');
 const hasCover=Object.hasOwn(b,'coverFront');
 if(b.sourceRepresentation==='legacy-derived-v1'){
  const sides=['front','back'].filter(role=>b[role==='front'?'coverFront':'coverBack']);require(Object.keys(b.legacyCoverManifest||{}).length===sides.length,'Legacy cover manifest');
  for(const role of sides){const key=b[role==='front'?'coverFront':'coverBack'],c=b.legacyCoverManifest[role];require(UUID.test(key)&&c.key===key&&HASH.test(c.sha256)&&integer(c.size,350*1024)&&c.size>0,'Legacy cover witness');}
 }else require(['coverFrontColor','coverFrontKind','coverFrontHash','coverFrontSize','coverFrontSourceHash','coverFrontSourcePage'].every(k=>Object.hasOwn(b,k)===hasCover),'Incomplete cover witness');
 if(hasCover&&b.sourceRepresentation!=='legacy-derived-v1')require(DERIVED_COVER&&b.format==='cbz'&&UUID.test(b.coverFront)&&b.coverFront!==mediaKey(b)&&b.coverFrontHash===COVER_HASH&&b.coverFrontSize===COVER_SIZE&&b.coverFrontSourceHash===row.hash&&b.coverFrontSourcePage===1&&b.coverFrontKind==='embedded'&&/^#[0-9a-f]{6}$/i.test(b.coverFrontColor),'Invalid cover witness');
 require((integer(row.size,MAX)||isLarge(row))&&row.size>0&&integer(row.page,1200),'Bad native size/page');
 require(row.reader&&typeof row.reader==='object'&&!Array.isArray(row.reader)&&Object.keys(row.reader).every(k=>['text','graphic'].includes(k)),'Bad reader record');
 require(new TextEncoder().encode(JSON.stringify(b)).length<=MAX_RECORD&&new TextEncoder().encode(JSON.stringify(row.reader||{})).length<=MAX_RECORD,'Bounded row exceeded');
 return row;
}
function checkedSnapshot(r){
 require(r?.mode==='ACTIVE'&&r.pending===0&&integer(r.revision)&&Array.isArray(r.books)&&r.books.length<=4,'Native authority unavailable');
 require(new TextEncoder().encode(JSON.stringify(r)).length<=MAX_REPLY,'Bounded snapshot exceeded');
 const rows=r.books.map(checkedRow),media=rows.flatMap(x=>[mediaKey(x.record),x.record.coverFront,x.record.coverBack].filter(Boolean));require(new Set(rows.map(x=>x.record.entryId)).size===rows.length&&new Set(media).size===media.length,'Duplicate native identity or media');
 return {...r,books:rows};
}
function projection(snapshot,settings){
 const books=snapshot.books.map(row=>({...row.record,content:'',nativeSha:row.hash,nativeSize:row.size})),positions={},pdfPositions={};
 books.forEach((b,i)=>{if(b.pdfKey)pdfPositions[b.pdfKey]=snapshot.books[i].page;else positions[i]=snapshot.books[i].page;});
 const selected=books.findIndex(b=>b.entryId===settings.selectedEntryId),bookIndex=Math.max(0,selected);
 return {...settingsProjection(settings),books,bookIndex,page:positions[bookIndex]||0,positions,pdfPositions,bookmarks:{},removedProgress:{},identityVersion:1,mutationRevision:snapshot.revision};
}
function findRow(snapshot,b){const row=snapshot.books.find(x=>x.record.entryId===b.entryId&&x.record.incarnation===b.incarnation);require(row&&same(mediaKey(row.record),mediaKey(b)),'Stale or unknown native book');return row;}
function collectionChange(old,b){const prior=record(old),next=record(b);delete prior.collectionPathOverride;delete next.collectionPathOverride;return same(prior,next);}
function validateRecord(value){require(value&&typeof value==='object'&&!Array.isArray(value)&&new TextEncoder().encode(JSON.stringify(value)).length<=MAX_RECORD,'Reader record too large');return copy(value);}
function checkedPath(path){require(Array.isArray(path)&&path.length<=16&&path.every(p=>p&&Object.keys(p).length===2&&typeof p.id==='string'&&p.id.length<=128&&typeof p.title==='string'&&p.title.length<=80),'Bad collection path');return copy(path);}
async function boundedBody(response,size){
 const reader=response.body?.getReader();require(reader,'Native stream unavailable');let bytes=0;const chunks=[];
 try{while(true){const {value,done}=await reader.read();if(done)break;require(value.byteLength<=size-bytes,'Native range oversized');bytes+=value.byteLength;chunks.push(value);}require(bytes===size,'Native range truncated');return new Blob(chunks);}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
function pageFor(state,b,index){return b.pdfKey?(state.pdfPositions[b.pdfKey]??1):(state.positions[index]??0);}

function checkImportResult(next,intent){
 const b=intent.record,prior=intent.prior,actual=findRow(next,b);
 require(next.revision===intent.revision+2&&same(actual.record,b)&&actual.page===intent.page&&actual.hash===intent.hash&&actual.size===intent.size&&same(actual.reader,intent.version===2?intent.reader:{})&&next.books.length===prior.length+1,'Import canonical result mismatch');
 require(prior.every(row=>same(row,findRow(next,row.record))),'Import changed unrelated entry');
 return next;
}
function checkedIntent(raw){
 const x=JSON.parse(raw);require(x&&((x.version===1&&Object.keys(x).length===9)||(CBR_PACK&&x.version===2&&Object.keys(x).length===13&&UUID.test(x.removal)&&UUID.test(x.oldEntry)&&UUID.test(x.oldIncarnation)))&&UUID.test(x.opId)&&fixtureNames.has(x.name)&&HASH.test(x.hash)&&integer(x.revision)&&(integer(x.size,MAX)||isLarge({record:x.record,size:x.size,hash:x.hash}))&&x.size>0,'Invalid import intent');
 checkedRow({record:x.record,reader:x.version===2?x.reader:{},hash:x.hash,size:x.size,page:x.page});
 if(x.version===2)require(x.record.format==='cbr'&&isLarge({record:x.record,size:x.size,hash:x.hash})&&x.oldEntry!==x.record.entryId&&x.oldIncarnation!==x.record.incarnation,'Invalid retired CBR intent');
 require(Array.isArray(x.prior)&&x.prior.length<4&&x.prior.every(checkedRow),'Invalid previous catalog');
 return x;
}
async function verifyCbrRestoreReceipt(secure,intent){
 if(intent.version!==2)return;
 const r=await secure.call('libraryCbrRestoreReceipt',intent.opId),b=intent.record;
 require(r?.kind==='cbr-restore'&&r.opId===intent.opId&&r.removal===intent.removal&&r.oldEntry===intent.oldEntry&&r.oldIncarnation===intent.oldIncarnation,'CBR restore receipt identity');
 require(r.entryId===b.entryId&&r.incarnation===b.incarnation&&r.media===mediaKey(b)&&r.revision===intent.revision+2&&r.hash===intent.hash&&r.size===intent.size,'CBR restore receipt result');
}
async function recoverImport(secure,storage){
 const current=await secure.call('librarySnapshot'),raw=storage.getItem(IMPORT_INTENT);
 let intent=raw?checkedIntent(raw):null;
 if(current.mode==='ACTIVE'&&current.pending===1){
  const canonical=checkedIntent(JSON.stringify(await secure.call('libraryPendingImport',current.revision)));
  require(canonical.revision+1===current.revision,'Pending native revision mismatch');
  require(!intent||same(intent,canonical),'Browser and native intent conflict');
  intent=canonical;
 }
 if(!intent)return checkedSnapshot(current);
 if(current.mode==='ACTIVE'&&current.pending===0&&current.revision===intent.revision+2){
  const result=checkImportResult(checkedSnapshot(current),intent);await verifyCbrRestoreReceipt(secure,intent);storage.removeItem(IMPORT_INTENT);return result;
 }
 require(current.mode==='ACTIVE'&&current.books.length===intent.prior.length&&intent.prior.every(row=>same(row,findRow(current,row.record))),'Pending import unrelated mutation');
 require(current.pending===1&&current.revision===intent.revision+1||current.pending===0&&current.revision===intent.revision,'Unknown pending revision');
 if(CBR_PACK&&intent.record.format==='cbr'&&current.pending===1&&isLarge({record:intent.record,size:intent.size,hash:intent.hash})){
  const next=checkedSnapshot(await secure.call('libraryResumeCbrPending',current.revision,intent.opId));checkImportResult(next,intent);await verifyCbrRestoreReceipt(secure,intent);storage.removeItem(IMPORT_INTENT);return next;
 }
 require(!isLarge({record:intent.record,size:intent.size,hash:intent.hash}),'Selección original grande requerida para recuperar; no se reabre por nombre.');
 const fixture=await secure.call('libraryFixture',intent.name);
 try{
  require(UUID.test(fixture.token)&&fixture.hash===intent.hash&&fixture.size===intent.size,'Pending source mismatch');
  const next=checkedSnapshot(await secure.call(current.pending?'libraryResumeImport':'libraryImport',intent.revision,intent.record,fixture.token,intent.page,intent.opId));
  checkImportResult(next,intent);storage.removeItem(IMPORT_INTENT);return next;
 }finally{if(UUID.test(fixture?.token))await secure.call('libraryReleaseFixture',fixture.token).catch(()=>{});}
}

export async function createNativeGameAuthority({secure,storage,locks=globalThis.navigator?.locks,fetcher=fetch,notify=()=>{},writeState=()=>{},projectReaderDelta=false}){
 require(typeof secure?.call==='function'&&storage,'Explicit LAB transport required');secure=serialStorageTransport(secure);
 const coordinator=createMutationCoordinator(locks),prefs=createReaderStorage(storage);
 const selections=new WeakMap();
 let snapshot=await coordinator.run(()=>recoverImport(secure,storage)),settings=readSettings(storage),blocked=null,staged=null,closed=false,pendingReader=0;
 function verifyOpen(){if(closed||blocked)throw blocked||Error('Native lab closed');}
 async function moveCommand(b,row){
  verifyOpen();const previous=snapshot,revision=previous.revision,path=checkedPath(b.collectionPathOverride||[]);
  const expected=record(b);require(new TextEncoder().encode(JSON.stringify(expected)).length<=MAX_RECORD,'Projected metadata too large');
  const receipt=await secure.call('libraryMove',revision,b.entryId,b.incarnation,path);
  verifyOpen();require(receipt?.entryId===b.entryId&&receipt.incarnation===b.incarnation&&receipt.kind==='move'&&receipt.revision===revision+1,'Move receipt mismatch');
  const next=checkedSnapshot(await secure.call('librarySnapshot'));verifyOpen();
  require(next.revision===revision+1&&next.books.length===previous.books.length,'Move reconciliation revision');
  const moved=findRow(next,b);
  require(sameCollectionRecord(moved.record,expected)&&moved.page===row.page&&same(moved.reader,row.reader)&&moved.hash===row.hash&&moved.size===row.size,'Move reconciliation mismatch');
  require(previous.books.every(old=>old.record.entryId===b.entryId||same(old,findRow(next,old.record))),'Unrelated book changed');
  snapshot=next;return moved;
 }
 async function readerDelta(row,page,kind,value){
  verifyOpen();const previous=snapshot,revision=previous.revision,opId=crypto.randomUUID(),b=row.record;
  const receipt=await secure.call(projectReaderDelta?'libraryReaderDeltaProjection':'libraryReaderDelta',revision,b.entryId,b.incarnation,page,kind,value,opId);
  verifyOpen();require(receipt&&receipt.opId===opId&&receipt.entryId===b.entryId&&receipt.incarnation===b.incarnation&&receipt.revision===revision+1&&receipt.kind===kind,'Reader receipt mismatch');
  const next=checkedSnapshot(projectReaderDelta&&Object.hasOwn(receipt,'projection')?receipt.projection:await secure.call('librarySnapshot')),expected=kind==='page'?row.reader:{...row.reader,[kind]:value};
  verifyOpen();require(next.revision===revision+1&&next.books.length===previous.books.length,'Reader reconciliation revision');
  const actual=findRow(next,b);
  require(actual.page===page&&same(actual.reader,expected)&&same(actual.record,row.record)&&actual.hash===row.hash&&actual.size===row.size,'Reader reconciliation mismatch');
  require(previous.books.every(old=>old.record.entryId===b.entryId||same(old,findRow(next,old.record))),'Unrelated book changed');
  snapshot=next;return actual;
 }
 function failClosed(error){blocked=error;notify(error);}
 const runMutation=action=>coordinator.run(token=>{verifyOpen();return action(token);});
 function storePreferences(state){
  const b=state.books[state.bookIndex];settings={...settingsProjection(state),selectedEntryId:b?.entryId||null};
  try{storage.setItem(SETTINGS,JSON.stringify(settings));}catch(error){notify(new Error('No se pudo guardar la preferencia local.',{cause:error}));}
 }
 async function pollLargeImport(args,operation,restore=false){
   let status=await secure.call(restore?'libraryStartCbrRestore':'libraryStartLargeImport',...args);const deadline=performance.now()+240000;
   while(performance.now()<deadline){
    verifyOpen();require(status?.opId===operation,'Large operation receipt mismatch');
    if(status.status==='COMMITTED')return status.snapshot;
    require(status.status==='PENDING','Large operation status');await new Promise(resolve=>setTimeout(resolve,500));
    status=await secure.call('libraryPollLargeImport',operation);
   }
   throw Error('Large operation confirmation pending');
 }
 async function importChange(state){
  const b=state.books.at(-1);require(staged&&b.contentHash===(staged.fixture.fingerprint||staged.fixture.hash),'Synthetic source fingerprint mismatch');
  require(state.books.slice(0,-1).every((book,i)=>sameCollectionRecord(record(book),snapshot.books[i].record)),'Import changed an existing book');
  let intent={version:1,opId:crypto.randomUUID(),revision:snapshot.revision,prior:copy(snapshot.books),page:pageFor(state,b,state.books.length-1),record:record(b),hash:staged.fixture.hash,size:staged.fixture.size,name:staged.file.name};
  if(CBR_PACK&&b.format==='cbr'&&selections.has(staged.file)){
   const quote=await secure.call('libraryCbrRestoreQuote',intent.revision,staged.fixture.token,intent.opId,b.entryId,b.incarnation,mediaKey(b));verifyOpen();
   if(quote!==null){const proposed=checkedIntent(JSON.stringify(quote));require(proposed.version===2&&proposed.opId===intent.opId&&proposed.revision===intent.revision&&same(proposed.prior,intent.prior),'CBR restore quote stale');
    require(proposed.hash===intent.hash&&proposed.size===intent.size&&proposed.name===intent.name&&proposed.record.entryId===b.entryId&&proposed.record.incarnation===b.incarnation&&mediaKey(proposed.record)===mediaKey(b),'CBR restore quote source mismatch');intent=proposed;}
  }
  require(!storage.getItem(IMPORT_INTENT),'Pending import intent exists');storage.setItem(IMPORT_INTENT,JSON.stringify(intent));
  const args=intent.version===2?[intent.revision,staged.fixture.token,intent.opId,intent.record.entryId,intent.record.incarnation,mediaKey(intent.record),intent.removal,intent.oldEntry,intent.oldIncarnation]:[intent.revision,intent.record,staged.fixture.token,intent.page,intent.opId];
  const next=checkedSnapshot(selections.has(staged.file)?await pollLargeImport(args,intent.opId,intent.version===2):await secure.call('libraryImport',...args));
  verifyOpen();checkImportResult(next,intent);await verifyCbrRestoreReceipt(secure,intent);verifyOpen();snapshot=next;storage.removeItem(IMPORT_INTENT);
  if(staged.index)await saveComicIndex(findRow(snapshot,b),staged.index);
 }
 async function removeCbrChange(state){
  verifyOpen();const previous=snapshot;require(CBR_PACK&&state.books.length===previous.books.length-1,'CBR removal count');
  const remaining=new Set(state.books.map(b=>b.entryId)),removed=previous.books.filter(row=>!remaining.has(row.record.entryId));
  require(removed.length===1&&isLarge(removed[0])&&removed[0].record.format==='cbr','Exact packed CBR removal');
  for(const [i,b] of state.books.entries()){const old=findRow(previous,b);require(sameCollectionRecord(record(b),old.record)&&pageFor(state,b,i)===old.page,'Removal changed unrelated book');}
  const b=removed[0].record,op=crypto.randomUUID(),args=[previous.revision,b.entryId,b.incarnation,op];let receipt;
  try{receipt=await secure.call('libraryCbrRemove',...args);}catch(error){if(error.message!=='BRIDGE_TIMEOUT')throw error;verifyOpen();receipt=await secure.call('libraryCbrRemove',...args);}
  verifyOpen();require(receipt?.opId===op&&receipt.entryId===b.entryId&&receipt.incarnation===b.incarnation&&receipt.kind==='remove'&&receipt.revision===previous.revision+1,'CBR unconfirmed removal');
  const next=checkedSnapshot(await secure.call('librarySnapshot'));verifyOpen();require(next.revision===previous.revision+1&&next.books.length===state.books.length&&!next.books.some(r=>r.record.entryId===b.entryId),'CBR removal reconciliation');
  require(previous.books.every(row=>row.record.entryId===b.entryId||same(row,findRow(next,row.record))),'CBR unrelated entry changed');snapshot=next;
 }
 function stageCbrRemoval(state,book,identity,demo){require(CBR_PACK&&book.format==='cbr','LAB removal disabled');return planRemoval(state,book,identity,demo);}
 async function collectCbr(book){
  verifyOpen();if(!CBR_PACK||book?.format!=='cbr')return false;
  try{return await secure.call('libraryCbrCollect',snapshot.revision,book.entryId,book.incarnation)===true;}
  catch(error){notify(error);return false;}
 }
 async function existingChange(state){
  require(state.books.length===snapshot.books.length,'Unsupported native removal');
  for(let i=0;i<state.books.length;i++){
   const b=state.books[i],old=findRow(snapshot,b);
   if(!sameCollectionRecord(record(b),old.record)){
    require(collectionChange(old.record,b),'Unsupported native metadata mutation');
    await moveCommand(b,old);
    const moved=findRow(snapshot,b);require(sameCollectionRecord(moved.record,record(b))&&moved.page===old.page&&same(moved.reader,old.reader),'Collection canonical receipt mismatch');
   }
   const row=findRow(snapshot,b),at=pageFor(state,b,i);require(integer(at,1200),'Invalid page');
   if(row.page!==at){await readerDelta(row,at,'page',null);const actual=findRow(snapshot,b);require(actual.page===at&&same(actual.record,row.record)&&same(actual.reader,row.reader),'Progress canonical receipt mismatch');}
  }
 }
 async function persist(state,token){
  coordinator.assertHeld(token);verifyOpen();
  try{if(staged&&state.books.length===snapshot.books.length+1)await importChange(state);else if(CBR_PACK&&state.books.length===snapshot.books.length-1)await removeCbrChange(state);else await existingChange(state);storePreferences(state);return projection(snapshot,settings);}
  catch(error){failClosed(error);throw error;}
 }
 let rangeTail=Promise.resolve();
 function readMedia(b,key,size,hash,mime){
  const task=rangeTail.then(async()=>{verifyOpen();const row=findRow(snapshot,b);require(row.record.entryId===b.entryId,'Native owner');
   const revision=snapshot.revision,current=()=>!closed&&!blocked&&snapshot.revision===revision&&snapshot.books.some(x=>x.record.entryId===b.entryId&&x.record.incarnation===b.incarnation&&same(x,row));
   const grant=await readGrantWithRetry(secure,[revision,b.entryId,b.incarnation,key],current);verifyOpen();require(UUID.test(grant?.token)&&grant.size===size,'Bad native read ticket');
   const response=await fetcher('/__native_book/'+grant.token,{headers:{Range:`bytes=0-${size-1}`},cache:'no-store'});
   require(response.status===206&&response.headers.get('Content-Range')===`bytes 0-${size-1}/${size}`,'Native range missing');
   const body=await boundedBody(response,size);verifyOpen();const blob=new Blob([body],{type:mime});
   require(await contentFingerprint(blob)===hash,'Native media hash mismatch');verifyOpen();return blob;
  });rangeTail=task.catch(()=>{});return task;
 }
 async function decodeRangeComic(row){
  const task=rangeTail.then(async()=>{
   verifyOpen();const revision=snapshot.revision,b=row.record,key=mediaKey(b),owner=[revision,b.entryId,b.incarnation,key];
   const current=()=>!closed&&!blocked&&snapshot.revision===revision&&snapshot.books.some(x=>same(x,row));
   const grant=await openSourceRangeWithRetry(secure,owner,current,undefined,()=>console.info('BH_RANGE_OPEN_RETRY'));
   try{verifyOpen();require(current()&&UUID.test(grant?.handle)&&grant.size===row.size&&grant.rawSha===row.hash&&grant.fingerprint===b.contentHash,'Native range source proof');}
   catch(error){await cancelSourceRange(secure,owner).catch(()=>{});throw error;}
   let cache=null,requests=0;
   const read=async(offset,length)=>{
    require(current()&&Number.isSafeInteger(offset)&&Number.isSafeInteger(length)&&offset>=0&&length>0&&length<=MAX&&offset+length<=row.size,'Native source range bounds');
    if(cache&&offset>=cache.start&&offset+length<=cache.start+cache.bytes.length)return cache.bytes.slice(offset-cache.start,offset-cache.start+length);
    const count=length<65536?Math.min(65536,row.size-offset):length;
    const token=await secure.call('libraryIssueSourceRange',grant.handle,...owner,offset,count);require(UUID.test(token?.token)&&token.size===row.size,'Native source range ticket');
    const response=await fetcher('/__native_range/'+token.token,{headers:{Range:`bytes=${offset}-${offset+count-1}`},cache:'no-store'});
    require(response.status===206&&response.headers.get('Content-Range')===`bytes ${offset}-${offset+count-1}/${row.size}`,'Native source range missing');
    const body=await boundedBody(response,count),bytes=new Uint8Array(await body.arrayBuffer());require(current(),'Native source range owner changed');requests++;
    cache=count<=65536?{start:offset,bytes}:null;return bytes.slice(0,length);
   };
   try{const decoded=await decodeComicZipSource({size:row.size,read},b.title+'.cbz');require(same(decoded.record.metadata,b.metadata),'Native ranged comic metadata mismatch');console.info('BH_NATIVE_RANGE_QA requests='+requests);return decoded.pages;}
   finally{cache=null;if(!closed){await closeSourceRangeRecover(secure,owner,grant.handle);}}
  });rangeTail=task.catch(()=>{});return task;
 }
 async function loadLegacy(b){const row=findRow(snapshot,b);require(LEGACY_DERIVED&&b.sourceRepresentation==='legacy-derived-v1'&&b.legacyDerivedHash===row.hash,'Missing derived representation');const blob=await readMedia(b,mediaKey(b),row.size,row.hash,'application/x-bh-legacy');return decodeLegacyDerived(b,new Uint8Array(await blob.arrayBuffer()),row.hash);}
 async function loadFile(b){require(b.sourceRepresentation!=='legacy-derived-v1','No original source available');const row=findRow(snapshot,b);const blob=await readMedia(b,mediaKey(b),row.size,row.hash,sourceMime(b.format));return new File([blob],b.title+'.'+b.format,{type:blob.type});}
 async function getCover(key){if(LEGACY_DERIVED){const row=snapshot.books.find(r=>r.record.coverFront===key||r.record.coverBack===key);if(!row)return null;const b=row.record,role=b.coverFront===key?'front':'back',decoded=await loadLegacy(b),blob=decoded.covers[role],witness=b.legacyCoverManifest[role];require(blob&&blob.size===witness.size&&await contentFingerprint(blob)===witness.sha256,'Historical cover bytes');return blob;}
  require(DERIVED_COVER,'Derived cover profile disabled');const row=snapshot.books.find(r=>r.record.coverFront===key);if(!row)return null;const b=row.record;return readMedia(b,key,b.coverFrontSize,b.coverFrontHash,'image/png');}
 async function pickSyntheticFile(){
  verifyOpen();require(!staged,'Import busy');const request=await secure.call('libraryStartSelection');require(UUID.test(request),'Invalid selection request');
  try{
   const deadline=performance.now()+120000;
   while(performance.now()<deadline){
    verifyOpen();const result=await secure.call('libraryPollSelection',request);
    if(result?.status==='CANCELLED')return null;
    if(result?.status==='READY_RANGE')return largeSelection(result,request);
    if(result?.status==='READY')return await readSelectedSource(result);
    require(result?.status==='PENDING','Selection state invalid');await new Promise(resolve=>setTimeout(resolve,700));
   }
   throw Error('Selection expired');
  }catch(error){await secure.call('libraryCancelSelection',request).catch(()=>{});throw error;}
 }
 function largeSelection(grant,request){
   require(LARGE_SELECTED&&grant.request===request&&UUID.test(grant.handle)&&grant.name===LARGE_PROFILE.fixtureName&&grant.kind===LARGE_PROFILE.kind&&grant.hash===LARGE_RAW&&grant.fingerprint===LARGE_FINGERPRINT&&grant.size===LARGE_SIZE&&grant.revision===snapshot.revision,'Selected large proof');
   const file=Object.freeze({name:grant.name,size:grant.size,type:sourceMime(LARGE_PROFILE.kind)});selections.set(file,grant);return file;
 }
 async function rangeBytes(route,token,offset,count,size,signal){
   require(UUID.test(token)&&integer(offset,size)&&integer(count,MAX)&&count>0&&offset+count<=size,'Range bounds');
   const response=await fetcher(route+token,{headers:{Range:`bytes=${offset}-${offset+count-1}`},cache:'no-store',signal});
   require(response.status===206&&response.headers.get('Content-Range')===`bytes ${offset}-${offset+count-1}/${size}`,'Exact range missing');
   return readExactNativeRange(response,count,signal);
 }
 function selectedRangeSource(file,grant){
   return {size:file.size,read:async(offset,count,{signal}={})=>{
    require(snapshot.revision===grant.revision&&!closed,'Selection revision changed');
    const ticket=await secure.call('libraryIssueSelectedRange',grant.handle,grant.request,grant.revision,offset,count);
    require(ticket.size===file.size,'Selection range size');
    return rangeBytes('/__native_selected_range/',ticket.token,offset,count,file.size,signal);
   }};
 }
 async function sealSelectedLarge(grant){
   const fixture=await secure.call('librarySealSelectedRange',grant.handle,grant.request,grant.revision);
   require(UUID.test(fixture.token)&&fixture.hash===LARGE_RAW&&fixture.fingerprint===LARGE_FINGERPRINT&&fixture.size===LARGE_SIZE,'Large selected receipt');staged.fixture=fixture;
 }
 async function parseSelectedLarge(file,grant,key){
   if(CBR_PACK&&LARGE_PROFILE.kind==='cbr'){
    await sealSelectedLarge(grant);
    return {title:LARGE_PROFILE.title,format:'cbr',content:'',comicKey:key,metadata:{title:LARGE_PROFILE.title,series:LARGE_PROFILE.series,writer:LARGE_PROFILE.writer,author:LARGE_PROFILE.writer,pages:LARGE_PROFILE.pages,direction:'ltr'},warnings:[]};
   }
   const source=selectedRangeSource(file,grant);
   const index=await openComicZipIndex(source,file.name,{fuseAdmission:true});
   try{
    const record={...index.record};require(index.pages.length===LARGE_PROFILE.pages,'Large fixture page count');delete record.embeddedCover;
    await sealSelectedLarge(grant);staged.index=index.cache;return {...record,comicKey:key};
   }finally{index.close();}
 }
 async function parseSelectedPdf(file,grant){
  require(LARGE_PROFILE.kind==='pdf','PDF profile denied');
  const opened=await openPdfRangeSource(selectedRangeSource(file,grant));
  try{
   const doc=await opened.task.promise;require(doc.numPages===LARGE_PROFILE.pages,'Large PDF page count');
   const metadata=await readPdfMetadata(doc);await sealSelectedLarge(grant);
   return {title:LARGE_PROFILE.title,format:'pdf',content:'',structure:null,metadata,warnings:[]};
  }finally{await opened.dispose();}
 }
 function comicIndexArgs(row){return [snapshot.revision,row.record.entryId,row.record.incarnation,mediaKey(row.record)];}
 async function saveComicIndex(row,index){
  try{const receipt=await secure.call('libraryComicIndexWrite',...comicIndexArgs(row),index);require(HASH.test(receipt?.digest)&&same(receipt.index,index),'Comic index receipt');console.info('BH_COMIC_INDEX_SAVED');}
  catch(error){console.info('BH_COMIC_INDEX_WRITE_SKIPPED '+String(error.message).slice(0,80));}
 }
 async function loadComicIndex(row,source,signal){
  const cache=await secure.call('libraryComicIndexRead',...comicIndexArgs(row)),onMetric=m=>console.info('BH_COMIC_INDEX_METRIC '+JSON.stringify(m));
  const open=options=>openComicZipIndex(source,row.record.title+'.cbz',{signal,onMetric,...options});
  if(cache){try{const index=await open({cache,verifiedSourceWitness:{directoryDigest:LARGE_PROFILE.directoryDigest,centralDigest:LARGE_PROFILE.centralDigest}});console.info('BH_COMIC_INDEX_HIT');return index;}catch(error){if(error.code!=='INVALID_COMIC_INDEX')throw error;console.info('BH_COMIC_INDEX_REBUILD');}}
  const index=await open({});await saveComicIndex(row,index.cache);return index;
 }
 async function openStoredLarge(row,{signal}={}){
   let read=null;
   async function access(fn,options={}){
    return runMutation(async()=>{
     const fresh=findRow(snapshot,row.record);require(isLarge(fresh),'Large source owner');
     const owner=[snapshot.revision,fresh.record.entryId,fresh.record.incarnation,mediaKey(fresh.record)];
     const current=()=>!closed&&!blocked&&!options.signal?.aborted&&snapshot.revision===owner[0]&&snapshot.books.some(x=>same(x,fresh));
      const grant=await openSourceRangeWithRetry(secure,owner,current,undefined,()=>console.info('BH_RANGE_OPEN_RETRY'));
     try{require(current()&&UUID.test(grant?.handle)&&grant.size===fresh.size&&grant.rawSha===fresh.hash&&grant.fingerprint===fresh.record.contentHash,'Large stored proof');}
     catch(error){await cancelSourceRange(secure,owner).catch(()=>{});throw error;}
     read=async(offset,count,{signal:pageSignal}={})=>{
      const active=pageSignal||options.signal;
      if(active?.aborted)throw active.reason||Error('Cancelled');
      const ticket=await secure.call('libraryIssueSourceRange',grant.handle,...owner,offset,count);require(ticket.size===fresh.size,'Stored range size');
      return rangeBytes('/__native_range/',ticket.token,offset,count,fresh.size,active);
     };
     try{return await fn();}finally{read=null;await closeSourceRangeRecover(secure,owner,grant.handle);}
    });
   }
   const source={size:row.size,read:(offset,count,opts)=>{require(read,'Large range not active');return read(offset,count,opts);}};
   const index=await access(()=>loadComicIndex(findRow(snapshot,row.record),source,signal),{signal});
   require(same(index.record.metadata,row.record.metadata),'Large range metadata mismatch');
   return {...index,getPage:(i,opts)=>access(()=>index.getPage(i,opts),opts),close:()=>index.close()};
 }
 async function readSelectedSource(grant){
  require(['new.txt','new.pdf','new.epub','new.cbz','small4.cbr','small5.cbr'].includes(grant.name)&&['txt','pdf','epub','cbz','cbr'].includes(grant.kind)&&grant.name.endsWith('.'+grant.kind)&&UUID.test(grant.token)&&HASH.test(grant.hash)&&integer(grant.size,MAX)&&grant.size>0,'Invalid selected source');
  const response=await fetcher('/__native_selected/'+grant.token,{headers:{Range:`bytes=0-${grant.size-1}`},cache:'no-store'});
  require(response.status===206&&response.headers.get('Content-Range')===`bytes 0-${grant.size-1}/${grant.size}`,'Selected range missing');
  const blob=await boundedBody(response,grant.size);verifyOpen();const file=new File([blob],grant.name,{type:sourceMime(grant.kind)});
  require(await contentFingerprint(file)===grant.hash,'Selected source hash mismatch');verifyOpen();return file;
 }
 const hydrator=createBookHydrator(async books=>{for(const b of books){if(b.comicKey||b.format==='pdf'&&isLarge(findRow(snapshot,b)))continue;if(b.sourceRepresentation==='legacy-derived-v1'){const parsed=await loadLegacy(b);b.content=parsed.content;b.structure=parsed.structure;continue;}const file=await loadFile(b);if(b.format==='pdf'){b.content='';continue;}const parsed=await readLocalBook(file);b.content=parsed.content;b.structure=parsed.structure;}return books;});
 async function importNativeComic(file,key){
   if(selections.has(file))return parseSelectedLarge(file,selections.get(file),key);
  require(['new.cbz','small4.cbr','small5.cbr'].includes(file.name),'Only exact synthetic archive');const {pages,record}=await decodeComic(file);require(pages.length===2,'Synthetic comic page bound');
  if(DERIVED_COVER&&file.name==='new.cbz'){
   const blob=record.embeddedCover;require(blob?.type==='image/png'&&blob.size===COVER_SIZE&&await contentFingerprint(blob)===COVER_HASH,'Derived exact first page missing');
   Object.assign(record,{coverFrontHash:COVER_HASH,coverFrontSize:COVER_SIZE,coverFrontSourceHash:await contentFingerprint(file),coverFrontSourcePage:1});
  }else delete record.embeddedCover;
  return {...record,comicKey:key};
 }
 async function storeNativeCover(blob,key){require(DERIVED_COVER&&UUID.test(key)&&blob.type==='image/png'&&blob.size===COVER_SIZE&&await contentFingerprint(blob)===COVER_HASH,'Only exact original page cover');return {key,color:await inspectCoverBlob(blob)};}
 const services={readLocalBook:(file,options)=>selections.has(file)?parseSelectedPdf(file,selections.get(file)):readLocalBook(file,options),storePdf:async(file,key)=>key,storeBookText:async(content,structure,key)=>key,persistPdfCoverPair:async()=>({warnings:['Cubiertas no habilitadas en este laboratorio.']}),importComic:importNativeComic,storeCoverWithColor:storeNativeCover,importImageEpub:async file=>{require(file.name==='new.epub','Only exact synthetic reflow EPUB');return null;}};
 function createImporter(options){
  const journal={begin:()=>({keys:{pdfKey:crypto.randomUUID(),textKey:crypto.randomUUID(),comicKey:crypto.randomUUID(),coverFront:crypto.randomUUID()}}),inspect:()=> 'unknown',retain:()=>{},finish:()=>true};
  const importer=createBookImporter({...options,services,journal,mutate:runMutation,onUncertainCommit:failClosed,fingerprint:file=>selections.has(file)?selections.get(file).fingerprint:contentFingerprint(file)});
  return {recover:async()=>({recovered:0,blocked:!!blocked}),importBook:async(file,opts={})=>{
   verifyOpen();const selection=selections.get(file);require(!staged&&fixtureNames.has(file.name)&&!opts.source&&file.size>0&&(file.size<=MAX||selection),'Only named bounded offline synthetic fixtures');staged={file,fixture:null};try{
     if(selection)return await importer(file,opts);
   const digest=await contentFingerprint(file);require(digest,'Unsupported fixture size');
   const existing=snapshot.books.find(row=>row.hash===digest);if(existing)return {...existing.record,duplicate:true};
   const fixture=await secure.call('libraryFixture',file.name);staged.fixture=fixture;require(UUID.test(fixture.token)&&fixture.hash===digest&&fixture.size===file.size,'Synthetic fixture hash mismatch');
   verifyOpen();staged.fixture=fixture;return await importer(file,opts);}finally{const token=staged?.fixture?.token;if(UUID.test(token))await secure.call("libraryReleaseFixture",token).catch(()=>{});else if(selection)await secure.call("libraryCancelSelection",selection.request).catch(()=>{});selections.delete(file);staged=null;}
  }};
 }
 function saveReader(b,kind,value){
  if(closed||blocked||pendingReader>=8){failClosed(Error('Native reader write unavailable'));return Promise.resolve(false);}
  let frozen;try{frozen=validateRecord(value);}catch(error){failClosed(error);return Promise.resolve(false);}
  pendingReader++;writeState("pending");
  const task=runMutation(async()=>{const row=findRow(snapshot,b),reader={...(row.reader||{}),[kind]:frozen};const page=kind==='graphic'&&b.pdfKey?frozen.index+1:row.page;
   validateRecord(reader);await readerDelta(row,page,kind,frozen);const actual=findRow(snapshot,b);require(actual.page===page&&same(actual.reader,reader)&&same(actual.record,row.record),'Reader canonical receipt mismatch');return true;});
  return task.catch(error=>{failClosed(error);return false;}).finally(()=>{pendingReader--;if(!pendingReader&&!blocked)writeState("saved");});
 }
 function readReader(b,kind){return copy(findRow(snapshot,b).reader?.[kind]||null);}
 const readerStorage={text:b=>readReader(b,'text'),graphic:b=>readReader(b,'graphic'),saveText:(b,v)=>saveReader(b,'text',v),saveGraphic:(b,v)=>saveReader(b,'graphic',v),preferences:prefs.preferences,saveOptions:prefs.saveOptions,motion:prefs.motion};
 function transcriptArgs(key,page){
  require(DERIVED_TRANSCRIPT,'Native transcript disabled');verifyOpen();const row=snapshot.books.find(r=>r.record.pdfKey===key);require(row&&row.record.format==='pdf','Unknown PDF source');
  return [snapshot.revision,row.record.entryId,row.record.incarnation,key,row.hash,page];
 }
 async function transcriptRead(key,page){return runMutation(async()=>{const result=await secure.call('libraryTranscriptRead',...transcriptArgs(key,page));verifyOpen();return result;});}
 async function transcriptMetadata(key){const found=await transcriptRead(key,0);if(!found)return null;require(HASH.test(found.digest),'Transcript receipt');return {...found.metadata,status:found.metadata.status==='preparing'?'paused':found.metadata.status};}
 const nativePreparation=createPdfPreparationRunner(async(key,file)=>{
  const row=snapshot.books.find(r=>r.record.pdfKey===key);require(row&&row.hash===await contentFingerprint(file),'Wrong transcript source');
  return {getMeta:()=>transcriptMetadata(key),writeMeta:async()=>{},close:async()=>{},commitPage:(page,document,metadata)=>runMutation(async()=>{
   const args=transcriptArgs(key,page);let receipt;
   try{receipt=await secure.call('libraryTranscriptCommit',...args,document,metadata);}catch(error){if(error.message!=='BRIDGE_TIMEOUT')throw error;receipt=await secure.call('libraryTranscriptRead',...args);}
   verifyOpen();require(HASH.test(receipt?.digest)&&same(receipt.document,document)&&same(receipt.metadata,metadata),'Transcript commit unconfirmed');
  })};
 });
 async function preparedPage(key,page){const r=await transcriptRead(key,page);require(r&&HASH.test(r.digest)&&r.document.sourcePage===page&&r.metadata.done===page,'Missing transcript page');return r.document;}
 const preparedPorts={getPage:preparedPage,search:async(key,meta,query,{signal}={})=>{const results=[];for(const n of meta.textPages){if(signal?.aborted)throw Error('Cancelled');results.push(...searchDocument(await preparedPage(key,n),query));if(results.length>=100)break;}return results.slice(0,100);}};
 function storedPdfSource(row){
  let binding=null,retired=false;
  async function release(){const old=binding;binding=null;if(old)await closeSourceRangeRecover(secure,old.owner,old.handle);}
  const descriptor={size:row.size,preparationSupported:false,async read(offset,count,{signal}={}){
   return runMutation(async()=>{
    require(!retired&&!signal?.aborted,'PDF source closed');const fresh=findRow(snapshot,row.record);
    require(isLarge(fresh)&&fresh.record.format==='pdf'&&fresh.hash===row.hash&&fresh.size===row.size,'PDF immutable owner changed');
    const owner=[snapshot.revision,fresh.record.entryId,fresh.record.incarnation,mediaKey(fresh.record)];
    const current=()=>!retired&&!signal?.aborted&&!closed&&!blocked&&snapshot.revision===owner[0];
    if(binding&&!same(binding.owner,owner))await release();
    if(!binding){
     const grant=await openSourceRangeWithRetry(secure,owner,current);
     try{require(current()&&UUID.test(grant?.handle)&&grant.size===fresh.size&&grant.rawSha===fresh.hash&&grant.fingerprint===fresh.record.contentHash,'PDF range proof');}
     catch(error){await cancelSourceRange(secure,owner).catch(()=>{});throw error;}
     binding={owner,handle:grant.handle};
    }
    const ticket=await secure.call('libraryIssueSourceRange',binding.handle,...owner,offset,count);require(ticket.size===fresh.size,'PDF range size');
    const bytes=await rangeBytes('/__native_range/',ticket.token,offset,count,fresh.size,signal);require(current(),'PDF range owner retired');return bytes;
   });
  },async close(){retired=true;await coordinator.run(()=>release());}};
  return Object.freeze(descriptor);
 }
 function openStoredCbr(row,options={}){
  const access=action=>runMutation(async()=>{
   const fresh=findRow(snapshot,row.record);require(isLarge(fresh)&&fresh.record.format==='cbr','CBR source owner changed');
   const owner=[snapshot.revision,fresh.record.entryId,fresh.record.incarnation,mediaKey(fresh.record)];
   const current=()=>!closed&&!blocked&&snapshot.revision===owner[0]&&snapshot.books.some(x=>same(x,fresh));
   return action(owner,current);
  });
  return openNativeCbrPages({secure,access,rangeBytes,expected:{pages:LARGE_PROFILE.pages,indexSha:LARGE_PROFILE.indexSha},signal:options.signal});
 }
 function getNativePdf(key){const row=snapshot.books.find(r=>r.record.pdfKey===key);require(row,'Missing native PDF');return isLarge(row)?storedPdfSource(row):loadFile(row.record);}
 async function openNativePdf(file){
  if(file instanceof Blob)return openPdfBlob(file);
  try{const opened=await openPdfRangeSource(file);return {...opened,dispose:async()=>{try{await opened.dispose();}finally{await file.close();}}};}
  catch(error){await file.close();throw error;}
 }
 const pdfPorts={getPdf:getNativePdf,openPdf:openNativePdf,getComic:async (key,options)=>{const row=snapshot.books.find(r=>r.record.comicKey===key);require(['cbz','cbr'].includes(row?.record.format),'Unknown native comic');if(row.record.sourceRepresentation==='legacy-derived-v1')return (await loadLegacy(row.record)).pages;if(isLarge(row))return CBR_PACK&&row.record.format==='cbr'?openStoredCbr(row,options):openStoredLarge(row,options);if(NATIVE_SOURCE_RANGES&&row.record.format==='cbz')return decodeRangeComic(row);const {pages,record}=await decodeComic(await loadFile(row.record));require(pages.length===2&&same(record.metadata,row.record.metadata),'Native comic metadata mismatch');return pages;},getPreparation:DERIVED_TRANSCRIPT?transcriptMetadata:async()=>null,prepare:DERIVED_TRANSCRIPT?nativePreparation:async()=>fail('LAB preparation disabled')};
 return {initial:projection(snapshot,settings),getCover,pickSyntheticFile,damaged:false,get recoveryRequired(){return blocked?.message||null;},hydrateBook:hydrator.hydrate,runMutation,persist,persistProjection:getState=>runMutation(token=>persist(getState(),token)),blockWrites:failClosed,stageImport:planImportCommit,stageRemoval:CBR_PACK?stageCbrRemoval:()=>fail('LAB removal disabled'),collectRemoved:CBR_PACK?collectCbr:async()=>false,prepareCover:()=>fail('LAB cover assignment disabled'),createImporter,readerStorage,pdfPorts,preparedPorts,loadFile,close:()=>{closed=true;secure.close?.();},snapshot:()=>copy(snapshot)};
}
