// Metadata selectors: no storage writes, media decoding or DOM access.
export function driveBookIndex(books, catalog, id, legacyId = null) {
  const upgradedId = catalog.find(book => book.legacyId === id)?.id;
  const aliases = [id, legacyId, upgradedId].filter(Boolean);
  return books.findIndex(book =>
    aliases.includes(book.driveId) ||
    (Array.isArray(book.driveIds) && book.driveIds.some(key => aliases.includes(key))));
}
export function pendingBookIds(ids, books) {
  if (!Array.isArray(ids)) return [];
  return ids.filter(id => typeof id === 'string' && id.length <= 512 &&
    !books.some(book => book.driveId === id || book.driveIds?.includes(id))).slice(0, 5000);
}

// Resolve by persisted entry identity after an asynchronous catalog/shelf change.
// Old fixtures and the built-in demo retain their legacy projected index.
export function resolveLocalProjection(books,projection){
  if(projection?.entryId)return books.find(book=>book.entryId===projection.entryId)||null;
  if(projection?.demo)return books[projection.index]?.format?null:books[projection.index]||null;
  return null;
}
