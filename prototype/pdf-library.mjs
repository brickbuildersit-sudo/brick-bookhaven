import {emitSound} from './sound-mixer.mjs';
import {BOOK_IMPORT_LIMITS,openLocalPdfDocument} from './local-books.mjs';
const DB='bookhaven-library-r12', STORE='pdf-sources';
async function database(){
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open(DB,1);
    r.onupgradeneeded=()=>r.result.createObjectStore(STORE);
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(Error('No se pudo abrir el almacenamiento local de PDF.'));
    r.onblocked=()=>reject(Error('El almacenamiento de PDF está ocupado. Cierra otras pestañas de Bookhaven.'));
  });
}
async function request(mode,run){
  const db=await database();
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,mode),r=run(tx.objectStore(STORE));
      tx.oncomplete=()=>resolve(r.result);
      tx.onerror=tx.onabort=()=>reject(Error('No se pudo guardar o leer el PDF en este dispositivo.'));
    });
  } finally {db.close();}
}
export async function storePdf(file){
  if(!file.size||file.size>BOOK_IMPORT_LIMITS.pdfBytes)throw Error('Tamaño de PDF inválido.');
  const key=crypto.randomUUID();
  await request('readwrite',store=>store.add(file.slice(0,file.size,'application/pdf'),key));
  return key;
}
export async function forgetPdf(key){return request('readwrite',store=>store.delete(key));}
function element(tag,text,name){
  const e=document.createElement(tag);if(text)e.textContent=text;if(name)e.className=name;return e;
}
export function mountPdfReader(target,key,{page=1,savePage=()=>{}}={}){
  const frame=element('section',null,'pdf-viewer');frame.setAttribute('aria-label','Vista original PDF');
  const label=element('p','Abriendo PDF…','readerfoot');label.setAttribute('aria-live','polite');
  const canvas=element('canvas');canvas.setAttribute('role','img');
  const previous=element('button','‹ Página PDF','tile'),next=element('button','Página PDF ›','tile');
  previous.type=next.type='button';previous.disabled=next.disabled=true;
  const controls=element('div',null,'pagecontrols');controls.append(previous,next);
  frame.append(label,controls,canvas);target.append(frame);
  let task,documentHandle,renderHandle,active=true,deadline,painting=false;
  const cleanup=()=>{
    active=false;clearTimeout(deadline);
    try{renderHandle?.cancel();}catch{}
    task?.destroy().catch(()=>{});
  };
  async function draw(at){
    if(!active||painting||!documentHandle)return;
    painting=true;previous.disabled=next.disabled=true;
    label.textContent='Cargando página PDF '+at+'…';
    let sourcePage;
    try{
      sourcePage=await documentHandle.getPage(at);
      if(!active||!frame.isConnected)return;
      const natural=sourcePage.getViewport({scale:1});
      const available=Math.max(150,Math.min(740,(frame.clientWidth||320)-2));
      const pixelRatio=Math.min(2,window.devicePixelRatio||1);
      const scale=Math.min(available*pixelRatio/natural.width,2200/natural.width,3000/natural.height);
      if(!Number.isFinite(scale)||scale<=0)throw Error();
      const viewport=sourcePage.getViewport({scale});
      canvas.width=Math.max(1,Math.ceil(viewport.width));canvas.height=Math.max(1,Math.ceil(viewport.height));
      renderHandle=sourcePage.render({canvas,viewport});
      await renderHandle.promise;
      if(!active||!frame.isConnected)return;
      if(page!==at)emitSound('reader:page');page=at;canvas.setAttribute('aria-label','Página '+page+' del PDF');
      canvas.dataset.pdfPage=String(page);
      label.textContent='PDF · Página '+page+' de '+documentHandle.numPages;
      savePage(page);
    } catch {
      if(active)label.textContent='No se pudo mostrar esta página del PDF.';
    } finally {
      painting=false;renderHandle=null;sourcePage?.cleanup();
      if(active){previous.disabled=page<=1;next.disabled=page>=documentHandle.numPages;}
    }
  }
  previous.onclick=()=>draw(page-1);next.onclick=()=>draw(page+1);
  (async()=>{
    try{
      const file=await request('readonly',store=>store.get(key));
      if(!active)return;
      if(!(file instanceof Blob)||!file.size||file.size>BOOK_IMPORT_LIMITS.pdfBytes)throw Error();
      const raw=new Uint8Array(await file.arrayBuffer());
      if(!active)return;
      const opened=await openLocalPdfDocument(raw);task=opened.task;
      if(!active){await task.destroy();return;}
      deadline=setTimeout(()=>{if(active){label.textContent='El PDF tardó demasiado en abrir.';cleanup();}},BOOK_IMPORT_LIMITS.pdfTimeoutMs);
      documentHandle=await task.promise;clearTimeout(deadline);
      if(documentHandle.numPages<1||documentHandle.numPages>BOOK_IMPORT_LIMITS.pdfPages)throw Error();
      page=Math.max(1,Math.min(page,documentHandle.numPages));
      await draw(page);
    }catch{
      clearTimeout(deadline);
      if(active)label.textContent='No se pudo abrir el PDF original en este dispositivo.';
    }
  })();
  return cleanup;
}

/** Local PDF storage only; never resolves a URL. */
export async function getStoredPdf(key){
  if(typeof key!=='string'||!/^[a-f0-9-]{36}$/.test(key))return null;
  const value=await request('readonly',store=>store.get(key));
  return value instanceof Blob&&value.size>0&&value.size<=BOOK_IMPORT_LIMITS.pdfBytes?value:null;
}
