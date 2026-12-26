import {readReaderRecord,storeReaderRecord,TEXT_READER_KEY,GRAPHIC_READER_KEY} from './reader-records.mjs';
const OPTIONS='bookhaven.reader.options.v2';
const defaults=Object.freeze({theme:'sepia',size:19,spacing:1.56,margin:20,brightness:1,motion:true,rate:1,notes:false,follow:true,enchanted:false,audioEnchanted:true});
// Preserve the existing storage keys and corruption/quota behavior.
export function createReaderStorage(storage){
 function options(){try{return JSON.parse(storage.getItem(OPTIONS)||'null')??{};}catch{return {};}}
 function saveOptions(value){try{storage.setItem(OPTIONS,JSON.stringify(value));return true;}catch{return false;}}
 return Object.freeze({
  text:book=>readReaderRecord(storage,TEXT_READER_KEY,book),
  saveText:(book,value)=>storeReaderRecord(storage,TEXT_READER_KEY,book,value),
  graphic:book=>readReaderRecord(storage,GRAPHIC_READER_KEY,book),
  saveGraphic:(book,value)=>storeReaderRecord(storage,GRAPHIC_READER_KEY,book,value),
  preferences:()=>({...defaults,...options()}),saveOptions,
  motion:()=>options().motion!==false
 });
}
export function browserReaderStorage(){return createReaderStorage(globalThis.localStorage);}