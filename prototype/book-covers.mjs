import {getAssignedCover,storeValidatedCover,forgetAssignedCover} from './assigned-covers.mjs';
import { getStoredPdf } from './pdf-library.mjs';
import { BOOK_IMPORT_LIMITS, openLocalPdfDocument, openPdfBlob, pdfModule } from './local-books.mjs';
export {readEpubEmbeddedCover} from './local-books.mjs';
import {normalizeCoverCanvas,normalizeCoverBlob,inspectCoverBlob,qualifiesAsBack,qualifiesAsFront} from './cover-processing.mjs';

export const COVER_LIMITS=Object.freeze({width:264,height:360,entryBytes:140*1024,bytes:3*1024*1024,entries:32,concurrency:1,queued:32,timeoutMs:10000});
export function coverPage(count,rear=false){
  if(!Number.isInteger(count)||count<1||count>BOOK_IMPORT_LIMITS.pdfPages)return null;
  return rear?count:1;
}
export function createCoverQueue(render,{limits=COVER_LIMITS}={}){
  const cached=new Map(),waiting=new Map();let active=0,size=0;
  function pump(){
    while(active<limits.concurrency&&waiting.size){
      const job=[...waiting.values()].find(j=>!j.active);if(!job)break;
      job.active=true;active++;
      Promise.resolve().then(()=>render(job.key,job.rear)).catch(()=>null).then(blob=>{
        if(blob instanceof Blob&&blob.size>0&&blob.size<=limits.entryBytes&&blob.size<=limits.bytes){
          cached.set(job.id,blob);size+=blob.size;
          while(cached.size>limits.entries||size>limits.bytes){
            const [id,old]=cached.entries().next().value;cached.delete(id);size-=old.size;
          }
        }
        waiting.delete(job.id);active--;job.resolve(cached.get(job.id)||null);pump();
      });
    }
  }
  return (key,rear=false)=>{
    const id=(rear?'rear:':'front:')+key;
    if(cached.has(id)){const blob=cached.get(id);cached.delete(id);cached.set(id,blob);return Promise.resolve(blob);}
    if(waiting.has(id))return waiting.get(id).promise;
    if(waiting.size>=limits.queued)return Promise.resolve(null);
    const job={id,key,rear};job.promise=new Promise(resolve=>{job.resolve=resolve;});waiting.set(id,job);pump();return job.promise;
  };
}
async function renderPdf(key,rear){
  const file=await getStoredPdf(key);if(!file)return null;
  return renderPdfCovers(file,[rear]).then(images=>images[0]);
}
async function preparePdfCoverRange(rangeSource,signal){
  let range=null,length=null,rangeAbort=null,rangeFailure=null;
  if(rangeSource){
    const pdfjs=await pdfModule();
    length=rangeSource.length;
    if(!Number.isSafeInteger(length)||length<=0||length>2147483647)throw Error('Invalid PDF length');
    const aborter=new AbortController();
    rangeAbort=()=>aborter.abort();
    signal?.addEventListener('abort',rangeAbort,{once:true});
    if(signal?.aborted)rangeAbort();
    let failRange;
    rangeFailure=new Promise((_,reject)=>{failRange=reject;});
    // Avoid an unhandled rejection before the load task is established.
    rangeFailure.catch(()=>{});
    class NativeRange extends pdfjs.PDFDataRangeTransport{
      requestDataRange(begin,end){
        void (async()=>{
          try{
            if(!Number.isSafeInteger(begin)||!Number.isSafeInteger(end)||begin<0||end>length||end<=begin||end-begin>64*1024*1024)throw Error('Invalid PDF range');
            // PDF.js may coalesce chunks. Bound each native transfer separately.
            const data=new Uint8Array(end-begin);
            for(let at=begin;at<end;at+=1024*1024){
              const stop=Math.min(end,at+1024*1024);
              const part=await rangeSource.fetch(at,stop,aborter.signal);
              if(part.byteLength!==stop-at)throw Error('Truncated PDF range');
              data.set(part,at-begin);
            }
            if(!aborter.signal.aborted)this.onDataRange(begin,data);
          }catch(error){if(!aborter.signal.aborted){rangeAbort();failRange(error);}}
        })();
      }
      abort(){rangeAbort();}
    }
    range=new NativeRange(length,new Uint8Array(0),true);
  }
  return {range,length,rangeAbort,rangeFailure};
}
async function coverPageQualifies(page,doc,n,rear,normalized){
        let content='',label='';
        try{
          const t=await page.getTextContent();content=t.items.map(i=>String(i.str||'')+(i.hasEOL?'\n':' ')).join('').slice(0,16000);
          const labels=await doc.getPageLabels?.();label=labels?.[n-1]||'';
        }catch{}
        const qualifies=rear?qualifiesAsBack:qualifiesAsFront;
        return qualifies({pageCount:doc.numPages,text:content,label,artRatio:normalized.artRatio,chromaRatio:normalized.chromaRatio});
}
export async function renderPdfCovers(file,sides=[false,true],{signal,rangeSource=null,timeoutMs=COVER_LIMITS.timeoutMs,withMetadata=false}={}){
  const {range,length,rangeAbort,rangeFailure}=rangeSource?await preparePdfCoverRange(rangeSource,signal):{range:null,length:null,rangeAbort:null,rangeFailure:null};
  if(signal?.aborted)return [];
  const opened=range?await openLocalPdfDocument(undefined,{forCover:true,range,length}):await openPdfBlob(file,{signal});
  const {task}=opened;
  let deadline,page,job,canvas,abort;
  const images=[];
  async function renderSide(doc,n,rear){
      try{
      page=await doc.getPage(n);
      const base=page.getViewport({scale:1});
      const scale=Math.min(COVER_LIMITS.width/base.width,COVER_LIMITS.height/base.height);
      if(!Number.isFinite(scale)||scale<=0)throw Error('Invalid PDF page dimensions');
      const viewport=page.getViewport({scale});
      canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.ceil(viewport.width));canvas.height=Math.max(1,Math.ceil(viewport.height));
      job=page.render({canvas,viewport,background:'#ffffff'});await job.promise;
      const normalized=normalizeCoverCanvas(canvas,{maxWidth:COVER_LIMITS.width,maxHeight:COVER_LIMITS.height});
      if(!await coverPageQualifies(page,doc,n,rear,normalized)){images.push(null);return;}
      const blob=await new Promise(resolve=>normalized.canvas.toBlob(resolve,'image/jpeg',.72));
      images.push(blob?.size<=COVER_LIMITS.entryBytes?(withMetadata?{blob,color:normalized.color}:blob):null);
      }catch{images.push(null);}
      finally{try{page?.cleanup();}catch{}if(canvas)canvas.width=canvas.height=0;page=job=canvas=null;}
  }
  async function disposeRender(){
    clearTimeout(deadline);signal?.removeEventListener('abort',abort);if(rangeAbort){signal?.removeEventListener('abort',rangeAbort);rangeAbort();}try{job?.cancel();}catch{}try{page?.cleanup();}catch{}
    if(opened.dispose)await opened.dispose();else await task.destroy().catch(()=>{});if(canvas)canvas.width=canvas.height=0;
  }
  try{
    const work=(async()=>{
      const doc=await task.promise;
      for(const rear of sides){
      const n=coverPage(doc.numPages,rear);if(!n||signal?.aborted)return images.slice();
      if(rear&&doc.numPages<=1){images.push(null);continue;}
      await renderSide(doc,n,rear);
      }
      return images;
    })();
    return await Promise.race([work,...(rangeFailure?[rangeFailure]:[]),new Promise(resolve=>{
      abort=()=>resolve(images.slice());
      deadline=setTimeout(abort,range?90000:Math.max(COVER_LIMITS.timeoutMs,Math.min(45000,Number(timeoutMs)||COVER_LIMITS.timeoutMs)));
      if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
    })]);
  }finally{
    await disposeRender();
  }
}
/** Save PDF first/last images from the actual imported file, independent of the
 * transient native preview. Do not fabricate missing cover art. */
