// One owner for the graphic source, PDF rendering handle, preparation and
// reopening. Platform services and presentation hooks are injected.
/** @typedef {{numPages:number}} PdfDocument */
/** @typedef {{task:{promise:Promise<PdfDocument>},dispose:()=>Promise<void>}} PdfHandle */
/** @typedef {{width:number,height:number,blob:Blob,name?:string}} ComicPage */
/** @typedef {{width:number,height:number,name?:string}} ComicPageMetadata */
/** @typedef {{pages:ReadonlyArray<ComicPageMetadata>,getPage:(index:number,options?:{signal?:AbortSignal})=>Promise<ComicPage>,close:()=>void}} LazyComic */
/** @typedef {Record<string,unknown>} Preparation */
/** @typedef {{entry:string,incarnation:string,media:string,sha:string,size:number,pages:number,revision:number}} PdfRangeOwner */
/** @typedef {{owner?:PdfRangeOwner,size:number,read:(offset:number,length:number,options?:{signal?:AbortSignal})=>Promise<Uint8Array>,close:()=>Promise<void>,preparationSupported:boolean}} PdfRangeSource */
/** @typedef {Blob|PdfRangeSource} PdfSource */
/** @typedef {{job:AbortController,source:PdfSource|null,leaseFailure:boolean}} PreparationWork */
/** @typedef {{getComic:(key:string)=>Promise<ComicPage[]|LazyComic|null>,getPdf:(key:string)=>Promise<PdfSource|null>,openPdf:(file:PdfSource)=>Promise<PdfHandle>,getPreparation:(key:string)=>Promise<Preparation|null>,prepare:(key:string,file:PdfSource,options:{signal:AbortSignal,onProgress:(value:Preparation)=>void})=>Promise<Preparation>}} SourcePorts */
/** @typedef {{onState?:(meta:Preparation|null)=>void,onLock?:(locked:boolean)=>void,onResult?:(meta:Preparation)=>void,onError?:(error:unknown)=>void,onReopen?:()=>void|Promise<void>,onReopenError?:(error:unknown)=>void}} SourceHooks */
/** A range descriptor is a capability, not a Blob; each phase acquires a new lease.
 * @param {PdfSource|null} file @returns {file is PdfRangeSource} */
