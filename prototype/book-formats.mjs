// Format capabilities are independent of persistence and presentation.
// Image-only EPUB is discovered by its adapter, not by file extension alone.
const descriptors = [
  { id: 'txt', mime: 'text/plain', adapter: 'text', reader: 'text' },
  { id: 'pdf', mime: 'application/pdf', adapter: 'text', reader: 'graphic' },
  { id: 'epub', mime: 'application/epub+zip', adapter: 'epub', reader: 'text' },
  { id: 'cbz', mime: 'application/vnd.comicbook+zip', adapter: 'comic', reader: 'graphic' },
  { id: 'cbr', mime: 'application/vnd.comicbook-rar', adapter: 'comic', reader: 'graphic' },
];
export const BOOK_FORMATS = Object.freeze(descriptors.map(Object.freeze));
export function formatDescriptor(id) {
  return BOOK_FORMATS.find(format => format.id === id) ?? null;
}
export function namedFormat(file) {
  const extension = String(file.name || '').toLowerCase().match(/\.([^.]+)$/)?.[1];
  return formatDescriptor(extension);
}
export function textFormat(file) {
  const named = namedFormat(file);
  if (named && named.adapter !== 'comic') return named.id;
  const mime = String(file.type || '').split(';')[0].toLowerCase();
  return BOOK_FORMATS.find(format => format.adapter !== 'comic' && format.mime === mime)?.id ?? null;
}
export function storedReader(book) {
  return book.comicKey || book.pdfKey ? 'graphic' : 'text';
}
