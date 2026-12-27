import {writeReferencedMedia} from './referenced-media-writer.mjs';
import {storageTransaction} from './storage-transaction.mjs';
// Full text lives in IndexedDB, not the 5 MB JSON settings store.
// Book metadata/progress and immutable references remain in the settings record.
const DB='bookhaven-library-text-v1',STORE='book-text';
const KEY=/^[a-f0-9-]{36}$/i;
function dbOpen(){return new Promise((ok,fail)=>{
 const r=indexedDB.open(DB,1);
 r.onupgradeneeded=()=>r.result.createObjectStore(STORE);
 r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(Error('No se pudo abrir el almacenamiento de texto.'));
 r.onblocked=()=>fail(Error('El almacenamiento de textos está ocupado.'));
});}
async function run(mode,fn){
 const db=await dbOpen();
 try{return await new Promise((ok,fail)=>{
  const tx=storageTransaction(db,STORE,mode);const result=fn(tx.objectStore(STORE));
  tx.oncomplete=()=>ok(result);tx.onerror=tx.onabort=()=>fail(Error('No se pudo guardar o leer el texto del libro.'));
 });}finally{db.close();}
}
export async function storeBookText(content,structure=null,key=crypto.randomUUID()){
 if(typeof content!=='string'||content.length>900000)throw Error('Texto demasiado grande.');
 if(!KEY.test(key))throw Error('Identificador inválido.');await run('readwrite',s=>s.add(structure?{content,structure}:content,key));return key;
}
export async function hasStoredBookText(key){return (await run('readonly',s=>s.getKey(key))).result!==undefined;}
export async function forgetBookText(key){if(KEY.test(key||''))await run('readwrite',s=>s.delete(key));}
export function metadataOnly(books){return books.map(book=>{
 if(!book.textKey)return book;
 const {content,structure,...record}=book;return record;
});}
export async function hydrateBookContents(books){
 const records=books.filter(b=>!b.pdfKey&&KEY.test(b.textKey||''));
 if(!records.length){for(const b of books)if(typeof b.content!=='string')b.content='';return books;}
 try{
  const requests=await run('readonly',store=>records.map(b=>store.get(b.textKey)));
  records.forEach((b,i)=>{const result=requests[i]?.result;if(typeof result==='string'){b.content=result;delete b.textUnavailable;}else if(result&&typeof result.content==='string'){b.content=result.content;b.hasStructure=!!result.structure;delete b.textUnavailable;}else{b.content=typeof b.content==='string'?b.content:'';b.textUnavailable=true;}});
 }catch{for(const b of records){b.content=typeof b.content==='string'?b.content:'';b.textUnavailable=true;}}
 for(const b of books)if(typeof b.content!=='string')b.content='';
 return books;
}

export async function updateBookStructure(key,content,structure){
 if(!KEY.test(key||''))return;
 return writeReferencedMedia('textKey',key,async()=>((await run('readonly',s=>s.getKey(key))).result!==undefined),
  ()=>run('readwrite',store=>{
   const existing=store.getKey(key);
   existing.onsuccess=()=>{if(existing.result===undefined)store.transaction.abort();else store.put({content,structure},key);};
   return existing;
  }));
}

export async function loadBookStructure(key){if(!KEY.test(key||''))return null;const r=await run('readonly',s=>s.get(key));return r?.result?.structure||null;}
