import {SHELF_KEY,RECOVERY_KEY} from './shelf-storage.mjs';
import {TEXT_READER_KEY,GRAPHIC_READER_KEY} from './reader-records.mjs';
import {CATALOG_KEY,readCatalog,localCollectionPaths} from './library-catalog-r49.mjs';
/** Preflight real browser keys before any native migration write.
 * Preserve original bytes; strict rejection is preferable to a lossy migration.
 * The native host must freeze all legacy writers and independently authorize cutover.
 */
const isRecord=v=>v&&typeof v==='object'&&!Array.isArray(v);
function legacyReasons(books,shelf){
 const seen=new Set(),reasons=[];
 for(const book of books){
  if(!isRecord(book)){reasons.push('invalid-book');continue;}
  if(!book.format){reasons.push('demo-record');continue;}
  if(typeof book.entryId!=='string'||typeof book.incarnation!=='string'||seen.has(book.entryId))reasons.push('identity');
  seen.add(book.entryId);
  if(book.format!=='pdf'||typeof book.pdfKey!=='string')reasons.push('original-unavailable');
 }
 if(Object.keys(shelf.removedProgress||{}).length)reasons.push('retired-history');
 return Object.freeze([...new Set(reasons)]);
}
export function inspectLegacyCatalog(storage){
 const raw=Object.fromEntries([SHELF_KEY,RECOVERY_KEY,TEXT_READER_KEY,GRAPHIC_READER_KEY].map(key=>[key,storage.getItem(key)]));
 const parse=(key,fallback)=>{if(raw[key]===null)return fallback;try{return JSON.parse(raw[key]);}catch{throw Error('Biblioteca anterior dañada; se conserva intacta.');}};
 const shelf=parse(SHELF_KEY,{}),text=parse(TEXT_READER_KEY,{}),graphic=parse(GRAPHIC_READER_KEY,{});
 if(!isRecord(shelf)||!isRecord(text)||!isRecord(graphic)||raw[RECOVERY_KEY]!==null)throw Error('Biblioteca anterior requiere recuperación.');
 if(shelf.books!==undefined&&!Array.isArray(shelf.books))throw Error('Catálogo anterior inválido.');
 const books=shelf.books||[];
 return Object.freeze({raw:Object.freeze(raw),shelf,books,text,graphic,reasons:legacyReasons(books,shelf),recheck:()=>Object.entries(raw).every(([key,value])=>storage.getItem(key)===value)});
}
/** Only a fully empty actual catalog may use the initial empty cutover flow;
 * native proof must independently bind browser freeze, empty transcript manifest and package.
 */
export async function beginEmptyCatalogMigration({storage,host,transcriptRoot}){
 if(!host||typeof host.withFrozenBrowser!=='function'||typeof host.digestFrozenInventory!=='function'||typeof host.catalogMigrationBegin!=='function')throw Error('Migración no disponible.');
 return host.withFrozenBrowser(async()=>{
  const inventory=inspectLegacyCatalog(storage);
  if(inventory.reasons.length||inventory.books.length||Object.keys(inventory.text).length||Object.keys(inventory.graphic).length)throw Error('Migración completa requerida; biblioteca anterior intacta.');
  // Check any legacy positions/bookmark state even when the live book list is empty.
  for(const field of ['positions','pdfPositions','bookmarks','removedProgress'])if(Object.keys(inventory.shelf[field]||{}).length)throw Error('Historial anterior pendiente.');
  const digest=await host.digestFrozenInventory(inventory.raw);
  if(!inventory.recheck()||typeof digest!=='string'||! /^[0-9a-f]{64}$/.test(digest))throw Error('Inventario anterior cambió.');
  return host.catalogMigrationBegin(digest,transcriptRoot,[]);
 });
}

