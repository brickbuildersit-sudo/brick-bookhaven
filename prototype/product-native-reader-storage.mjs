import {browserReaderStorage} from './reader-storage-port.mjs';
/** Reader view gets exactly one preloaded native record. Preferences remain local
 * presentation data; book position/annotations never go to the browser book store. */
export async function createNativeReaderStorage(repository,book,{notify=()=>{},preferences=browserReaderStorage(),pageForText}={}){
 const initial=await repository.readReaderRecord(book);let committed=initial.record||{},tail=Promise.resolve(),failed=false;
 const read=kind=>committed[kind]?structuredClone(committed[kind]):null;
 function save(kind,value,page){
  if(failed)return false;const snapshot=structuredClone(value);
  tail=tail.then(async()=>{if(failed)return;await repository.saveReaderRecord(book,page,kind,snapshot);committed={...committed,[kind]:snapshot};}).catch(error=>{failed=true;notify(error?.message||'No se pudo confirmar el progreso de lectura.');});
  return true;
 }
 return Object.freeze({text:()=>read('text'),graphic:()=>read('graphic'),
  saveText:(_book,value)=>save('text',value,typeof pageForText==='function'?pageForText():initial.page||0),
  saveGraphic:(_book,value)=>save('graphic',value,book.pdfKey?value.index+1:0),
  preferences:preferences.preferences,saveOptions:preferences.saveOptions,motion:preferences.motion,flush:()=>tail});
}
