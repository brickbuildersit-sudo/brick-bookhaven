/** Explicit authority selection. Never initialize the writable browser repository until the
 * actual native authority state has been authenticated, and never fall back after ACTIVE. */
export async function createProductCatalogRepository({host,createBrowser,createNative,required=false}={}){
 if(!required)return createBrowser();
 if(!host||typeof host.catalogStatus!=='function')throw Error('Autoridad de biblioteca no disponible.');
 const state=await host.catalogStatus();
 if(!state||!['EMPTY','SHADOW','ACTIVE'].includes(state.mode)||!Number.isSafeInteger(state.revision)||state.revision<0)throw Error('Autoridad de biblioteca no confirmada.');
 if(state.mode==='ACTIVE'){
  if(typeof createNative!=='function')throw Error('Biblioteca nativa no disponible; los datos se conservan.');
  const repo=await createNative({host,state});
  if(repo?.nativeAuthority!==true)throw Error('Biblioteca nativa no confirmada.');
  return repo;
 }
 // A native SEALED cutover may have committed on the next call. The host must retain
 // an actual browser-writer lease throughout use; it cannot be an unguarded mode snapshot.
 if(typeof host.withBrowserAuthority!=='function')throw Error('Biblioteca antigua protegida: autorización de escritura no disponible.');
 return host.withBrowserAuthority(createBrowser,state);
}
/** Native window adapter: exact one opened source, never reconstruct entire source Blob. */
export function createOriginalRangeSource({host,book,revision,purpose="original"}){
 let handle,closed=false,opening;
 if(!book||typeof book.id!=='string'||typeof book.incarnation!=='string'||!book.source||!Number.isSafeInteger(book.source.size))throw Error('Fuente no confirmada.');
 const ensure=async()=>{
  if(closed)throw Error('Fuente cerrada.');
  if(!opening)opening=host.catalogOpenSource(revision,book.id,book.incarnation,book.source.id).then(async result=>{
   if(typeof result?.handle!=='string'||result.revision!==revision||result.size!==book.source.size||result.sha!==book.source.sha)throw Error('Fuente no confirmada.');
   handle=result.handle;
   if(closed){await host.catalogCloseSource(handle);throw Error('Fuente cerrada.');}
   return handle;
  });
  return opening;
 };
 return Object.freeze({
  size:book.source.size,
  async read(offset,count){
   if(!Number.isSafeInteger(offset)||!Number.isInteger(count)||offset<0||count<1||count>524288||offset>book.source.size-count)throw Error('Rango no válido.');
   const source=await ensure();
   const result=await host.readWindow(purpose,source,revision,offset,count);
   if(closed||!(result instanceof Uint8Array)||result.length!==count)throw Error('Lectura no confirmada.');
   return result;
  },
  async close(){closed=true;if(handle)await host.catalogCloseSource(handle);}
 });
}

const PREFS_KEY='bookhaven.native-room-prefs.v1',DEMO_READER_KEY='bookhaven.native-demo-reader.v1';
const demoTitle='El búho de la luna',isDemo=book=>book?.title===demoTitle&&!book.format&&!book.entryId;
export function createBundledDemo(){return {title:'El búho de la luna',content:'Una luz parpadeaba en lo alto de la torre. Massiel cerró los ojos un instante y oyó el viento acariciar los vitrales. Mushu se acomodó a su lado, tan tranquilo como si el tiempo hubiese decidido quedarse allí.\n\nUn búho cruzó el cielo y dejó caer una pluma dorada. Ella sonrió: quizá una nueva historia comenzaba esa noche.\n\nLa pluma dibujó un camino de luz hasta la biblioteca. Tras el cristal, el castillo descansaba. Mushu levantó la cabeza y siguió la luz con los ojos. Massiel volvió a abrir el libro; algunas aventuras empiezan sin salir de casa.'};}
const validPage=value=>Number.isSafeInteger(value)&&value>=0;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ensure=(v,m)=>{if(!v)throw Error(m);};
const settingsOnly=s=>Object.fromEntries(['motion','fire','window','windowOpen','chair','telescope','decorItems','packSettings','chispas','bookIndex','selectedEntryId','demoPage','demoBookmark'].filter(k=>Object.hasOwn(s,k)).map(k=>[k,s[k]]));
const collectionValue=value=>{
 const p=JSON.parse(value);ensure(p&&typeof p.id==='string'&&typeof p.title==='string'&&p.id.length>0&&p.title.length>0,'Colección nativa inválida.');return {id:p.id,title:p.title};
};
const collectionWire=path=>path.map(p=>{ensure(p&&typeof p.id==='string'&&typeof p.title==='string','Colección inválida.');return JSON.stringify({id:p.id,title:p.title});});
function loadRoomPreferences(storage){try{return settingsOnly(JSON.parse(storage.getItem(PREFS_KEY)||'{}'));}catch{return {};}}
function epubDerivedProfile(value){
 ensure(value==='semantic-text'||value==='decoded-pages','Perfil EPUB histórico no confirmado.');
 return value;
}
function initialReaderKey(book,row,key){
 if(row.format==='pdf')book.pdfKey=key;
 else if(['cbz','cbr'].includes(row.format))book.comicKey=key;
 else if(row.format==='epub'&&row.representation==='LEGACY_DERIVED_V2')book.derivedProfile=epubDerivedProfile(row.summary?.derivedProfile);
 else book.textKey=key;
}
function projectRow(row){
 ensure(UUID.test(row.id)&&UUID.test(row.incarnation)&&row.source&&UUID.test(row.source.id)&&typeof row.title==='string'&&['txt','pdf','cbz','cbr','epub'].includes(row.format),'Proyección nativa inválida.');
 const key=row.source.id,book={entryId:row.id,id:row.id,incarnation:row.incarnation,title:row.title,format:row.format,identityVersion:1,collectionPathOverride:(row.collections||[]).map(collectionValue),source:row.source,representation:row.representation,page:row.page};
 if(row.summary&&typeof row.summary==='object')for(const field of ['contentHash','driveId','driveIds','collectionPath','metadata','author','sourceName','language','coverFront','coverBack','coverFrontKind','coverBackKind','coverFrontColor','coverBackColor','legacyBookmark'])if(Object.hasOwn(row.summary,field))book[field]=row.summary[field];
 book.nativeAliases=Array.isArray(row.aliases)?[...row.aliases]:[];
 initialReaderKey(book,row,key);
 return book;
}
/** Actual ACTIVE native repository. No browser catalog writes. The game must use its
 * explicit typed operations rather than the old generic projection/import mutations. */
