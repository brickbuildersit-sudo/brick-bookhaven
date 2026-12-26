// Produce a complete next metadata snapshot before any persistent or live mutation.
function withoutIndex(values, removedIndex) {
  const next = {};
  for (const [key, value] of Object.entries(values)) {
    const index = Number(key);
    if (Number.isInteger(index) && index !== removedIndex) {
      next[index > removedIndex ? index - 1 : index] = value;
    }
  }
  return next;
}
function rememberRemovedProgress(prior,book,progress){
  const removedProgress = {...prior};
  for (const key of [book.contentHash, book.driveId, ...(book.driveIds || [])].filter(Boolean)) {
    // Prevent prototype keys from changing the dictionary itself.
    const previous=Object.hasOwn(removedProgress,key)?removedProgress[key]:null;
    const oldIdentities=previous?.ambiguous?previous.identities:previous?[previous.identity]:[];
    const identities=[...new Set([...oldIdentities,progress.identity])];
    const value=identities.length===1?progress:{ambiguous:true,identities};
    Object.defineProperty(removedProgress, key, {value, enumerable: true, writable: true, configurable: true});
  }
  const keys = Object.keys(removedProgress);
  for (const key of keys.slice(0, Math.max(0, keys.length - 5000))) delete removedProgress[key];
  return removedProgress;
}
export function planRemoval(state, book, identity, demo) {
  const index = state.books.indexOf(book);
  if (index < 0 || !book.format) throw Error('Este ejemplar no se puede quitar.');
  const currentPositions = {...state.positions, [state.bookIndex]: state.page};
  const progress = {
    identity, page: currentPositions[index] || 0, bookmark: state.bookmarks[index],
    pdfPage: state.pdfPositions[book.pdfKey], collectionPathOverride: book.collectionPathOverride
  };
  if(book.legacyReaderIdentity)progress.legacyReaderIdentity=book.legacyReaderIdentity;
  const removedProgress=rememberRemovedProgress(state.removedProgress,book,progress);
  const remaining = state.books.filter(candidate => candidate !== book);
  const books = remaining.length ? remaining : [demo];
  const bookIndex = state.bookIndex === index ? Math.max(0, Math.min(index, books.length - 1))
    : state.bookIndex > index ? state.bookIndex - 1 : state.bookIndex;
  const positions = withoutIndex(currentPositions, index);
  const pdfPositions = {...state.pdfPositions};
  if (book.pdfKey && !remaining.some(candidate=>candidate.pdfKey===book.pdfKey)) delete pdfPositions[book.pdfKey];
  const page = positions[bookIndex] ?? 0;
  positions[bookIndex] = page;
  return {books, bookIndex, page, positions, pdfPositions,
    bookmarks: withoutIndex(state.bookmarks, index), removedProgress};
}
// Returns only unreferenced media. The caller must persist metadata before GC.
export function unreferencedMedia(book, remaining) {
  const jobs = [];
  for (const [field, kind] of [['pdfKey', 'pdf'], ['comicKey', 'comic'], ['textKey', 'text']]) {
    if (book[field] && !remaining.some(candidate => candidate[field] === book[field])) {
      jobs.push({kind, key: book[field]});
    }
  }
  for (const key of new Set([book.coverFront, book.coverBack])) {
    if (key && !remaining.some(candidate => candidate.coverFront === key || candidate.coverBack === key)) {
      jobs.push({kind: 'cover', key});
    }
  }
  return jobs;
}
export function replaceIndexMap(destination, source) {
  if(destination===source)return;
  for (const key of Object.keys(destination)) delete destination[key];
  Object.assign(destination, source);
}