export async function persistPdfCoverPair(file,keys={}){
  const result={warnings:[]};
  let images=[];
  try {images=await renderPdfCovers(file,[false,true],{timeoutMs:45000,withMetadata:true});}catch{}
  for (const [index,field] of ['coverFront','coverBack'].entries()){
    try{
      if(!images?.[index])continue;
      const {blob,color}=images[index];
      result[field]=await storeValidatedCover(blob,keys[field]);
      result[field+'Kind']=index?'pdf-back-cover':'pdf-page';
      result[field+'Color']=color;
    }catch{result.warnings.push(index?'No se pudo guardar la contraportada identificada.':'No se pudo guardar la primera página del PDF como portada.');}
  }
  return result;
}
export async function forgetPdfCoverPair(record){
  await Promise.all(['coverFront','coverBack'].map(key=>record?.[key]?forgetAssignedCover(record[key]).catch(()=>{}):null));
}
const cover=createCoverQueue(renderPdf);
function assignedCoverFor(book,rear){
  const legacyRear=rear&&(book?.coverBackKind==='pdf-last-page'||(!!book?.pdfKey&&!['assigned','pdf-back-cover'].includes(book.coverBackKind)));
  const legacyFront=!rear&&book?.coverFrontKind==='pdf-page'&&!book.coverFrontColor&&!!book.pdfKey;
  const assigned=rear?(legacyRear?null:book?.coverBack):(legacyFront?null:book?.coverFront);
  return assigned;
}
function nativeCoverAltText(loaded,book,rear){
 if(loaded.provenance==='native-derived-epub-first-page')return 'Primera página del EPUB gráfico';
 if(['native-derived-cbr-first-page','native-cbr-embedded'].includes(loaded.provenance))return 'Primera página del CBR';
 if(loaded.provenance==='native-epub-embedded')return 'Portada integrada del EPUB';
 return coverAltText(book,rear,loaded.manual);
}
function coverAltText(book,rear,manual){
  return manual?(rear?(book.coverBackKind==='pdf-back-cover'?'Contraportada del PDF':'Contraportada asignada'):(book.coverFrontKind==='embedded'?'Portada integrada del EPUB':book.coverFrontKind==='pdf-page'?'Primera página del PDF':'Portada asignada')):(rear?'Contraportada del PDF':'Primera página del PDF');
}
async function resolvedCoverArtwork(answer,book,rear,manual,providedColor){
    let art=answer,color=providedColor??(rear?book.coverBackColor:book.coverFrontColor);
    try{
      if(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color)){
        if(manual){const processed=await normalizeCoverBlob(answer);art=processed.blob;color=processed.color;}
        else color=await inspectCoverBlob(answer);
      }
    }catch{}
  return {art,color};
}
async function loadCoverArtwork(loader,assigned,book,rear,signal){
  if(loader){
    const native=await loader(book,{rear,signal}).catch(()=>null);
    return native?{answer:native.blob,manual:native.manual,color:native.color,provenance:native.provenance}:null;
  }
  const manual=assigned?await getAssignedCover(assigned).catch(()=>null):null;
  const answer=manual||(book.pdfKey?await cover(book.pdfKey,rear):null);
  return answer?{answer,manual}:null;
}
export function mountBookCovers(parent,book,{rear=false,loader}={}){
  const assigned=loader?null:assignedCoverFor(book,rear);
  // A rear can be generated only from verified evidence in the original PDF.
  // Legacy last-page blobs are ignored; no source means no fallback image.
  if(!loader&&!assigned&&typeof book?.pdfKey!=='string')return ()=>{};
  const wrapper=document.createElement('span');wrapper.className='book-covers';wrapper.hidden=true;parent.append(wrapper);
  let active=true,watch=null,url=null;const aborter=loader?new AbortController():null;
  const cleanup=()=>{active=false;aborter?.abort();watch?.disconnect();if(url)URL.revokeObjectURL(url);url=null;wrapper.remove();};
  async function show(){
    watch?.disconnect();
    if(!active||!wrapper.isConnected)return;
    // Native authority never calls the legacy assigned-cover/PDF stores.
    const loaded=await loadCoverArtwork(loader,assigned,book,rear,aborter?.signal);
    if(!active||!wrapper.isConnected||!loaded)return;
    if(loader)wrapper.dataset.coverProvenance=loaded.provenance;
    const {art,color}=await resolvedCoverArtwork(loaded.answer,book,rear,loaded.manual,loaded.color);
    if(!active||!wrapper.isConnected)return;
    if(typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color)){wrapper.style.backgroundColor=color;wrapper.style.setProperty('--cover-matte',color);}
    const picture=document.createElement('img');picture.className=rear?'book-cover-rear':'book-cover-front';
    picture.alt=nativeCoverAltText(loaded,book,rear);picture.decoding='async';
    url=URL.createObjectURL(art);
    const revoke=()=>{if(url)URL.revokeObjectURL(url);url=null;};
    picture.onload=()=>{revoke();if(active&&wrapper.isConnected)wrapper.hidden=false;};
    picture.onerror=revoke;picture.src=url;wrapper.append(picture);
  }
  // Observe the parent; the preview itself starts hidden to avoid blank frames.
  if(typeof IntersectionObserver==='function'&&!rear&&!assigned){
    watch=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))void show();},{rootMargin:'120px'});
    watch.observe(parent);
  }else queueMicrotask(()=>void show());
  return cleanup;
}
