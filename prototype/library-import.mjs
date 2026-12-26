import {namedFormat} from './book-formats.mjs';
import {contentFingerprint} from './content-fingerprint.mjs';
async function parse(file,services,progress,keys){
 const adapter=namedFormat(file)?.adapter;
 if(adapter==='comic')return services.importComic(file,keys.comicKey);
 if(adapter==='epub'){const record=await services.importImageEpub(file,keys.comicKey);if(record)return record;}
 return services.readLocalBook(file,{onProgress:progress,allowVisualOnly:true,deferPdf:true});
}
async function prepareCovers(record,file,s,keys){
 if(record.format==='pdf'){
  record.pdfKey=await s.storePdf(file,keys.pdfKey);
  try{const {warnings=[],...covers}=await s.persistPdfCoverPair(file,keys);Object.assign(record,covers);record.warnings.push(...warnings);}
  catch{record.warnings.push('No se pudieron precargar las cubiertas del PDF; se reintentará desde la copia local.');}
 }
 if(record.embeddedCover){
  try{const {key,color}=await s.storeCoverWithColor(record.embeddedCover,keys.coverFront);record.coverFront=key;record.coverFrontColor=color;record.coverFrontKind='embedded';}
  catch{record.warnings.push('No se pudo guardar la portada del EPUB.');}
  delete record.embeddedCover;
 }
}
function applySource(record,source){
 if(!source)return;
 record.driveId=source.id;
 if(Array.isArray(source.path))record.collectionPath=source.path;
 if(source.title)record.title=source.title;
}
function findSourceBook(source,driveIndex,getBooks){
 const index=source?driveIndex(source.id,source.legacyId):-1;
 return index>=0?getBooks()[index]:null;
}
function linkDuplicateSource(existing,source,driveIndex,save){
 if(!source||driveIndex(source.id)>=0)return;
 const previous=existing.driveIds;
 existing.driveIds=[...new Set([...(Array.isArray(previous)?previous:[]),source.id])];
 try{save();}catch(error){existing.driveIds=previous;throw error;}
}
async function stageMedia(file,source,progress,keys,contentHash,s){
 const record=await parse(file,s,progress,keys);
 if(contentHash)record.contentHash=contentHash;
 await prepareCovers(record,file,s,keys);
 applySource(record,source);
 if(record.content)record.textKey=await s.storeBookText(record.content,record.structure,keys.textKey);
 return record;
}
function quarantineFailure(error,ticket,journal,onUncertainCommit,commitAttempted){
 const outcome=journal?.inspect(ticket)??'unknown';
 journal?.retain(ticket);
 if(commitAttempted&&outcome!=='unreferenced')onUncertainCommit(error);
 if(outcome==='referenced')return new Error('El libro quedó guardado. Vuelve a abrir BookHaven para recargar la biblioteca.',{cause:error});
 return error;
}
/** Stage media then commit metadata. Synchronous commit callback must either
 * return a durable receipt before presentation. No DOM dependencies.
 * Without a shared mutation lock, failed media is quarantined rather than deleted. */
export function createBookImporter({getBooks,driveIndex,save,commit,services:s,journal=null,onUncertainCommit=()=>{}}){
 return async function importBook(file,{source,progress}={}){
  const imported=findSourceBook(source,driveIndex,getBooks);
  if(imported)return {...imported,duplicate:true};
  const contentHash=await contentFingerprint(file);
  const existing=contentHash?getBooks().find(book=>book.contentHash===contentHash):null;
  if(existing){
   linkDuplicateSource(existing,source,driveIndex,save);
   return {...existing,duplicate:true};
  }
  const ticket=journal?.begin(),keys=ticket?.keys||{};
  let record,commitAttempted=false;
  try{
   record=await stageMedia(file,source,progress,keys,contentHash,s);
   commitAttempted=true;
   const receipt=commit(record,source);
   if(receipt?.presentationError)throw receipt.presentationError;
  }catch(error){
   // A callback can fail after commit. Unknown outcomes must retain media.
   throw quarantineFailure(error,ticket,journal,onUncertainCommit,commitAttempted);
  }
  // Committed media is retained even if removal of the journal fails.
  journal?.finish(ticket);
  return record;
 };
}
