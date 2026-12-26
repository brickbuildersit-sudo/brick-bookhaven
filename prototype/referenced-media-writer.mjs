import {createMutationCoordinator} from './library-mutation.mjs';
import {createShelfAuthority} from './shelf-authority.mjs';
import {readDurableShelf,mutationUuid} from './library-mutation-ledger.mjs';
// Media writers acquire the same authority as shelf mutations. Source keys are
// immutable per import; a shared live source may be updated, a removed one may not.
export function createReferencedMediaWriter(storage,locks,{authorityFactory=createShelfAuthority}={}){
 const coordinator=createMutationCoordinator(locks),authority=authorityFactory?.(storage,coordinator);
 return async function write(field,key,exists,operation){
  if(!['pdfKey','textKey'].includes(field)||!mutationUuid(key))throw Error('Referencia de documento inválida.');
  return coordinator.run(async token=>{
   const {books}=authority?(await authority.confirmed(token)).state:readDurableShelf(storage);
   if(!books.some(book=>book[field]===key))throw Error('El documento ya no está en la biblioteca.');
   if(!await exists())throw Error('La copia local del documento no existe.');
   return operation();
  });
 };
}
export function writeReferencedMedia(field,key,exists,operation){
 return createReferencedMediaWriter(globalThis.localStorage,globalThis.navigator?.locks)(field,key,exists,operation);
}
