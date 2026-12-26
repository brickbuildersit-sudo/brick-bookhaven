import {namedFormat} from './book-formats.mjs';
async function hash(file){
 if(file.size>64*1024*1024||!globalThis.crypto?.subtle)return null;
 const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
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
async function rollback(record,s){
 const jobs=[['pdfKey',s.forgetPdf],['comicKey',s.forgetComic],['coverFront',s.forgetAssignedCover],['coverBack',s.forgetAssignedCover],['textKey',s.forgetBookText]];
 // Each job is isolated so one failed cleanup cannot prevent the rest.
 return Promise.allSettled(jobs.filter(([field])=>record[field]).map(([field,remove])=>Promise.resolve().then(()=>remove(record[field]))));
}
function applySource(record,source){
 if(!source)return;
 record.driveId=source.id;
 if(Array.isArray(source.path))record.collectionPath=source.path;
 if(source.title)record.title=source.title;
}
/** Stage media then commit metadata. Synchronous commit callback must either
 * persist one metadata record or throw before committing. No DOM dependencies.
 * Cleanup is compensating, not a cross-IndexedDB atomic transaction. */
export function createBookImporter({getBooks,driveIndex,save,commit,services:s,journal=null}){
 return async function importBook(file,{source,progress}={}){
  const index=source?driveIndex(source.id,source.legacyId):-1;
  if(index>=0)return {...getBooks()[index],duplicate:true};
  const contentHash=await hash(file);
  const existing=contentHash?getBooks().find(b=>b.contentHash===contentHash):null;
  if(existing){
   if(source&&driveIndex(source.id)<0){
    const previous=existing.driveIds;
    existing.driveIds=[...new Set([...(Array.isArray(previous)?previous:[]),source.id])];
    try{save();}catch(error){existing.driveIds=previous;throw error;}
   }
   return {...existing,duplicate:true};
  }
  const ticket=journal?.begin(),keys=ticket?.keys||{};
  let record;
  try{
   record=await parse(file,s,progress,keys);
   if(contentHash)record.contentHash=contentHash;
   await prepareCovers(record,file,s,keys);
   applySource(record,source);
   if(record.content)record.textKey=await s.storeBookText(record.content,record.structure,keys.textKey);
   commit(record,source);
  }catch(error){
   const cleanup=await rollback(ticket?keys:record||{},s);
   if(cleanup.every(result=>result.status==='fulfilled'))journal?.finish(ticket);
   throw error;
  }
  // Committed media is retained even if removal of the journal fails.
  journal?.finish(ticket);
  return record;
 };
}
