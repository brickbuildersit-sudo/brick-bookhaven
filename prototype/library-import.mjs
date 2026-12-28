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
async function linkDuplicateSource(existing,source,driveIndex,save,token){
 if(!source||driveIndex(source.id)>=0)return;
 const previous=existing.driveIds;
 existing.driveIds=[...new Set([...(Array.isArray(previous)?previous:[]),source.id])];
 try{await save(token);}catch(error){existing.driveIds=previous;throw error;}
}
async function stageMedia(file,source,progress,keys,contentHash,s){
 const record=await parse(file,s,progress,keys);
 if(contentHash)record.contentHash=contentHash;
 await prepareCovers(record,file,s,keys);
 applySource(record,source);
 if(record.content)record.textKey=await s.storeBookText(record.content,record.structure,keys.textKey);
 return record;
}
function quarantineFailure(error,ticket,journal,onUncertainCommit,commitAttempted,record,confirmed){
 const outcome=journal?.inspect(ticket,record)??'unknown';
 journal?.retain(ticket);
 if(commitAttempted&&outcome!=='unreferenced')onUncertainCommit(error);
 if(commitAttempted&&outcome==='referenced')return new Error(confirmed?'El libro quedó guardado. Vuelve a abrir BookHaven para recargar la biblioteca.':'No se pudo confirmar el guardado. Vuelve a abrir BookHaven para recuperar la biblioteca.',{cause:error});
 return error;
}
/** Stage media then commit metadata. Commit callback must either
 * return a durable receipt before presentation. No DOM dependencies.
 * Without a shared mutation lock, failed media is quarantined rather than deleted. */
export function createBookImporter({getBooks,driveIndex,save,commit,services:s,journal=null,onUncertainCommit=()=>{},mutate=action=>action(undefined),fingerprint=contentFingerprint}){
 async function importLocked(file,{source,progress},token){
  const imported=findSourceBook(source,driveIndex,getBooks);
  if(imported)return {...imported,duplicate:true};
  const contentHash=await fingerprint(file);
  const existing=contentHash?getBooks().find(book=>book.contentHash===contentHash):null;
  if(existing){
   await linkDuplicateSource(existing,source,driveIndex,save,token);
   return {...existing,duplicate:true};
  }
  const ticket=await journal?.begin(token),keys=ticket?.keys||{};
  let record,receipt,commitAttempted=false;
  try{
   record=await stageMedia(file,source,progress,keys,contentHash,s);
   await journal?.noteWritten?.(ticket,record,token);
   commitAttempted=true;
   receipt=await commit(record,source,token,()=>journal?.markCommitted?.(ticket,token,record),ticket);
   if(receipt?.presentationError)throw receipt.presentationError;
  }catch(error){
   // A callback can fail after commit. Unknown outcomes must retain media.
   throw quarantineFailure(error,ticket,journal,onUncertainCommit,commitAttempted,record,receipt?.committed===true);
  }
  // Committed media is retained even if removal of the journal fails.
  await journal?.finish(ticket,token,record);
  return record;
 };
 return (file,options={})=>mutate(token=>importLocked(file,options,token));
}