const EMPTY_BROWSER_WITNESS='bookhaven-empty-browser-inventory-v1';
const bytesOf=s=>new TextEncoder().encode(s);
const hex=a=>[...new Uint8Array(a)].map(x=>x.toString(16).padStart(2,'0')).join('');
const digest=async bytes=>hex(await crypto.subtle.digest('SHA-256',bytes));
async function emptyTranscriptRoot(){const b=bytesOf('bookhaven-shadow-transcripts-v1'),p=new Uint8Array(b.length+4);new DataView(p.buffer).setUint32(0,b.length);p.set(b,4);return digest(p);}
function countExistingDatabase(factory,info){
 return new Promise((resolve,reject)=>{
  const request=factory.open(info.name,info.version);
  request.onupgradeneeded=()=>{request.transaction.abort();reject(Error('Inventario de base cambió.'));};
  request.onerror=request.onblocked=()=>reject(Error('Inventario de base no confirmado.'));
  request.onsuccess=()=>{const db=request.result;const names=Array.from(db.objectStoreNames);
   if(!names.length){db.close();resolve(0);return;}
   try{const tx=db.transaction(names,'readonly');let total=0;
    for(const name of names){const count=tx.objectStore(name).count();count.onsuccess=()=>{total+=count.result;};}
    tx.oncomplete=()=>{db.close();resolve(total);};tx.onerror=tx.onabort=()=>{db.close();reject(Error('Inventario de base no confirmado.'));};
   }catch(e){db.close();reject(e);}
  };
 });
}
/** Candidate fresh-package cutover only. No legacy writer may initialize before this.
 * Requires actual Web Lock, all localStorage library state absent, all IDB stores empty,
 * and no OPFS staged files. No native activation on arbitrary user data or missing APIs. */
async function assertEmptyOpfs(host){
 const root=await host.navigator.storage.getDirectory();
 for await(const item of root.values()){
  if(item.kind!=='directory')throw Error('Archivo temporal anterior detectado.');
  const next=await item.values().next();if(!next.done)throw Error('Datos temporales anteriores detectados.');
 }
}
async function assertEmptyIdb(host){
 const first=await host.indexedDB.databases();
 for(const info of first){if(typeof info.name!=='string'||!Number.isInteger(info.version)||await countExistingDatabase(host.indexedDB,info)!==0)throw Error('Datos de biblioteca anterior detectados.');}
 const second=await host.indexedDB.databases();
 const names=a=>a.map(x=>x.name+':'+x.version).sort().join('\n');
 if(names(first)!==names(second))throw Error('Inventario cambió.');
}
export async function proveFreshBrowserEmpty({storage,host=globalThis}){
 for(const key of [SHELF_KEY,RECOVERY_KEY,TEXT_READER_KEY,GRAPHIC_READER_KEY,'bookhaven-library-mutation-v2','bookhaven-mutation-ledger-v2'])if(storage.getItem(key)!==null)throw Error('Biblioteca anterior detectada.');
 if(typeof host.indexedDB?.databases!=='function'||typeof host.navigator?.storage?.getDirectory!=='function')throw Error('Inventario local no verificable.');
 await assertEmptyIdb(host);await assertEmptyOpfs(host);return digest(bytesOf(EMPTY_BROWSER_WITNESS));
}
export async function activateFreshCandidate({port,storage,host=globalThis}){
 if(typeof host.navigator?.locks?.request!=='function')throw Error('Bloqueo exclusivo no disponible.');
 return host.navigator.locks.request('bookhaven-library-mutation-v2',{mode:'exclusive'},async lock=>{
  if(!lock||lock.mode!=='exclusive')throw Error('Bloqueo exclusivo no confirmado.');
  const before=await proveFreshBrowserEmpty({storage,host}),expectations=await emptyTranscriptRoot();
  const state=await port.call('catalogStatus');if(!['EMPTY','SHADOW'].includes(state.mode)||state.books!==0||state.pending!==0)throw Error('Biblioteca nativa no vacía.');
  const begin=await port.call('catalogMigrationBegin',before,expectations,[]);
  if(await proveFreshBrowserEmpty({storage,host})!==before)throw Error('Inventario anterior cambió.');
  const commit=await port.call('catalogMigrationCommitEmpty',begin.exportDigest,before);
  if(commit?.mode!=='ACTIVE'||commit.books!==0)throw Error('Activación nativa no confirmada.');return commit;
 });
}

