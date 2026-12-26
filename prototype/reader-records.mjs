import {bookIdentity,readerRecord} from './book-identity.mjs';
export const TEXT_READER_KEY='bookhaven.reader.v2';
export const GRAPHIC_READER_KEY='bookhaven.comic.reader.v1';
function dictionary(value) {
  if(!value || typeof value!=='object' || Array.isArray(value))throw Error('Registro de lectura dañado.');
  return value;
}
export function readReaderRecord(storage,key,book){
  try{return readerRecord(dictionary(JSON.parse(storage.getItem(key)||'{}')),book);}
  catch{return null;}
}
export function storeReaderRecord(storage,key,book,record){
  try{
    // Refresh at write time so sequential actions in independent readers do not
    // overwrite other entries. This is not a multi-WebView transactional lock.
    const latest=dictionary(JSON.parse(storage.getItem(key)||'{}'));
    Object.defineProperty(latest,bookIdentity(book),{value:record,enumerable:true,writable:true,configurable:true});
    storage.setItem(key,JSON.stringify(latest));return true;
  }catch{return false;} // Preserve original bytes on corrupt/quota failure.
}