function isRange(file){const candidate=/** @type {Partial<PdfRangeSource>|null} */ (file);return !!candidate&&typeof candidate.read==='function'&&typeof candidate.close==='function'&&Number.isSafeInteger(candidate.size)&&typeof candidate.size==='number'&&candidate.size>0&&typeof candidate.preparationSupported==='boolean';}
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
/** @param {PdfSource|null} file @returns {PdfRangeOwner|null} */
function rangeOwner(file){
 const o=(/** @type {Partial<PdfRangeSource>|null} */ (file))?.owner;
 if(!o||!(/** @type {const} */ (['entry','incarnation','media'])).every(k=>typeof o[k]==='string'&&UUID.test(o[k]))||typeof o.sha!=='string'||!HASH.test(o.sha)||o.size!==file?.size||!Number.isSafeInteger(o.pages)||o.pages<1||o.pages>1200||o.size>64*1024*1024||!Number.isSafeInteger(o.revision)||o.revision<0)return null;
 return o;
}
/** @param {PdfSource|null} first @param {PdfSource|null} fresh */
function sameOwner(first,fresh){
 const a=rangeOwner(first),b=rangeOwner(fresh);
 return !!a&&!!b&&(/** @type {const} */ (['entry','incarnation','media','sha','size','pages'])).every(k=>a[k]===b[k])&&b.revision>=a.revision;
}
/** @param {PdfSource|null} file @returns {file is PdfSource} */
function isPreparable(file){return file instanceof Blob||(isRange(file)&&file.preparationSupported===true&&!!rangeOwner(file));}
/** @param {PdfSource|null} file */
async function closeRange(file){if(isRange(file))await file.close();}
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
  const source=file;
  let handle;try{handle=await ports.openPdf(source);}catch(error){await closeRange(source);throw error;}
  if(dead){await handle.dispose();return;}
  opened=handle;
  try{
   const value=await handle.task.promise;
   if(dead||opened!==handle)return;
   const owner=rangeOwner(source);if(owner&&value.numPages!==owner.pages)throw Error('Physical PDF page count mismatch');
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
    const result=await ports.getPdf(pdfKey);if(dead){await closeRange(result);return false;}
    if(!result)throw Error('Missing PDF');file=result;
    await openVisual();if(dead)return false;
    update(await readPreparation());
   }
   if(dead)return false;
   if(!max())throw Error('Empty graphical source');
   return true;
  }finally{opening=false;}
 }
 /** @param {string} key */
 async function reopenAfterPreparation(key){
   if(!dead){
    preparing=false;reopening=true;update(meta);
    try{
     if(isRange(file)){
      const fresh=await ports.getPdf(key);
      if(dead){await closeRange(fresh);return;}
      if(!isRange(fresh)||fresh===file||!sameOwner(file,fresh)){await closeRange(fresh);throw Error('Fresh PDF owner changed');}
      file=fresh;
     }
     await openVisual();if(!dead)await hooks.onReopen?.();
    }
    catch(error){if(!dead)hooks.onReopenError?.(error);}
    finally{reopening=false;if(!dead){update(meta);hooks.onLock?.(false);}}
   }
 }
 function canPrepare(){
  return !dead&&!opening&&!preparing&&!reopening&&isPreparable(file)&&!!pdfKey;
 }
 /** @param {PdfSource|null} source @returns {asserts source is PdfSource} */
 function assertPreparationOwner(source){
  if(!isPreparable(source)||isRange(file)!==isRange(source))throw Error('Preparation owner changed');
  if(isRange(file)&&(source===file||!sameOwner(file,source)))throw Error('Preparation owner changed');
 }
 /** @param {PdfSource} source @param {Preparation} result */
 function assertPhysicalCursor(source,result){
  if(!isRange(source))return;
  const owner=rangeOwner(source);
  if(!owner||result?.total!==owner.pages||typeof result.done!=='number'||!Number.isSafeInteger(result.done)||result.done<0||result.done>owner.pages)throw Error('Preparation physical page cursor mismatch');
 }
 /** @param {PreparationWork} work */
 async function releaseForPreparation(work){
  // Do not retain two rendering workers during transcription.
  try{await release();}catch(error){if(isRange(file))work.leaseFailure=true;throw error;}
 }
 /** @param {AbortController} job @param {Preparation} value */
 function preparationProgress(job,value){
  if(!dead&&preparing&&controller===job&&!job.signal.aborted)update(value);
 }
 /** @param {PreparationWork} work @param {string} key */
 async function runPreparation(work,key){
  await releaseForPreparation(work);if(dead)return false;
  work.source=isRange(file)?await ports.getPdf(key):file;
  if(dead||work.job.signal.aborted)return false;
  assertPreparationOwner(work.source);
  const result=await ports.prepare(key,work.source,{signal:work.job.signal,onProgress:value=>preparationProgress(work.job,value)});
  if(dead)return false;
  assertPhysicalCursor(work.source,result);
  preparing=false;update(result);hooks.onResult?.(result);
  return true;
 }
 /** @param {PreparationWork} work @param {unknown} error */
 async function reportPreparationFailure(work,error){
  if(dead)return;
  preparing=false;const saved=await readPreparation();if(dead)return;
  update(saved);hooks.onError?.(error);if(work.leaseFailure)hooks.onLock?.(false);
 }
 /** @param {PreparationWork} work @param {string} key */
 async function finishPreparation(work,key){
  controller=null;
  // Native range close must be idempotent; never reopen with a retired lease.
  try{await closeRange(work.source);}catch(error){
   work.leaseFailure=true;if(!dead)hooks.onReopenError?.(error);
   preparing=false;reopening=false;if(!dead)hooks.onLock?.(false);
  }
  if(work.leaseFailure)return;
  if(isRange(work.source)&&sameOwner(file,work.source))file=work.source;
  await reopenAfterPreparation(key);
 }
 async function prepare(){
  if(!canPrepare()||!pdfKey)return false;
  preparing=true;controller=new AbortController();hooks.onLock?.(true);update(meta);
  /** @type {PreparationWork} */
  const work={job:controller,source:null,leaseFailure:false};
  try{if(!await runPreparation(work,pdfKey))return false;}
  catch(error){await reportPreparationFailure(work,error);}
  finally{await finishPreparation(work,pdfKey);}
  return !dead&&!work.leaseFailure;
 }
 /** @param {number} index @param {{signal?:AbortSignal}} options */
 async function getPage(index,options={}){if(dead||options.signal?.aborted)throw Error("Lectura cancelada.");return lazy?lazy.getPage(index,options):legacy[index];}
 function destroy(){if(dead)return;dead=true;controller?.abort();lazy?.close();lazy=null;legacy=[];pages=[];file=null;void release().catch(()=>{});}
 return Object.freeze({view,max,open,getPage,prepare,pause:()=>controller?.abort(),destroy});
}
