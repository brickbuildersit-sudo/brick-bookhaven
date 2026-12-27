import {storageTransaction} from './storage-transaction.mjs';
import {normalizeCoverBlob} from './cover-processing.mjs';
// Locally authored cover overrides, independent of PDF and book IDB state.
// No URLs or network. Decode and bound user-selected raster images.
const DB='bookhaven-covers-r24',STORE='covers',MAX=5*1024*1024,KEY=/^[a-f0-9-]{36}$/;
async function db(){return new Promise((ok,no)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>ok(r.result);r.onerror=r.onblocked=()=>no(Error('No se pudo abrir el almacenamiento local de cubiertas.'));});}
async function tx(mode,fn){const d=await db();try{return await new Promise((ok,no)=>{const t=storageTransaction(d,STORE,mode),r=fn(t.objectStore(STORE));t.oncomplete=()=>ok(r.result);t.onerror=t.onabort=()=>no(Error('No se pudo guardar la cubierta.'));});}finally{d.close();}}
async function normalize(file){
 if(!(file instanceof Blob)||file.size===0||file.size>MAX||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Elige PNG, JPG o WebP de hasta 5 MB.');
 return normalizeCoverBlob(file).catch(()=>{throw Error('No se pudo leer o normalizar la cubierta.');});
}
export async function storeValidatedCover(blob,key=crypto.randomUUID()){
 if(!(blob instanceof Blob)||blob.type!=='image/jpeg'||blob.size<=0||blob.size>350*1024)throw Error('Cubierta normalizada inválida.');
 if(!KEY.test(key))throw Error('Identificador inválido.');await tx('readwrite',s=>s.add(blob,key));return key;
}
export async function storeCoverWithColor(file,key){const {blob,color}=await normalize(file);return {key:await storeValidatedCover(blob,key),color};}
export async function storeAssignedCover(file){return (await storeCoverWithColor(file)).key;}
export async function getAssignedCover(key){if(typeof key!=='string'||!KEY.test(key))return null;const b=await tx('readonly',s=>s.get(key));return b instanceof Blob&&b.size>0&&b.size<=350*1024&&b.type==='image/jpeg'?b:null;}
export async function hasStoredCover(key){return (await tx('readonly',s=>s.getKey(key)))!==undefined;}
export async function forgetAssignedCover(key){if(typeof key==='string'&&KEY.test(key))await tx('readwrite',s=>s.delete(key));}