/** Build complete ordered native manifest from actual old storage. Media reads are
 * injected solely for testability; production uses existing IDB modules. Per-media
 * factory is re-read and verified during frozen upload; don't retain all Blob data. */
const MIGRATION_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// IDs are derived from the exact immutable inventory and its original shelf index.
 // Never initialize (or write) the old repository inside the frozen candidate path.
async function legacyMigrationId(browserDigest,role,index){
 const hash=await digest(bytesOf('bookhaven-native-migration-id-v1:'+browserDigest+':'+role+':'+index));
 return hash.slice(0,8)+'-'+hash.slice(8,12)+'-5'+hash.slice(13,16)+'-'+((parseInt(hash[16],16)&3)|8).toString(16)+hash.slice(17,20)+'-'+hash.slice(20,32);
}
async function normalizeInventory(inventory,browserDigest,planIdentityMigration){
 const ids=new Set(),allocated=[],incarnations=[];
 for(const [index,book] of inventory.books.entries()){
  if(!isRecord(book))throw Error('Registro historico invalido.');
  if(!book.format)continue;
  if(book.entryId!=null&&(!MIGRATION_UUID.test(book.entryId)||ids.has(book.entryId)))throw Error('Identidad historica ambigua.');
  if(book.entryId!=null)ids.add(book.entryId);
  else allocated.push(await legacyMigrationId(browserDigest,'entry',index));
  if(book.incarnation!=null&&!MIGRATION_UUID.test(book.incarnation))throw Error('Encarnacion historica invalida.');
  incarnations[index]=book.incarnation??await legacyMigrationId(browserDigest,'incarnation',index);
 }
 const planned=planIdentityMigration(inventory.shelf,{newId:()=>allocated.shift()});
 return {...inventory,shelf:planned,books:(planned.books||[]).map((book,index)=>book.format?{...book,incarnation:incarnations[index]}:book)};
}
const encoder=new TextEncoder();
const bounded=(v,n)=>typeof v==='string'&&encoder.encode(v).length<=n;
function checkedAliases(book,sourceKey){
 const aliases=[...new Set([book.contentHash,book.driveId,...(book.driveIds||[]),book.legacyReaderIdentity,sourceKey].filter(Boolean))];
 if(aliases.length>32||!aliases.every(x=>bounded(x,512)))throw Error('Alias histórico no compatible.');return aliases;
}
function checkedCollections(path){
 if(!Array.isArray(path))throw Error('Colección histórica inválida.');
 const collections=path.map(p=>{
  if(!p||typeof p.id!=='string'||!p.id||typeof p.title!=='string'||!p.title)throw Error('Colección histórica inválida.');return JSON.stringify({id:p.id,title:p.title});});
 if(collections.length>16||!collections.every(x=>bounded(x,512)))throw Error('Colección histórica fuera de límites.');return collections;
}
function sourceDefinition(book,ports,packDerivedPages,packDerivedText,signal){
 if(book.format==='pdf')return {key:book.pdfKey,kind:'pdf',factory:()=>ports.getStoredPdf(book.pdfKey)};
 if(book.comicKey&&['cbz','cbr','epub'].includes(book.format))return {key:book.comicKey,kind:'application/x-bh-legacy-v2',factory:async()=> (await packDerivedPages(book,await ports.getComic(book.comicKey),{signal})).blob};
 if(book.textKey&&['epub','txt'].includes(book.format))return {key:book.textKey,kind:'application/x-bh-legacy-v2',factory:async()=>{const original=await ports.getText(book);return (await packDerivedText(book,original.content,original.structure,{signal})).blob;}};
 throw Error('Formato de origen histórico no compatible: '+String(book.format));
}
async function createMigrationPorts(){
 const {getStoredPdf}=await import('./pdf-library.mjs'),{getComic}=await import('./comic-library.mjs'),{getAssignedCover}=await import('./assigned-covers.mjs'),{hydrateBookContents,loadBookStructure}=await import('./book-content.mjs');
 return {getStoredPdf,getComic,getAssignedCover,async getText(book){const b={...book};await hydrateBookContents([b]);if(b.textUnavailable)throw Error('Texto histórico no disponible.');return {content:b.content,structure:await loadBookStructure(book.textKey)};}};
}
function legacyPage(book,i,graphic,positions,pdfPositions){
 if(book.format==='pdf')return pdfPositions[book.pdfKey]??(graphic?.index!=null?graphic.index+1:1);
 if(['cbz','cbr'].includes(book.format)||book.comicKey)return 0;return positions[i]??0;
}
function legacyShelfProgress(book,i,positions,pdfPositions,bookmarks){return {position:positions[i]??null,pdfPage:book.pdfKey?pdfPositions[book.pdfKey]??null:null,bookmark:bookmarks[i]??null};}
function legacyReaderWitness(book,i,inventory,recordOf){
 const {positions={},pdfPositions={},bookmarks={}}=inventory.shelf,reader={};
 const text=recordOf(inventory.text,book),graphic=recordOf(inventory.graphic,book);
 if(text!==null)reader.text=text;if(graphic!==null)reader.graphic=graphic;
 const page=legacyPage(book,i,graphic,positions,pdfPositions);
 if(!Number.isSafeInteger(page)||page<0)throw Error('Página histórica inválida.');
 const record={...book,legacyShelfProgress:legacyShelfProgress(book,i,positions,pdfPositions,bookmarks)};
 delete record.content;delete record.structure;
 const legacyMetadata=JSON.stringify(record),readerJson=JSON.stringify(reader);
 if(!bounded(book.title,200)||!bounded(legacyMetadata,32768)||!bounded(readerJson,32768))throw Error('Metadatos históricos fuera de límites.');
 return {page,legacyMetadata,readerRecord:readerJson};
}
function validateLegacyProgress(inventory,rows,pdfs,allowedReaderKeys){
 if([...Object.keys(inventory.text),...Object.keys(inventory.graphic)].some(key=>!allowedReaderKeys.has(key)))throw Error('Registros de lectura no vinculados; biblioteca intacta.');
 const {positions={},pdfPositions={},bookmarks={}}=inventory.shelf;
 if([...Object.keys(positions),...Object.keys(bookmarks)].some(key=>!/^\d+$/.test(key)||Number(key)>=rows.length)||Object.keys(pdfPositions).some(key=>!pdfs.some(r=>r.pdfKey===key)))throw Error('Progreso histórico sin ejemplar.');
}
function retainRemovedReaderKeys(inventory,allowedReaderKeys){
 for(const value of Object.values(inventory.shelf.removedProgress||{})){
  if(value?.ambiguous){for(const id of value.identities||[])allowedReaderKeys.add(id);}
  else if(value){allowedReaderKeys.add(value.identity);if(value.legacyReaderIdentity)allowedReaderKeys.add(value.legacyReaderIdentity);}
 }
}
async function collectMigrationRows(inventory,ctx){
 const rows=[],pdfs=[],ids=new Set(),allowedReaderKeys=new Set();
 for(const [i,book] of inventory.books.entries()){
  ctx.check();if(!book.format){if(book.title!=='El búho de la luna'||typeof book.content!=='string')throw Error('Registro histórico desconocido.');allowedReaderKeys.add('demo:'+book.title);continue;}
  if(!MIGRATION_UUID.test(book.entryId)||!MIGRATION_UUID.test(book.incarnation)||ids.has(book.entryId))throw Error('Identidad histórica ambigua.');
  ids.add(book.entryId);allowedReaderKeys.add(ctx.bookIdentity(book));if(book.legacyReaderIdentity)allowedReaderKeys.add(book.legacyReaderIdentity);
  const source=sourceDefinition(book,ctx.ports,ctx.packDerivedPages,ctx.packDerivedText,ctx.signal),refs={source:await ctx.mediaRef(source.key,source.kind,source.factory)};
  if(book.format==='pdf'&&book.contentHash!==refs.source.sha)throw Error('Huella PDF histórica cambió.');
  for(const field of ['coverFront','coverBack'])if(book[field]){const key=book[field];refs[field]=await ctx.mediaRef(key,'image/jpeg',()=>ctx.ports.getAssignedCover(key));}
  const row={id:book.entryId,incarnation:book.incarnation,title:book.title,format:book.format,aliases:checkedAliases(book,source.key),collections:checkedCollections(ctx.collectionPaths[i]),...legacyReaderWitness(book,i,inventory,ctx.readerRecord),refs};rows.push(row);
  if(book.format==='pdf')pdfs.push({owner:{entry:row.id,incarnation:row.incarnation,media:refs.source.id,sha:refs.source.sha,size:refs.source.size,revision:0},pdfKey:book.pdfKey});
 }
 retainRemovedReaderKeys(inventory,allowedReaderKeys);
 validateLegacyProgress(inventory,inventory.books,pdfs,allowedReaderKeys);return {rows,pdfs};
}
export async function prepareLegacyManifest({storage,signal,ports,scanTranscripts}){
 const raw=inspectLegacyCatalog(storage),remoteRaw=storage.getItem(CATALOG_KEY);
 // Remote cache may supply presentation metadata to an already-local book,
 // but never creates a row or changes the four-key durable inventory digest.
 const remote=readCatalog({getItem:()=>remoteRaw});
 const {bookIdentity,readerRecord,planIdentityMigration}=await import('./book-identity.mjs');
 const {hashProductBlob}=await import('./product-sha256-stream.mjs');
 const {packDerivedPages,packDerivedText}=await import('./product-derived-media.mjs');

 const rawInventory=new Blob([JSON.stringify(raw.raw)]);if(rawInventory.size>4*1024*1024)throw Error('Metadatos historicos fuera de limites.');
 const browserDigest=await hashProductBlob(rawInventory,{signal}),inventory=await normalizeInventory(raw,browserDigest,planIdentityMigration);
 ports=ports||await createMigrationPorts();const media=new Map();
 const check=()=>{if(signal?.aborted)throw signal.reason||Error('Migración cancelada.');if(!inventory.recheck()||storage.getItem(CATALOG_KEY)!==remoteRaw)throw Error('Biblioteca anterior cambió.');};
 async function mediaRef(id,kind,factory){
  if(!MIGRATION_UUID.test(id))throw Error('Identidad de medio histórica inválida.');check();
  const blob=await factory();if(!(blob instanceof Blob)||blob.size<1)throw Error('Medio histórico no disponible.');
  const sha=await hashProductBlob(blob,{signal});const ref={id,kind,size:blob.size,sha};
  if(media.has(id)){if(JSON.stringify(media.get(id).ref)!==JSON.stringify(ref))throw Error('Medio histórico ambiguo.');}else media.set(id,{ref,factory});return ref;
 }
 const collectionPaths=localCollectionPaths(inventory.books,remote);
 const {rows,pdfs}=await collectMigrationRows(inventory,{check,ports,signal,bookIdentity,readerRecord,packDerivedPages,packDerivedText,mediaRef,collectionPaths});
 check();if(typeof scanTranscripts!=='function')throw Error('Inventario de audiolibros no disponible.');
 const expectations=await scanTranscripts(pdfs,{signal});check();
 return {rows,media,pdfs,expectations,rawInventory,browserDigest,check};
}
/** Upload complete plan and every immutable asset, one bounded window per native receipt.
 * Does NOT activate. Same browser writer freeze and transcript verifier remain required.
 */
