import {createBookImporter} from './library-import.mjs';
import {createImportJournal} from './import-journal.mjs';
import {readLocalBook} from './local-books.mjs';
import {importComic,importImageEpub,forgetComic} from './comic-library.mjs';
import {storePdf,forgetPdf} from './pdf-library.mjs';
import {persistPdfCoverPair} from './book-covers.mjs';
import {storeCoverWithColor,forgetAssignedCover} from './assigned-covers.mjs';
import {storeBookText,forgetBookText} from './book-content.mjs';
export const bookImportServices=Object.freeze({readLocalBook,importComic,importImageEpub,forgetComic,storePdf,forgetPdf,persistPdfCoverPair,storeCoverWithColor,forgetAssignedCover,storeBookText,forgetBookText});

export function createLibraryImporter(storage,options){
 const journal=createImportJournal(storage);
 return {importBook:createBookImporter({...options,services:bookImportServices,journal}),
   recover:books=>journal.reconcile(books,bookImportServices)};
}
