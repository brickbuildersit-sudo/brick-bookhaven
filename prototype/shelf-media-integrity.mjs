import {mediaReferences,mediaKind} from './library-mutation-ledger.mjs';
import {hasStoredPdf} from './pdf-library.mjs';
import {hasStoredComic} from './comic-library.mjs';
import {hasStoredBookText} from './book-content.mjs';
import {hasStoredCover} from './assigned-covers.mjs';
const probes=Object.freeze({pdf:hasStoredPdf,comic:hasStoredComic,text:hasStoredBookText,cover:hasStoredCover});
// Check keys, not decoded blobs. Never invent media or remove the user's metadata.
export async function verifyShelfMedia(books,exists=probes){
 const seen=new Set();
 for(const book of books||[]){
  for(const [field,key] of Object.entries(mediaReferences(book))){
   const kind=mediaKind(field),id=kind+':'+key;
   if(seen.has(id))continue;
   seen.add(id);
   if(!await exists[kind](key))throw Error('Hay archivos locales no disponibles. Tu biblioteca se conserva en modo recuperación.');
  }
 }
}