async function uploadMigrationMedia({ref,factory},sealed,port,check,signal){
  check();const blob=await factory();
  const {hashProductBlob}=await import('./product-sha256-stream.mjs');if(blob.size!==ref.size||await hashProductBlob(blob,{signal})!==ref.sha)throw Error('Medio histórico cambió.');
  const ticket=await port.call('catalogMigrationMedia',sealed.exportDigest,ref.id);
  if(ticket.size!==ref.size||ticket.revision!==sealed.revision)throw Error('Recibo de medio no confirmado.');
  for(let offset=0;offset<blob.size;offset+=524288){check();const bytes=new Uint8Array(await blob.slice(offset,offset+524288).arrayBuffer());const r=await port.uploadWindow({purpose:'migration',handle:ticket.handle,revision:ticket.revision,offset,count:bytes.length},bytes,signal);if(r.received!==offset+bytes.length)throw Error('Ventana de migración no confirmada.');}
  const done=await port.call('catalogMigrationFinish',ticket.handle);if(done.verified!==true||done.media!==ref.id)throw Error('Medio no confirmado.');
}
export async function stageLegacyManifest(plan,port,{signal,copyTranscript}={}){
 const check=()=>{plan.check();if(signal?.aborted)throw signal.reason||Error('Migración cancelada.');};
 const draft=await port.call('catalogMigrationPlanBegin',plan.browserDigest,plan.expectations,plan.rows.length);
 for(const [i,row] of plan.rows.entries()){check();const r=await port.call('catalogMigrationRow',draft.session,row);if(r.received!==i+1)throw Error('Manifiesto no confirmado.');}
 const sealed=await port.call('catalogMigrationPlanSeal',draft.session);
 const inv=await port.call('catalogMigrationInventoryBegin',sealed.exportDigest,plan.rawInventory.size);
 if(inv.revision!==sealed.revision||inv.size!==plan.rawInventory.size)throw Error('Inventario histórico no confirmado.');
 for(let offset=0;offset<inv.size;offset+=524288){check();const bytes=new Uint8Array(await plan.rawInventory.slice(offset,offset+524288).arrayBuffer());const ack=await port.uploadWindow({purpose:'migration',handle:inv.handle,revision:inv.revision,offset,count:bytes.length},bytes,signal);if(ack.received!==offset+bytes.length)throw Error('Inventario histórico incompleto.');}
 const inventoryAck=await port.call('catalogMigrationInventoryFinish',inv.handle);if(inventoryAck.verified!==true)throw Error('Inventario histórico no confirmado.');
 for(const item of plan.media.values())await uploadMigrationMedia(item,sealed,port,check,signal);
 if(typeof copyTranscript!=='function'&&plan.pdfs.length)throw Error('Migración de audio no disponible.');
 for(const r of plan.pdfs){check();await copyTranscript({...r,owner:{...r.owner,revision:sealed.revision}},sealed.exportDigest,{call:port.call,signal});}
 check();return {exportDigest:sealed.exportDigest,revision:sealed.revision,staged:true};
}
/** Actual frozen nonempty migration. The native host must already authorize the
 * exact export/browser digests independently; this call cannot mint authority.
 * Existing old browser state is never deleted, even after successful cutover. */
