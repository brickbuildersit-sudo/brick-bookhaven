import {storageTransaction} from './storage-transaction.mjs';
// Strict durability is requested and verified; it is not a hardware fsync guarantee.
export const LEDGER_DB='bookhaven-mutations-v3';
const STORES=['operations','legacy','authority','tombstones'];
function open(factory){
 return new Promise((resolve,reject)=>{
  if(!factory){reject(Error('No hay almacenamiento durable de mutaciones.'));return;}
  const request=factory.open(LEDGER_DB,2);
  request.onupgradeneeded=()=>{for(const name of STORES)if(!request.result.objectStoreNames.contains(name))request.result.createObjectStore(name);};
  request.onsuccess=()=>resolve(request.result);
  request.onerror=request.onblocked=()=>reject(Error('No se pudo abrir el registro de mutaciones.'));
 });
}
async function transact(factory,name,mode,action){
 const db=await open(factory);
 try{return await new Promise((resolve,reject)=>{
  let tx,request;
  try{
   tx=storageTransaction(db,name,mode);
   request=action(tx.objectStore(name));
  }catch(error){try{tx?.abort();}catch{}reject(error);return;}
  tx.oncomplete=()=>resolve(request?.result);
  tx.onerror=tx.onabort=()=>reject(Error('No se pudo confirmar el registro durable de mutaciones.'));
 });}finally{db.close();}
}
async function finalizeOperation(factory,key,authority,operation){
 const db=await open(factory);
 try{return await new Promise((resolve,reject)=>{
  let tx;
  try{
   tx=storageTransaction(db,['authority','operations'],'readwrite');
   const ops=tx.objectStore('operations'),request=ops.get(operation.expected.id);
   request.onsuccess=()=>{
    try{
     if(JSON.stringify(request.result)!==JSON.stringify(operation.expected))throw Error('Operación cambió antes de confirmar.');
     ops.put(operation.next,operation.expected.id);
     tx.objectStore('authority').put(authority,key);
    }catch{tx.abort();}
   };
   tx.oncomplete=()=>resolve();
   tx.onerror=tx.onabort=()=>reject(Error('No se pudo confirmar autoridad y mutación.'));
  }catch(error){try{tx?.abort();}catch{}reject(error);}
 });}finally{db.close();}
}
export function createStrictLedgerStore(factory=globalThis.indexedDB){
 const read=(name,action)=>transact(factory,name,'readonly',action);
 const write=(name,action)=>transact(factory,name,'readwrite',action);
 return Object.freeze({
  get:(name,key)=>read(name,store=>store.get(key)),
  all:name=>read(name,store=>store.getAll()),
  add:(name,key,value)=>write(name,store=>store.add(value,key)),
  put:(name,key,value)=>write(name,store=>store.put(value,key)),
  finalizeOperation:(key,authority,operation)=>finalizeOperation(factory,key,authority,operation),
  delete:(name,key)=>write(name,store=>store.delete(key)),
  // A no-op strict transaction tests capability before any user media staging.
  verify:()=>write('authority',store=>store.get('shelf'))
 });
}
