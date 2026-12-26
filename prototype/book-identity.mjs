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
export function planIdentityMigration(state, {newId=()=>crypto.randomUUID()}={}) {
  if (state.identityVersion > IDENTITY_VERSION) throw Error('Versión de identidad no compatible.');
  const books = state.books || [];
  const counts = new Map(), ids = new Map();
  // Include persisted legacy aliases (but not newly generated current entry IDs).
  for (const book of books) {
    if (!book.format) continue;
    if(isEntryId(book.entryId))ids.set(book.entryId,(ids.get(book.entryId)||0)+1);
    const old = book.identityVersion === IDENTITY_VERSION ? book.legacyReaderIdentity : legacyIdentity(book);
    if (safeKey(old)) counts.set(old,(counts.get(old)||0)+1);
  }
  // An old removed entry can have shared the same legacy key: do not infer owner.
  for (const previous of Object.values(state.removedProgress || {})) {
    const old = previous?.legacyReaderIdentity || previous?.identity;
    if (safeKey(old) && !old.startsWith('entry:')) {
      // Duplicate aliases for the same removed entry must not count twice.
      const active = books.some(book => isEntryId(book.entryId) && 'entry:'+book.entryId === previous.identity);
      if (!active) counts.set(old,Math.max(2,counts.get(old)||0));
    }
  }
  const used = new Set();
  const next = books.map(book => {
    if (!book.format) return book;
    const valid = isEntryId(book.entryId) && ids.get(book.entryId)===1;
    let entryId = book.entryId;
    if (!valid) {
      entryId = newId();
      if (!isEntryId(entryId) || used.has(entryId) || ids.has(entryId)) throw Error('No se pudo generar identidad única.');
    }
    used.add(entryId);
    const old = book.identityVersion===IDENTITY_VERSION
      ? valid ? book.legacyReaderIdentity : 'entry:'+book.entryId
      : legacyIdentity(book);
    const legacyReaderIdentity = safeKey(old) && !old.startsWith('demo:') && counts.get(old) === 1 ? old : undefined;
    if(valid && book.identityVersion===IDENTITY_VERSION && legacyReaderIdentity===book.legacyReaderIdentity)return book;
    // Ambiguous keys are retained in original reader storage without attaching
    // their records to an arbitrary entry. The marker makes review possible.
    return {...book,entryId,identityVersion:IDENTITY_VERSION,legacyReaderIdentity,
      ambiguousLegacyIdentity:!legacyReaderIdentity && safeKey(old) ? old : book.ambiguousLegacyIdentity};
  });
  if (state.identityVersion === IDENTITY_VERSION && next.every((book,i)=>book===books[i])) return state;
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