export async function migrateLegacyCatalog({storage,port,scanTranscripts,copyTranscript,authorize,host=globalThis,signal}){
 if(typeof host.navigator?.locks?.request!=='function')throw Error('Bloqueo exclusivo no disponible.');
 return host.navigator.locks.request('bookhaven-library-mutation-v2',{mode:'exclusive'},async lock=>{
  if(!lock||lock.mode!=='exclusive')throw Error('Bloqueo exclusivo no confirmado.');
  const plan=await prepareLegacyManifest({storage,signal,scanTranscripts});
  const staged=await stageLegacyManifest(plan,port,{signal,copyTranscript});
  // Recheck all exact metadata, media hashes and ordered transcript roots after copying.
  const current=await prepareLegacyManifest({storage,signal,scanTranscripts});
  if(current.browserDigest!==plan.browserDigest||current.expectations!==plan.expectations||JSON.stringify(current.rows)!==JSON.stringify(plan.rows))throw Error('Biblioteca cambió durante migración; anterior intacta.');
  if(typeof authorize!=='function'||await authorize(staged.exportDigest,plan.browserDigest)!==true)throw Error('Migración no autorizada; biblioteca anterior intacta.');
  plan.check();current.check();
  const commit=await port.call('catalogMigrationCommit',staged.exportDigest,plan.browserDigest);
  if(commit?.mode!=='ACTIVE'||commit.books!==plan.rows.length)throw Error('Activación no confirmada; conservar ambas fuentes protegidas.');
  return commit;
 });
}
