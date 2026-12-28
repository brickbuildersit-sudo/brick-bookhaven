// One owner for the graphic source, PDF rendering handle, preparation and
// reopening. Platform services and presentation hooks are injected.
/** @typedef {{numPages:number}} PdfDocument */
/** @typedef {{task:{promise:Promise<PdfDocument>},dispose:()=>Promise<void>}} PdfHandle */
/** @typedef {{width:number,height:number,blob:Blob,name?:string}} ComicPage */
/** @typedef {{width:number,height:number,name?:string}} ComicPageMetadata */
/** @typedef {{pages:ReadonlyArray<ComicPageMetadata>,getPage:(index:number,options?:{signal?:AbortSignal})=>Promise<ComicPage>,close:()=>void}} LazyComic */
/** @typedef {Record<string,unknown>} Preparation */
/** @typedef {{size:number,read:(offset:number,length:number,options?:{signal?:AbortSignal})=>Promise<Uint8Array>,close:()=>Promise<void>,preparationSupported:false}} PdfRangeSource */
/** @typedef {Blob|PdfRangeSource} PdfSource */
/** @typedef {{getComic:(key:string)=>Promise<ComicPage[]|LazyComic|null>,getPdf:(key:string)=>Promise<PdfSource|null>,openPdf:(file:PdfSource)=>Promise<PdfHandle>,getPreparation:(key:string)=>Promise<Preparation|null>,prepare:(key:string,file:PdfSource,options:{signal:AbortSignal,onProgress:(value:Preparation)=>void})=>Promise<Preparation>}} SourcePorts */
/** @typedef {{onState?:(meta:Preparation|null)=>void,onLock?:(locked:boolean)=>void,onResult?:(meta:Preparation)=>void,onError?:(error:unknown)=>void,onReopen?:()=>void|Promise<void>,onReopenError?:(error:unknown)=>void}} SourceHooks */
/** @param {PdfSource|null} file @returns {file is Blob} */
function isPreparable(file){return file!==null&&!("preparationSupported" in file);}
/** @param {{comicKey?:string,pdfKey?:string,ports:SourcePorts,hooks?:SourceHooks}} options */
export function createGraphicDocumentSession({comicKey,pdfKey,ports,hooks={}}){
 /** @type {ReadonlyArray<ComicPageMetadata>} */ let pages=[];
 /** @type {ComicPage[]} */ let legacy=[];
 /** @type {LazyComic|null} */ let lazy=null;
 /** @type {PdfDocument|null} */ let doc=null;
 /** @type {PdfSource|null} */ let file=null;
 /** @type {Preparation|null} */ let meta=null;
 /** @type {PdfHandle|null} */ let opened=null;
 /** @type {AbortController|null} */ let controller=null;
 let total=0;
 let dead=false,preparing=false,reopening=false,opening=false;
 const max=()=>doc?.numPages||total||pages.length;
 const view=Object.freeze({
  get document(){return doc;},get pages(){return pages;},get lazy(){return !!lazy;},get preparation(){return meta;},
  get preparing(){return preparing;},get reopening(){return reopening;},get available(){return isPreparable(file);}
 });
 /** @param {Preparation|null} value */
 function update(value){if(dead)return;meta=value||null;hooks.onState?.(meta);}
 async function release(){
  const handle=opened;opened=null;doc=null;
  if(handle)await handle.dispose();
 }
 async function openVisual(){
  if(dead||!file)return;
  const handle=await ports.openPdf(file);
  if(dead){await handle.dispose();return;}
  opened=handle;
  try{
   const value=await handle.task.promise;
   if(dead||opened!==handle)return;
   doc=value;total=value.numPages;
  }catch(error){if(opened===handle)await release();throw error;}
 }
 async function readPreparation(){
  try{return pdfKey?await ports.getPreparation(pdfKey):null;}catch{return null;}
 }
 /** @param {string} key */
 async function openComic(key){
  const result=await ports.getComic(key);
  if(dead){if(result&&!Array.isArray(result))result.close();return false;}
  if(Array.isArray(result)){legacy=result;pages=result;}
  else if(result){lazy=result;pages=result.pages;}
  return true;
 }
 async function open(){
  if(dead||opening||preparing||reopening||max())return false;
  opening=true;
  try{
   if(comicKey){if(!await openComic(comicKey))return false;}
   else if(pdfKey){
    const result=await ports.getPdf(pdfKey);if(dead)return false;
    if(!result)throw Error('Missing PDF');file=result;
    await openVisual();if(dead)return false;
    update(await readPreparation());
   }
   if(dead)return false;
   if(!max())throw Error('Empty graphical source');
   return true;
  }finally{opening=false;}
 }
 async function reopenAfterPreparation(){
   if(!dead){
    preparing=false;reopening=true;update(meta);
    try{await openVisual();if(!dead)await hooks.onReopen?.();}
    catch(error){if(!dead)hooks.onReopenError?.(error);}
    finally{reopening=false;if(!dead){update(meta);hooks.onLock?.(false);}}
   }
 }
 async function prepare(){
  if(dead||opening||preparing||reopening||!isPreparable(file)||!pdfKey)return false;
  preparing=true;controller=new AbortController();hooks.onLock?.(true);update(meta);
  const job=controller,signal=job.signal;
  try{
   // Do not retain two rendering workers during transcription.
   await release();if(dead)return false;
   const result=await ports.prepare(pdfKey,file,{signal,onProgress:value=>{if(!dead&&preparing&&controller===job&&!signal.aborted)update(value);}});
   if(dead)return false;
   preparing=false;update(result);hooks.onResult?.(result);
  }catch(error){
   if(!dead){preparing=false;const saved=await readPreparation();if(!dead){update(saved);hooks.onError?.(error);}}
  }finally{
   controller=null;
   await reopenAfterPreparation();
  }
  return !dead;
 }
 /** @param {number} index @param {{signal?:AbortSignal}} options */
 async function getPage(index,options={}){if(dead||options.signal?.aborted)throw Error("Lectura cancelada.");return lazy?lazy.getPage(index,options):legacy[index];}
 function destroy(){if(dead)return;dead=true;controller?.abort();lazy?.close();lazy=null;legacy=[];pages=[];file=null;void release().catch(()=>{});}
 return Object.freeze({view,max,open,getPage,prepare,pause:()=>controller?.abort(),destroy});
}
