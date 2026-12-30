import {browserReaderStorage} from './reader-storage-port.mjs';
/** Reader view gets exactly one preloaded native record. Preferences remain local
 * presentation data; book position/annotations never go to the browser book store. */
export async function createNativeReaderStorage(repository,book,{notify=()=>{},preferences=browserReaderStorage(),pageForText}={}){
 const initial=await repository.readReaderRecord(book);let committed=initial.record||{},tail=Promise.resolve(true),failed=false;
 const read=kind=>committed[kind]?structuredClone(committed[kind]):null;
 function save(kind,value,page){
  if(failed)return Promise.resolve(false);
  const snapshot=structuredClone(value);
  const ack=tail.then(async()=>{
   if(failed)return false;
   try{const receipt=await repository.saveReaderRecord(book,page,kind,snapshot);if(receipt===false)throw Error('Unconfirmed');committed={...committed,[kind]:snapshot};return true;}
   catch{failed=true;try{notify('No se pudo confirmar el progreso de lectura.');}catch{/* UI notification does not change ACK. */}return false;}
  });
  tail=ack;return ack;
 }
 return Object.freeze({text:()=>read('text'),graphic:()=>read('graphic'),
  preparedRestore:initial.preparedRestore,preparedAnchorPage:initial.preparedAnchorPage,
  saveText:(_book,value)=>initial.preparedRestore==='UNRESOLVED'?Promise.resolve(false):save('text',value,typeof pageForText==='function'?pageForText():initial.page||0),
  saveGraphic:(_book,value)=>save('graphic',value,book.pdfKey?value.index+1:0),
  preferences:preferences.preferences,saveOptions:preferences.saveOptions,motion:preferences.motion,flush:()=>tail});
}

/** Preflight the exact native book without changing selection or browser catalog.
 * A stale navigation owns no later result (success or failure). No fallback. */
export async function prepareNativeReaderOpening(repository,book,{current=()=>true,hydrate=true,...readerOptions}={}){
 if(!current())return {status:'STALE'};
 try{if(hydrate)await repository.hydrateBook(book);}
 catch{return {status:current()?'CONTENT_DENIED':'STALE'};}
 if(!current())return {status:'STALE'};
 try{const storage=await createNativeReaderStorage(repository,book,readerOptions);return current()?{status:'READY',storage}:{status:'STALE'};}
 catch{return {status:current()?'RECORD_DENIED':'STALE'};}
}
