// Persistent identity belongs to a shelf entry, not to a name, cover or media key.
// Version 1 is an additive metadata migration. Old reader keys are never deleted.
export const IDENTITY_VERSION = 1;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const safeKey = key => typeof key === 'string' && key.length > 0 && key.length <= 512 &&
  !['__proto__','prototype','constructor'].includes(key);
export const isEntryId = value => typeof value === 'string' && UUID.test(value);
export const isContentHash = value => typeof value === 'string' &&
  (/^[0-9a-f]{64}$/.test(value) || /^sha256-chunks-v1:[1-9][0-9]{0,8}:[0-9a-f]{64}$/.test(value));
export function legacyIdentity(book) {
  // Exact historic order; this is not used for creating new identities.
  return book.progressIdentity || book.contentHash || book.textKey || book.pdfKey || book.driveId || 'demo:'+book.title;
}
export function usableLegacyIdentity(book) {
  const key = legacyIdentity(book);
  return safeKey(key) && !key.startsWith('demo:') ? key : null;
}
export function bookIdentity(book) {
  if (!book.format) return 'demo:'+book.title;
  if (isEntryId(book.entryId)) return 'entry:'+book.entryId;
  // Read-only compatibility for old isolated consumers; never share by title.
  const key = usableLegacyIdentity(book) || book.comicKey;
  if (safeKey(key)) return key;
  throw Error('El ejemplar necesita un identificador persistente.');
}
export function readerRecord(records, book) {
  const key = bookIdentity(book);
  if(!records || typeof records!=='object' || Array.isArray(records))return null;
  if (Object.hasOwn(records, key)) return records[key];
  // A migrated alias is trusted only if explicitly authorized in the shelf plan.
  const previous = book.legacyReaderIdentity;
  if (safeKey(previous) && !previous.startsWith('demo:') && Object.hasOwn(records, previous)) {
    return structuredClone(records[previous]);
  }
  return null;
}
function markRemovedAliases(books,removedProgress,counts){
  for(const previous of Object.values(removedProgress||{})){
    const old=previous?.legacyReaderIdentity||previous?.identity;
    if(!safeKey(old)||old.startsWith('entry:'))continue;
    const active=books.some(book=>isEntryId(book.entryId)&&'entry:'+book.entryId===previous.identity);
    if(!active)counts.set(old,Math.max(2,counts.get(old)||0));
  }
}
function countLegacyKeys(books,removedProgress){
  const counts=new Map(),ids=new Map();
  for(const book of books){
    if(!book.format)continue;
    if(isEntryId(book.entryId))ids.set(book.entryId,(ids.get(book.entryId)||0)+1);
    const old=book.identityVersion===IDENTITY_VERSION?book.legacyReaderIdentity:legacyIdentity(book);
    if(safeKey(old))counts.set(old,(counts.get(old)||0)+1);
  }
  markRemovedAliases(books,removedProgress,counts);
  return {counts,ids};
}
function allocatedEntryId(book,valid,used,ids,newId){
  const entryId=valid?book.entryId:newId();
  if(!valid&&(!isEntryId(entryId)||used.has(entryId)||ids.has(entryId)))throw Error('No se pudo generar identidad única.');
  used.add(entryId);
  return entryId;
}
function migrateEntry(book,{counts,ids,used,newId}){
  if(!book.format)return book;
  const valid=isEntryId(book.entryId)&&ids.get(book.entryId)===1;
  const entryId=allocatedEntryId(book,valid,used,ids,newId);
  const old=book.identityVersion===IDENTITY_VERSION?(valid?book.legacyReaderIdentity:'entry:'+book.entryId):legacyIdentity(book);
  const legacyReaderIdentity=safeKey(old)&&!old.startsWith('demo:')&&counts.get(old)===1?old:undefined;
  if(valid&&book.identityVersion===IDENTITY_VERSION&&legacyReaderIdentity===book.legacyReaderIdentity)return book;
  return {...book,entryId,identityVersion:IDENTITY_VERSION,legacyReaderIdentity,
    ambiguousLegacyIdentity:!legacyReaderIdentity&&safeKey(old)?old:book.ambiguousLegacyIdentity};
}
export function planIdentityMigration(state,{newId=()=>crypto.randomUUID()}={}){
  if(state.identityVersion>IDENTITY_VERSION)throw Error('Versión de identidad no compatible.');
  const books=state.books||[],context={...countLegacyKeys(books,state.removedProgress),used:new Set(),newId};
  const next=books.map(book=>migrateEntry(book,context));
  if(state.identityVersion===IDENTITY_VERSION&&next.every((book,i)=>book===books[i]))return state;
  return {...state,identityVersion:IDENTITY_VERSION,books:next};
}
export function newBookIdentity(book, previous, newId=()=>crypto.randomUUID()) {
  const ref = previous?.identity;
  const id = typeof ref === 'string' && ref.startsWith('entry:') ? ref.slice(6) : null;
  const entryId = isEntryId(id) ? id : newId();
  if (!isEntryId(entryId)) throw Error('Identificador no válido.');
  const legacy = previous?.legacyReaderIdentity || (safeKey(ref) && !ref.startsWith('entry:') && !ref.startsWith('demo:') ? ref : undefined);
  return {...book,entryId,identityVersion:IDENTITY_VERSION,legacyReaderIdentity:legacy};
}