async function hydrateNativeEpub(book,range){
 const source=await range(book);try{const {inspectNativeEpub}=await import('./local-books.mjs');const value=await inspectNativeEpub(source,book,{metadataOnly:true});Object.assign(book,{title:value.record.title,content:value.record.content,structure:value.record.structure,metadata:value.record.metadata,warnings:value.record.warnings});if(value.kind==='graphic'){book.comicKey=book.source.id;delete book.textKey;}}finally{await source.close();}
}
async function hydrateDerivedTextOrEpub(book,range){
 const expected=book.format==='epub'?epubDerivedProfile(book.derivedProfile):'semantic-text';
 const source=await range(book);let value;
 try{
  const {openDerivedMedia}=await import('./product-derived-media.mjs');value=await openDerivedMedia(source,book);
  ensure(value.profile===expected,'Perfil histórico del contenido no confirmado.');
  if(value.profile==='decoded-pages'){
   ensure(book.format==='epub'&&book.derivedProfile==='decoded-pages'&&Array.isArray(value.pages),'Perfil gráfico EPUB no confirmado.');
   book.comicKey=book.source.id;delete book.textKey;book.content='';delete book.structure;delete book.textUnavailable;
  }else{
   ensure(value.profile==='semantic-text'&&typeof value.content==='string','Perfil de texto histórico no confirmado.');
   book.textKey=book.source.id;delete book.comicKey;book.content=value.content;book.structure=value.structure;
  }
 }finally{if(value)await value.close();else await source.close();}
}
async function readNativeCover(host,b,rev,rear,{signal}={}){
 const role=rear?'coverBack':'coverFront';if(!b[role])return null;
 const opened=await host.call('catalogOpenCover',rev,b.entryId,b.incarnation,role);
 ensure(UUID.test(opened.handle)&&opened.revision===rev&&Number.isSafeInteger(opened.size)&&opened.size>0&&opened.size<=8*1024*1024&&['image/png','image/jpeg'].includes(opened.kind),'Cubierta no confirmada.');
 try{
  const parts=[];for(let offset=0;offset<opened.size;offset+=524288){if(signal?.aborted)throw signal.reason||Error('Cancelado');const count=Math.min(524288,opened.size-offset),part=await host.readRange({purpose:'cover',handle:opened.handle,revision:rev,offset,count,signal});ensure(part instanceof Uint8Array&&part.length===count,'Cubierta incompleta.');parts.push(part);}
  const blob=new Blob(parts,{type:opened.kind}),{hashProductBlob}=await import('./product-sha256-stream.mjs');ensure(await hashProductBlob(blob,{signal})===opened.sha,'Cubierta no verificada.');return blob;
 }finally{await host.call('catalogCloseSource',opened.handle);}
}
function validateLegacyRoomPreferences(legacyPrefs,legacyDemo){
 if(legacyPrefs!==null)ensure(legacyPrefs?.prefs&&typeof legacyPrefs.prefs==='object'&&!Array.isArray(legacyPrefs.prefs)&&
  (legacyPrefs.selectedEntryId===null||typeof legacyPrefs.selectedEntryId==='string'&&UUID.test(legacyPrefs.selectedEntryId)),'Preferencias historicas invalidas.');
 ensure(legacyDemo===null||legacyPrefs!==null,'Cuento historico inconsistente.');
}
 function graphicEpubAck(book){return book?.format==='epub'&&epubDerivedProfile(book.summary?.derivedProfile)==='decoded-pages';}
 function derivedAckFormat(book){return graphicEpubAck(book)?'epub-graphic':book.format;}
 function verifyDerivedRebind(r,origin,receipt,generation,before){
  const proof=r.derivedRebind,book=r.book;
  ensure(['txt','epub','cbz','cbr'].includes(book?.format)&&proof?.kind===`legacy-derived-${derivedAckFormat(book)}-rebind`&&proof.origin===origin&&proof.receipt===receipt&&proof.generation===generation&&UUID.test(proof.op),'Recibo histórico nativo inválido.');
  ensure(r.duplicate===false&&r.revision===verifiedRebindRevision(r,before)&&book?.representation==='LEGACY_DERIVED_V2','Restauración histórica no confirmada.');
  verifyDerivedOwner(proof,book);
  verifyDerivedHashes(proof,book);
 }
 function verifyEmbeddedReceipt(r,before){
  const book=r.book,receipt=r.embeddedCover.receipt;
  ensure(receipt?.kind==='cover'&&UUID.test(receipt.operation)&&receipt.operation!==r.derivedRebind.op&&receipt.before===before+2&&receipt.revision===before+3&&receipt.entry===book.id&&receipt.incarnation===book.incarnation&&/^[a-f0-9]{64}$/.test(receipt.digest),'Recibo de portada integrada no confirmado.');
 }
 function verifyEmbeddedImage(cover){
  const ref=cover.ref,sha=/^[a-f0-9]{64}$/;
  ensure(UUID.test(ref?.id)&&sha.test(ref.sha)&&ref.kind==='image/jpeg'&&Number.isSafeInteger(ref.size)&&ref.size>0&&ref.size<=350*1024&&sha.test(cover.imageSha),'Imagen integrada no confirmada.');
 }
 function verifyEmbeddedCommit(r,before){
  verifyEmbeddedReceipt(r,before);verifyEmbeddedImage(r.embeddedCover);
  const book=r.book,ref=r.embeddedCover.ref;
  ensure(![book.id,book.incarnation,book.source.id,r.derivedRebind.oldEntry,r.derivedRebind.oldIncarnation].includes(ref.id)&&book.summary?.coverFront===ref.id&&book.summary.coverFrontKind==='embedded'&&/^#[a-f0-9]{6}$/i.test(book.summary.coverFrontColor)&&!book.summary.coverBack,'Portada integrada no confirmada.');
  return before+3;
 }
 function verifiedRebindRevision(r,before){
  const cover=r.embeddedCover,book=r.book;
  if(book?.format!=='epub'){ensure(cover===undefined,'Recibo de portada incompatible.');if(book.format==='cbr')ensure(noCbrCover(book.summary),'Portada CBR inesperada.');return before+2;}
  if(graphicEpubAck(book)){ensure(cover===undefined&&!book.summary?.coverFront&&!book.summary?.coverBack,'Portada gráfica inesperada.');return before+2;}
  ensure(cover&&['NONE','UNAVAILABLE','COMMITTED'].includes(cover.status),'Estado de portada no confirmado.');
  if(cover.status==='COMMITTED')return verifyEmbeddedCommit(r,before);
  ensure(Object.keys(cover).length===1&&!book.summary?.coverFront&&!book.summary?.coverBack,'Portada no confirmada.');
  return before+2;
 }
 function verifyDerivedOwner(proof,book){
  ensure(UUID.test(proof.oldEntry)&&UUID.test(proof.oldIncarnation)&&UUID.test(book.id)&&UUID.test(book.incarnation)&&new Set([proof.oldEntry,proof.oldIncarnation,book.id,book.incarnation,book.source?.id]).size===5,'Identidad histórica no confirmada.');
 }
 function rebindRawMinimum(format){return format==="cbr"?7:1;}
 function rebindRawLimit(format){return format==='txt'?1_000_000:format==='epub'?25*1024*1024:64*1024*1024;}
 function derivedEnvelopeLimit(book){return ['cbz','cbr'].includes(book.format)||graphicEpubAck(book)?401*1024*1024:9*1024*1024+8;}
 function verifyDerivedHashes(proof,book){
  const sha=/^[a-f0-9]{64}$/;
  ensure(UUID.test(book.source?.id)&&book.source?.kind==='application/x-bh-legacy-v2'&&sha.test(book.source.sha)&&Number.isSafeInteger(book.source.size)&&book.source.size>0&&book.source.size<=derivedEnvelopeLimit(book),'Fuente histórica no confirmada.');
  ensure(sha.test(proof.rawSha)&&proof.rawSha===book.summary?.contentHash&&proof.rawSha!==book.source.sha&&Number.isSafeInteger(proof.rawSize)&&proof.rawSize>=rebindRawMinimum(book.format)&&proof.rawSize<=rebindRawLimit(book.format),'Huella histórica no confirmada.');
 }
 function verifyDerivedProjection(reply,book,proof=reply.derivedRebind){
  ensure(book?.entryId===reply.book.id&&book.incarnation===reply.book.incarnation&&book.representation==='LEGACY_DERIVED_V2'&&book.format===reply.book.format&&book.contentHash===proof.rawSha,'Proyección histórica no confirmada.');
  if(book.format==='epub')ensure(epubDerivedProfile(book.derivedProfile)===epubDerivedProfile(reply.book.summary?.derivedProfile),'Perfil EPUB histórico no confirmado.');
  ensure(['id','size','sha','kind'].every(field=>book.source[field]!=null&&book.source[field]===reply.book.source[field]),'Contenido histórico no confirmado.');
 }
 const cbrCoverFields=['coverFront','coverBack','coverFrontColor','coverBackColor','coverFrontKind','coverBackKind'];
 function noCbrCover(book){return !!book&&cbrCoverFields.every(field=>!Object.hasOwn(book,field));}
 function verifyEmbeddedProjection(reply,book){
  if(reply.book.format==='cbr'){ensure(noCbrCover(book),'Portada CBR inesperada.');return;}
  if(reply.book.format!=='epub')return;
  if(graphicEpubAck(reply.book)){ensure(!book.coverFront&&!book.coverBack,'Portada gráfica inesperada.');return;}
  if(reply.embeddedCover.status==='COMMITTED'){
   ensure(book.coverFront===reply.embeddedCover.ref.id&&book.coverFrontKind==='embedded'&&book.coverFrontColor===reply.book.summary.coverFrontColor&&!book.coverBack,'Portada integrada no proyectada.');
  }else ensure(!book.coverFront&&!book.coverBack,'Portada inesperada.');
 }
 function originalCbrRaw(book){
  const raw=book?.source,hash=book?.summary?.contentHash;
  ensure(raw?.kind==='cbr'&&UUID.test(raw.id)&&/^[a-f0-9]{64}$/.test(raw.sha)&&Number.isSafeInteger(raw.size)&&raw.size>=7&&raw.size<=120*1024*1024,'Origen CBR no confirmado.');
  const expected=raw.size<=64*1024*1024?hash===raw.sha:new RegExp('^sha256-chunks-v1:'+raw.size+':[a-f0-9]{64}$').test(hash);
  ensure(expected,'Huella CBR no confirmada.');return raw;
 }
 function verifyOriginalCbrIdentity(r,origin,receipt,generation,before){
  const proof=r.originalCbrCover,book=r.book;
  ensure(book?.format==='cbr'&&book.representation==='ORIGINAL'&&r.duplicate===false&&proof?.kind==='original-cbr-cover'&&proof.origin===origin&&proof.receiptId===receipt&&proof.generation===generation&&UUID.test(proof.sourceOperation)&&proof.sourceRevision===before+2,'Recibo CBR no confirmado.');
  const raw=originalCbrRaw(book);ensure(UUID.test(book.id)&&UUID.test(book.incarnation)&&new Set([book.id,book.incarnation,raw.id,proof.sourceOperation,receipt]).size===5,'Identidad CBR no confirmada.');
 }
 function verifyOriginalCbrCommit(r,before){
  const proof=r.originalCbrCover,book=r.book,receipt=proof.receipt,ref=proof.ref;
  ensure(receipt?.kind==='cover'&&UUID.test(receipt.operation)&&receipt.operation!==proof.sourceOperation&&receipt.before===before+2&&receipt.revision===before+3&&r.revision===before+3&&receipt.entry===book.id&&receipt.incarnation===book.incarnation&&/^[a-f0-9]{64}$/.test(receipt.digest),'Recibo de portada CBR no confirmado.');
  verifyEmbeddedImage(proof);
  ensure(![book.id,book.incarnation,book.source.id].includes(ref.id)&&book.summary?.coverFront===ref.id&&book.summary.coverFrontKind==='embedded'&&/^#[0-9a-f]{6}$/i.test(book.summary.coverFrontColor)&&!cbrCoverFields.filter(field=>field.startsWith('coverBack')).some(field=>Object.hasOwn(book.summary,field)),'Portada CBR no confirmada.');
 }
 function verifyOriginalCbrCover(r,origin,receipt,generation,before){
  verifyOriginalCbrIdentity(r,origin,receipt,generation,before);
  const proof=r.originalCbrCover;
  if(proof.status==='COMMITTED'){ensure(Object.keys(proof).length===10,'Recibo de portada CBR incompatible.');verifyOriginalCbrCommit(r,before);return;}
  ensure(proof.status==='UNAVAILABLE'&&Object.keys(proof).length===7&&r.revision===before+2&&noCbrCover(r.book.summary),'Estado de portada CBR no confirmado.');
 }
 function verifyOriginalCbrProjection(r,book,revision){
  ensure(revision===r.revision&&book?.entryId===r.book.id&&book.incarnation===r.book.incarnation&&book.representation==='ORIGINAL'&&book.format==='cbr','Proyección CBR no confirmada.');
  ensure(['id','size','sha','kind'].every(field=>book.source[field]!=null&&book.source[field]===r.book.source[field])&&book.contentHash===r.book.summary?.contentHash,'Origen CBR no proyectado.');
  ensure(cbrCoverFields.every(field=>r.book.summary?.[field]===book[field]),'Portada CBR no proyectada.');
 }
 function verifyDuplicateRoot(proof,book){
  ensure(UUID.test(proof.rootEntry)&&UUID.test(proof.rootIncarnation)&&proof.rootEntry!==proof.rootIncarnation,'Raíz histórica inválida.');
  if(proof.rootEntry===book.id||proof.rootIncarnation===book.incarnation){
   ensure(proof.rootEntry===book.id&&proof.rootIncarnation===book.incarnation,'Raíz histórica incoherente.');
  }else verifyDerivedOwner({oldEntry:proof.rootEntry,oldIncarnation:proof.rootIncarnation},book);
 }
 function verifyDerivedDuplicate(r,origin,receipt,generation,revision,books){
  const proof=r.derivedDuplicate,book=r.book;
  ensure(r.derivedRebind===undefined&&r.embeddedCover===undefined&&r.duplicate===true&&r.revision===revision&&book?.representation==='LEGACY_DERIVED_V2','Duplicado histórico sin confirmar.');
  ensure(['txt','epub','cbz','cbr'].includes(book.format)&&proof?.kind===`legacy-derived-${derivedAckFormat(book)}-duplicate`&&proof.origin===origin&&proof.receipt===receipt&&proof.generation===generation&&UUID.test(proof.op),'Recibo histórico inválido.');
  verifyDuplicateRoot(proof,book);
  verifyDerivedHashes(proof,book);
  const b=books.find(row=>row.entryId===book.id&&row.incarnation===book.incarnation);
  verifyDerivedProjection(r,b,proof);
  if(book.format==='cbr')ensure(cbrCoverFields.every(field=>book.summary?.[field]===b[field]),'Portada CBR del duplicado no confirmada.');
  return r;
 }
 function duplicateResponse(reply){return reply?.duplicate===true||reply?.derivedDuplicate!==undefined;}
 function verifyImportDuplicate(r,origin,receipt,generation,revision,books){
  ensure(r.originalCbrCover===undefined,'Duplicado CBR no puede modificar la portada.');
  if(r.derivedDuplicate!==undefined||r.book?.representation==='LEGACY_DERIVED_V2')return verifyDerivedDuplicate(r,origin,receipt,generation,revision,books);
  ensure(r.derivedRebind===undefined&&r.embeddedCover===undefined,'Recibo histórico incompatible.');
  return verifyDuplicateAck(r,revision,books);
 }
 function verifyDuplicateAck(r,revision,books){
  ensure(r.revision===revision,'Recibo de duplicado obsoleto.');
  const b=books.find(row=>row.entryId===r.book?.id&&row.incarnation===r.book?.incarnation);
  ensure(b?.representation==='ORIGINAL'&&b.format===r.book.format&&r.book.representation===b.representation,'Ejemplar duplicado no confirmado.');
  ensure(['id','size','sha','kind'].every(field=>b.source[field]!=null&&b.source[field]===r.book.source?.[field]),'Origen duplicado no confirmado.');
  if(b.format==='cbr')ensure(cbrCoverFields.every(field=>r.book.summary?.[field]===b[field]),'Portada CBR del duplicado no confirmada.');return r;
 }

export async function createNativeProductRepository({host,state,storage}){
 ensure(host?.call&&host?.readRange&&state.mode==='ACTIVE','Autoridad nativa requerida.');
 let revision=state.revision,books=[],blocked=null,nativeBookmarks=new Map();let tail=Promise.resolve();
 const serial=fn=>{const next=tail.then(()=>{if(blocked)throw blocked;return fn();});tail=next.catch(()=>{});return next;};
 const assertBook=book=>{const row=books.find(b=>b.entryId===book.entryId&&b.incarnation===book.incarnation);ensure(row,'Ejemplar obsoleto.');return row;};
 async function refresh(){
  const status=await host.call('catalogStatus');ensure(status?.mode==='ACTIVE'&&Number.isSafeInteger(status.revision)&&status.pending===0,'Biblioteca nativa requiere recuperación.');
  const rows=[];let offset=0;while(offset!==-1){const result=await host.call('catalogList',status.revision,offset);ensure(result?.revision===status.revision&&Array.isArray(result.books)&&result.books.length<=5&&Number.isInteger(result.nextOffset),'Catálogo incompleto.');
   rows.push(...result.books.map(projectRow));ensure(rows.length<=5000,'Límite de catálogo.');ensure(result.nextOffset===-1||result.nextOffset===offset+result.books.length&&result.books.length>0,'Orden de catálogo inválido.');offset=result.nextOffset;}
  ensure(new Set(rows.map(b=>b.entryId)).size===rows.length&&rows.length===status.books,'Catálogo inconsistente.');
  books=rows;nativeBookmarks=new Map(rows.filter(b=>validPage(b.legacyBookmark)).map(b=>[b.entryId,b.legacyBookmark]));revision=status.revision;return books;
 }
 await refresh();
 const legacyDemo=await host.call('catalogLegacyDemo');
 if(legacyDemo!==null){
  ensure(isDemo(legacyDemo?.book)&&validPage(legacyDemo.index)&&validPage(legacyDemo.page)&&typeof legacyDemo.book.content==='string','Cuento historico invalido.');
 }
 // The native journal returns a preferences object for any legacy inventory.
 // Null identifies a fresh activation, not an old shelf that omitted the demo.
 const legacyPrefs=await host.call('catalogLegacyRoomPreferences');
 validateLegacyRoomPreferences(legacyPrefs,legacyDemo);
 const bundledDemo={book:createBundledDemo(),index:0,page:0,bookmark:null,reader:null};
 const demoProjection=()=>legacyDemo??(legacyPrefs===null||books.length===0?bundledDemo:null);
 const projectedBooks=()=>{const result=[...books],demo=demoProjection();if(demo)result.splice(Math.min(demo.index,result.length),0,demo.book);return result;};
 const ownsDemo=book=>!!book&&demoProjection()?.book===book;
 let prefs=loadRoomPreferences(storage);
 if(storage.getItem(PREFS_KEY)===null&&legacyPrefs!==null)prefs={...settingsOnly(legacyPrefs.prefs),selectedEntryId:legacyPrefs.selectedEntryId};
 function preferredIndex(projected){
  if(Object.hasOwn(prefs,'selectedEntryId')&&(prefs.selectedEntryId===null||typeof prefs.selectedEntryId==='string'&&UUID.test(prefs.selectedEntryId))){
   const found=projected.findIndex(b=>prefs.selectedEntryId===null?ownsDemo(b):b.entryId===prefs.selectedEntryId);
   return Math.max(0,found);
  }
  return validPage(prefs.bookIndex)?Math.min(prefs.bookIndex,Math.max(0,projected.length-1)):0;
 }
 function selectedRoomSettings(s){
  const next=settingsOnly(s),index=validPage(s.bookIndex)&&s.bookIndex<s.books.length?s.bookIndex:preferredIndex(s.books);
  next.bookIndex=index;const selected=s.books[index];if(selected)next.selectedEntryId=ownsDemo(selected)?null:selected.entryId;else delete next.selectedEntryId;
  return next;
 }
 function initialProjection(){
  const projected=projectedBooks(),demo=demoProjection(),positions={},pdfPositions={},bookmarks={};
  projected.forEach((book,index)=>{
   if(ownsDemo(book)){positions[index]=validPage(prefs.demoPage)?prefs.demoPage:demo.page;const mark=validPage(prefs.demoBookmark)?prefs.demoBookmark:demo.bookmark;if(validPage(mark))bookmarks[index]=mark;return;}
   if(book.format==='pdf')pdfPositions[book.pdfKey]=book.page;else positions[index]=book.page;
   if(nativeBookmarks.has(book.entryId))bookmarks[index]=nativeBookmarks.get(book.entryId);
  });
  const bookIndex=preferredIndex(projected);
  return {...prefs,books:projected,bookIndex,positions,pdfPositions,bookmarks,page:positions[bookIndex]??0};
 }
 function demoReader(){
  const raw=storage.getItem(DEMO_READER_KEY);
  const record=raw===null?legacyDemo?.reader??null:JSON.parse(raw);
  ensure(record===null||record&&typeof record==='object'&&!Array.isArray(record),'Registro del cuento invalido.');
  return {page:prefs.demoPage??legacyDemo?.page??0,record:record?{text:record}:{}};
 }
 async function bookMetadata(book){
  const b=assertBook(book),reply=await host.call('catalogBookMetadata',revision,b.entryId,b.incarnation);
  let metadata;try{metadata=JSON.parse(reply.metadata);}catch{throw Error('Metadatos nativos inválidos.');}
  ensure(metadata&&typeof metadata==='object'&&!Array.isArray(metadata),'Metadatos nativos inválidos.');
  // Only existing product presentation fields, never use metadata to replace owner/refs.
  for(const field of ['contentHash','author','metadata','collection','collectionPath','coverFront','coverBack','warnings','sourceName','driveId','textPreview','language'])if(Object.hasOwn(metadata,field))book[field]=metadata[field];
  return book;
 }
 async function nativeRange(book){
  const initial=assertBook(book),purpose=initial.representation==='LEGACY_DERIVED_V2'?'derived':'original';
   ensure(book.source?.id===initial.source.id&&book.source.sha===initial.source.sha&&book.source.size===initial.source.size,'Fuente obsoleta.');
  let boundRevision=-1,lease,closed=false;
  function currentLease(){
   ensure(!closed,'Fuente cerrada.');const b=assertBook(initial);
   ensure(b.source.id===initial.source.id&&b.source.sha===initial.source.sha&&b.source.size===initial.source.size,'Fuente cambió.');
   if(boundRevision!==revision){
    // An already-confirmed native mutation retired prior revision. Rebind before a *new*
    // requested range, never retry a stale or failed response.
    boundRevision=revision;lease=createOriginalRangeSource({book:b,revision,purpose,host:{
     catalogOpenSource:(...a)=>host.call(purpose==='derived'?'catalogOpenDerived':'catalogOpenSource',...a),catalogCloseSource:(...a)=>host.call('catalogCloseSource',...a),
     readWindow:(p,handle,r,offset,count)=>host.readRange({purpose:p,handle,revision:r,offset,count})
    }});
   }return lease;
  }
  return {size:initial.source.size,async read(offset,count,{signal}={}){
   ensure(Number.isSafeInteger(offset)&&Number.isInteger(count)&&count>=0&&count<=4*1024*1024&&offset>=0&&offset<=initial.source.size-count,'Rango inválido.');
   const out=new Uint8Array(count),current=currentLease();
   for(let i=0;i<count;i+=524288){if(signal?.aborted)throw signal.reason||Error('Cancelado');out.set(await current.read(offset+i,Math.min(524288,count-i)),i);}
   ensure(boundRevision===revision,'Fuente cambió durante la lectura.');return out;
  },async close(){closed=true;if(lease&&boundRevision===revision)await lease.close();}};
 }
 async function mutate(op,args){const r=await host.call(op,revision,...args);ensure(Number.isSafeInteger(r?.revision)&&r.revision>revision,'Mutación nativa sin confirmar.');await refresh();return r;}
 async function confirmDerivedImport(r,origin,receipt,generation,before){
  ensure(r.originalCbrCover===undefined,'Recibo CBR original incompatible.');verifyDerivedRebind(r,origin,receipt,generation,before);await refresh();
  ensure(revision===r.revision,'Revisión histórica no confirmada.');const projected=books.find(row=>row.entryId===r.book.id);verifyDerivedProjection(r,projected);verifyEmbeddedProjection(r,projected);return r;
 }
 async function confirmOriginalCbrImport(r,origin,receipt,generation,before){
  ensure(r?.embeddedCover===undefined,'Recibo CBR incompatible.');verifyOriginalCbrCover(r,origin,receipt,generation,before);await refresh();
  verifyOriginalCbrProjection(r,books.find(row=>row.entryId===r.book.id),revision);return r;
 }
 async function confirmOriginalImport(r){
  ensure(r?.embeddedCover===undefined&&(r?.duplicate===false||r?.duplicate===undefined)&&Number.isSafeInteger(r.revision)&&r.revision>revision,'Mutación nativa sin confirmar.');
  await refresh();ensure(books.find(row=>row.entryId===r.book?.id)?.representation!=='LEGACY_DERIVED_V2','Falta el recibo histórico nativo.');return r;
 }
 async function importReceipt(origin,receipt,generation){
  const before=revision,r=await host.call('catalogImport',revision,origin,receipt,generation);
  if(duplicateResponse(r))return verifyImportDuplicate(r,origin,receipt,generation,revision,books);
  if(r?.derivedRebind!==undefined||r?.book?.representation==='LEGACY_DERIVED_V2')return confirmDerivedImport(r,origin,receipt,generation,before);
  if(r?.book?.format==='cbr'||r?.originalCbrCover!==undefined)return confirmOriginalCbrImport(r,origin,receipt,generation,before);
  return confirmOriginalImport(r);
 }
 const repo={
  nativeAuthority:true,
  get initial(){return initialProjection();},
  get revision(){return revision;},
  get damaged(){return !!blocked;},get recoveryRequired(){return blocked?.message||null;},
  blockWrites(message){blocked=message instanceof Error?message:Error(String(message));},
  refresh:()=>serial(refresh),runMutation:action=>serial(()=>action(Object.freeze({revision}))),
  hydrateBook:async book=>{
   if(!book?.entryId){ensure(ownsDemo(book),'Ejemplar obsoleto.');return book;}await bookMetadata(book);
   if(book.format==='txt'&&book.representation==='ORIGINAL'){
    const source=await nativeRange(book);try{ensure(source.size<=1_000_000,'Texto demasiado grande.');const chunks=[];for(let off=0;off<source.size;off+=524288)chunks.push(await source.read(off,Math.min(524288,source.size-off)));const {readLocalBook}=await import('./local-books.mjs');const record=await readLocalBook(new File(chunks,book.title+'.txt',{type:'text/plain'}));Object.assign(book,{content:record.content,structure:record.structure,warnings:record.warnings});}finally{await source.close();}
   }
   // Derived/EPUB require their actual typed adapter; do not show fabricated empty content.
   if(book.format==='epub'&&book.representation==='ORIGINAL')await hydrateNativeEpub(book,nativeRange);
   if(['txt','epub'].includes(book.format)&&book.representation==='LEGACY_DERIVED_V2'){
    await hydrateDerivedTextOrEpub(book,nativeRange);
   }
   if(['txt','epub'].includes(book.format)&&typeof book.content!=='string')book.textUnavailable=true;
   return book;
  },
  nativeRange,
  pickCover:(book,role)=>{const b=assertBook(book);return host.call('catalogPickCover',revision,b.entryId,b.incarnation,role);},
  assignCover:(book,role,receipt,generation)=>serial(()=>{const b=assertBook(book);return mutate('catalogAssignCover',[b.entryId,b.incarnation,role,receipt,generation]);}),
  readCover:(book,rear=false,opts={})=>serial(()=>readNativeCover(host,assertBook(book),revision,rear,opts)),
  pickLocal:()=>host.call('catalogPickLocal'),
  stageLocal:(selection,generation)=>host.call('catalogStageLocal',selection,generation),
  openComic:async key=>{
   const book=books.find(b=>b.comicKey===key||b.format==='epub'&&b.source.id===key);ensure(book,'Cómic no disponible.');
   if(book.format==='cbr'&&book.representation==='ORIGINAL'){
    const {openProductCbr}=await import('./product-cbr-reader.mjs');return openProductCbr({host,book,revision,resolveCurrent:()=>({book:assertBook(book),revision})});
   }
   const source=await nativeRange(book);
   try{
    if(book.representation==='LEGACY_DERIVED_V2'){await bookMetadata(book);const {openDerivedMedia}=await import('./product-derived-media.mjs');const value=await openDerivedMedia(source,book);ensure(value.profile==='decoded-pages'&&Array.isArray(value.pages),'Perfil gráfico histórico no confirmado.');return value;}
    if(book.format==='epub'){const {inspectNativeEpub}=await import('./local-books.mjs');const result=await inspectNativeEpub(source,book);ensure(result.kind==='graphic'&&result.reader,'EPUB gráfico no disponible.');return result.reader;}
    if(book.format==='cbz'){const {openComicZipIndex}=await import('./comic-library.mjs');const opened=await openComicZipIndex(source,book.title+'.cbz',{fuseAdmission:true});return {...opened,close(){opened.close();void source.close();}};}
    throw Error('Lector nativo de formato no disponible.');
   }catch(e){await source.close();throw e;}
  },
  transcriptOptions:Object.freeze({
   secure:host,
   readRange:range=>host.readRange(range),
   coordinate:action=>serial(action),
   resolveOwner:key=>{const b=books.find(row=>row.pdfKey===key);if(!b)return null;return {entry:b.entryId,incarnation:b.incarnation,media:b.source.id,sha:b.source.sha,size:b.source.size,revision};}
  }),
  importNativeReceipt:(origin,receipt,generation)=>serial(()=>importReceipt(origin,receipt,generation)),
  moveBook:(book,collections)=>serial(()=>{const b=assertBook(book);return mutate('catalogMove',[b.entryId,b.incarnation,collectionWire(collections)]);}),
  removeBook:book=>serial(()=>{const b=assertBook(book);return mutate('catalogRemove',[crypto.randomUUID(),b.entryId,b.incarnation]);}),
  readReaderRecord:book=>serial(async()=>{if(ownsDemo(book))return demoReader();const b=assertBook(book);const r=await host.call('catalogReaderRecord',revision,b.entryId,b.incarnation);const record={page:r.page,record:JSON.parse(r.readerRecord)};return r.preparedRestore?{...record,preparedRestore:r.preparedRestore,preparedAnchorPage:r.preparedAnchorPage}:record;}),
  saveReaderRecord:(book,page,kind,delta)=>serial(()=>{if(ownsDemo(book)){ensure(kind==='text','Registro del cuento invalido.');storage.setItem(DEMO_READER_KEY,JSON.stringify(delta));return true;}const b=assertBook(book);return mutate('catalogProgress',[crypto.randomUUID(),b.entryId,b.incarnation,page,{kind,delta}]);}),
  persistProjection:async getState=>{
   // Room prefs separate from authoritative catalog and reader record. Explicit native
   // reader/move/remove/import operations must replace prior generic save calls.
   const s=getState(),media=(s.books||[]).filter(b=>b.format);
   ensure(media.length===books.length&&media.every((b,i)=>b.entryId===books[i].entryId&&b.incarnation===books[i].incarnation),'Cambios de biblioteca requieren operación nativa.');
   const demoIndex=s.books.findIndex(ownsDemo),expectedDemoIndex=projectedBooks().findIndex(ownsDemo);
   ensure(s.books.filter(b=>!b.format).length===(demoIndex<0?0:1)&&demoIndex===expectedDemoIndex,'Cuento historico inconsistente.');
   for(const [index,book] of s.books.entries())if(book.format)ensure((s.bookmarks?.[index]??undefined)===nativeBookmarks.get(book.entryId),'Marcador requiere lector nativo.');
   const next=selectedRoomSettings(s);
   if(demoIndex>=0){
    const demoPage=s.positions?.[demoIndex],demoBookmark=s.bookmarks?.[demoIndex];
    if(validPage(demoPage))next.demoPage=demoPage;
    if(validPage(demoBookmark))next.demoBookmark=demoBookmark;
   }
   storage.setItem(PREFS_KEY,JSON.stringify(next));prefs=next;return repo.initial;
  }
 };
 return Object.freeze(repo);
}
export async function createCandidateLibraryRepository({port,storage,createBrowser,required=true,withBrowserAuthority,allowFreshCandidate=false,host:browserHost=globalThis}){
 const host={...port,catalogStatus:()=>port.call('catalogStatus'),withBrowserAuthority};
 if(required&&allowFreshCandidate){const state=await host.catalogStatus();if(state.mode==='EMPTY'||state.mode==='SHADOW'&&state.books===0){const {activateFreshCandidate}=await import('./product-catalog-migration.mjs');await activateFreshCandidate({port,storage,host:browserHost});}}
 return createProductCatalogRepository({required,host,createBrowser,createNative:({state})=>createNativeProductRepository({host,state,storage})});
}
