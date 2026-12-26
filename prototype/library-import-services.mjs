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
 const legacy=createImportJournal(storage);
 const ledger=options.ledger;
 const journal=ledger?{
  begin:token=>ledger.beginImport(token),
  inspect:(ticket,record)=>ledger.inspect(ticket,record),
  noteWritten:(ticket,record,token)=>ledger.markWritten(ticket,record,token),
  markCommitted:(ticket,token,record)=>ledger.markCommitted(ticket,token,record),
  finish:async(ticket,token,record)=>{try{return await ledger.committed(ticket,token,{book:record,retain:!!record.warnings?.length});}catch{return false;}},
  retain:()=>{}
 }:legacy;
 return {importBook:createBookImporter({...options,services:bookImportServices,journal}),
   recover:async books=>{
    const previous=await legacy.reconcile(books,bookImportServices);
    if(!ledger)return previous;
    try{const current=await options.mutate(async token=>{await options.recoverCleanup?.(token);return ledger.reconcile(token);});return {recovered:0,blocked:previous.blocked||current.blocked};}
    catch{return {recovered:0,blocked:true};}
   }};
}
