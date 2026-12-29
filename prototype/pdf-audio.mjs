import {storageTransaction} from './storage-transaction.mjs';
import {writeReferencedMedia} from './referenced-media-writer.mjs';
import {hasStoredPdf} from './pdf-library.mjs';
import {nextPreparationPage} from './pdf-preparation-state.mjs';
// R35: request-based, resumable PDF transcription. Store each source page
// atomically with the checkpoint; keep only a five-page geometry window.
import {BOOK_IMPORT_LIMITS,openPdfBlob,checkPdfCopyPermissions,readPdfMetadata} from './local-books.mjs';
import {createPdfOcrSession} from './pdf-ocr.mjs';
import {pdfBlocks,visibleBlocks,searchDocument} from './reader-document.mjs';
import {detectNarrationLanguage,normalizeLanguageTag} from './voice-policy.mjs';
export {detectNarrationLanguage} from './voice-policy.mjs';
const DB='bookhaven-pdf-audio-v1',PAGES='pages',META='preparations',SCHEMA=2;
const KEY=/^[a-f0-9-]{36}$/i;
const MAX_PAGE_CHARS=100_000;
const MAX_PAGE_ITEMS=60_000;
const abortError=()=>Object.assign(Error('Preparación pausada. Puedes continuar desde la última página guardada.'),{code:'CANCELLED'});
const preparationCancelled=(signal,error)=>signal?.aborted||error?.code==='CANCELLED';
const cancelled=signal=>{if(signal?.aborted)throw abortError();};
function validate(key){if(!KEY.test(key||''))throw Error('PDF local no disponible.');}
function dbOpen(){return new Promise((resolve,reject)=>{
 const request=indexedDB.open(DB,1);
 request.onupgradeneeded=()=>{const db=request.result;db.createObjectStore(PAGES);db.createObjectStore(META);};
 request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(Error('No se pudo abrir el espacio local de audiolibros.'));request.onblocked=()=>reject(Error('El espacio de audiolibros está ocupado.'));
});}
async function transaction(db,stores,mode,fn){return new Promise((resolve,reject)=>{
 const tx=storageTransaction(db,stores,mode);let r;
 try{r=fn(tx);}catch(error){try{tx.abort()}catch{}reject(error);return;}
 tx.oncomplete=()=>resolve(r?.result);tx.onabort=tx.onerror=()=>reject(Error('No se pudo guardar el audiolibro local. Comprueba el espacio disponible.'));
});}
async function get(db,store,key){return transaction(db,[store],'readonly',tx=>tx.objectStore(store).get(key));}
function pageKey(key,page){return [key,page];}
function writeMeta(db,key,meta){return writeReferencedMedia('pdfKey',key,()=>hasStoredPdf(key),()=>transaction(db,[META],'readwrite',tx=>tx.objectStore(META).put(meta,key)));}
function commitPage(db,key,page,doc,meta){return writeReferencedMedia('pdfKey',key,()=>hasStoredPdf(key),()=>transaction(db,[PAGES,META],'readwrite',tx=>{
 tx.objectStore(PAGES).put(doc,pageKey(key,page));tx.objectStore(META).put(meta,key);
}));}
// A store owns the source identity and atomically commits page + cursor.
// The extractor only advances after the store acknowledges both.
async function openBrowserPreparationStore(key){
 const db=await dbOpen();
 return {getMeta:()=>get(db,META,key),writeMeta:meta=>writeMeta(db,key,meta),commitPage:(page,doc,meta)=>commitPage(db,key,page,doc,meta),close:()=>db.close()};
}
export async function getPdfPreparation(key){validate(key);const db=await dbOpen();try{return (await get(db,META,key))||null;}finally{db.close();}}
export async function getPreparedPdfPage(key,page){validate(key);if(!Number.isInteger(page)||page<1)return null;const db=await dbOpen();try{return await get(db,PAGES,pageKey(key,page))||null;}finally{db.close();}}
// Legacy R35–39 finished text-only records remain valid. Explicit preparation
// upgrades previously skipped scans/empty pages without re-importing the PDF.
export function needsLocalOcrUpgrade(meta){return Boolean(meta&&meta.schema===1&&(meta.status==='needs-ocr'||meta.status==='ready'&&meta.emptyPages>0));}
export function nativeBodyText(lines,height){return lines.some(l=>l.y<height*.92&&l.y>height*.085&&/[\p{L}\p{N}]/u.test(l.text));}
function mergeMarginText(ocr,native,height,width,regions){
 const lines=ocr.slice();const norm=v=>String(v||'').trim().replace(/\s+/g,' ').toLocaleLowerCase();
 for(const line of native){if(lines.some(l=>norm(l.text)===norm(line.text)&&Math.abs(l.y-line.y)<height*.045))continue;
  const region=regions===2&&Number(line.x)>width/2?1:0;
  const entry={...line,region};
  if(line.y>height*.5){const index=lines.findIndex(l=>(l.region||0)>=region);lines.splice(index<0?lines.length:index,0,entry);}
  else {const index=lines.findIndex(l=>(l.region||0)>region);lines.splice(index<0?lines.length:index,0,entry);}
 }
 return lines;
}
const readableLanguage=normalizeLanguageTag;
export function classifySourcePage(neighbors,number,language=''){
 const doc=pdfBlocks(neighbors),blocks=doc.blocks.filter(b=>b.sourcePage===number);let offset=0,chapter=null;
 const ids=new Map(blocks.map((b,i)=>[b.id,'p'+number+'-b'+i]));
 const stable=blocks.map(b=>{const id=ids.get(b.id);if(b.kind==='heading')chapter=id;const row={...b,id,chapter,offset};offset+=b.text.length+2;return row;});
 const current=neighbors.find(p=>p.number===number);return {version:doc.version,format:'pdf',sourcePage:number,language,extraction:current?.extraction||'native',ocrConfidence:current?.ocrConfidence??null,ocrRegions:current?.ocrRegions||0,blocks:stable,chapters:stable.filter(b=>b.kind==='heading').map(b=>({id:b.id,title:b.text})),length:offset};
}
function appendNativeWord(lines,line,word){
      const y=word.transform?.[5],size=word.height||Math.abs(word.transform?.[3])||12;
      if(!word.str||!Number.isFinite(y))return line;
      if(!line||Math.abs(line.y-y)>Math.max(3,size*.55)){line={text:'',y,size,x:word.transform?.[4]||0};lines.push(line);}
      line.text+=(line.text&&!/\s$/.test(line.text)&&!/^\s/.test(word.str)?' ':'')+word.str;line.size=Math.max(line.size,size);
      if(word.hasEOL)line=null;
 return line;
}
async function readNativeLines(page,number,signal){
  // Stream rather than concatenating an unbounded getTextContent result.
  const reader=page.streamTextContent({disableNormalization:false}).getReader();
  let line=null,chars=0,count=0;const lines=[];
  try{while(true){cancelled(signal);const {done,value}=await reader.read();if(done)break;
    for(const word of value.items||[]){
      if(++count>MAX_PAGE_ITEMS)throw Error('La página '+number+' contiene demasiados elementos de texto. No se guardará una transcripción incompleta.');
      if(typeof word.str!=='string')continue;
      chars+=word.str.length;if(chars>MAX_PAGE_CHARS)throw Error('La página '+number+' supera el límite seguro de texto por página.');
      line=appendNativeWord(lines,line,word);
    }
   }}finally{try{await reader.cancel()}catch{}reader.releaseLock();}
 return lines;
}
async function readPage(doc,number,signal,ocrSession){
 cancelled(signal);let page;
 try{
  page=await doc.getPage(number);cancelled(signal);
  const lines=await readNativeLines(page,number,signal);
  let annotations=[];try{const a=await page.getAnnotations();annotations=a.filter(x=>x.subtype!=='Popup'&&(x.contentsObj?.str||x.contents)).map(x=>({id:x.id,text:String(x.contentsObj?.str||x.contents).slice(0,4000)})).slice(0,100);}catch{}
  const viewport=page.getViewport({scale:1});
  if(nativeBodyText(lines,viewport.height))return {number,height:viewport.height,lines,annotations,extraction:'native'};
  // A digital folio alone is not proof of a native body. OCR only when no
  // meaningful native body exists; preserve any unmatched native margins.
  const recognized=await ocrSession.recognize(page,number);cancelled(signal);
  const merged=mergeMarginText(recognized.lines,lines,viewport.height,viewport.width,recognized.regions);
  return {number,height:viewport.height,lines:merged,annotations,extraction:recognized.lines.length?'ocr':'empty',ocrAttempted:true,ocrConfidence:recognized.confidence,ocrRegions:recognized.regions||0};
 }finally{page?.cleanup();}
}
function requiresNewPreparation(meta,same,legacy){
 return !same||(!legacy&&meta?.schema!==SCHEMA)||legacy&&(meta.emptyPages>0||meta.status==='needs-ocr');
}
function initialPreparation(meta,doc,file,info){
  const same=meta?.total===doc.numPages&&meta?.size===file.size,legacy=meta?.schema===1;
  if(same&&legacy&&meta.status==='ready'&&!needsLocalOcrUpgrade(meta))return meta;
  if(requiresNewPreparation(meta,same,legacy))meta={schema:SCHEMA,total:doc.numPages,size:file.size,done:0,textPages:[],emptyPages:0,charCount:0,language:readableLanguage(info.language),status:'paused',ocrPages:[],ocrAttemptedPages:0,ocrLowConfidencePages:0};
  else if(legacy)meta={...meta,schema:SCHEMA,ocrPages:[],ocrAttemptedPages:0,ocrLowConfidencePages:0};
 return meta;
}
function detectPageLanguage(meta,current,sample,i){
    if(!meta.detectedLanguage&&sample.length<16000){
     sample+=(current.lines.filter(l=>l.y<current.height*.92&&l.y>current.height*.085).map(l=>l.text).join(' ')+' ').slice(0,16000-sample.length);
     const detected=detectNarrationLanguage(sample),words=(sample.match(/\p{L}+/gu)||[]).length;
     if(detected&&(!meta.language||words>=80||i===meta.total)){meta.language=detected;if(words>=80||i===meta.total)meta.detectedLanguage=detected;}
    }
 return sample;
}
async function readPreparationMetadata(doc,opened,signal){
  cancelled(signal);await checkPdfCopyPermissions(doc,opened.pdfjs);
  if(doc.numPages<1||doc.numPages>BOOK_IMPORT_LIMITS.pdfPages)throw Error('Este PDF supera el límite de '+BOOK_IMPORT_LIMITS.pdfPages+' páginas.');
  const info=await readPdfMetadata(doc);
 return info;
}
async function runPreparation(openStore,openSource,key,file,{signal,onProgress=()=>{}}){
 validate(key);const store=await openStore(key,file,{signal});let opened,ocrSession,meta=null,timer;
 async function preparePages(doc){
  const cache=new Map();let lastStage='',lastPercent=-1;
  ocrSession=createPdfOcrSession({signal,onStage:s=>{const name=s.page+':'+s.stage,percent=Math.floor((s.progress||0)*10);if(name===lastStage&&percent===lastPercent)return;lastStage=name;lastPercent=percent;onProgress({...meta,processingPage:s.page,processingStage:s.stage,ocrProgress:s.progress||0});}});
  let sample='';
  for(let i=meta.done+1;i<=meta.total;i++){
    cancelled(signal);for(let n=Math.max(1,i-2);n<=Math.min(meta.total,i+2);n++){if(!cache.has(n))cache.set(n,await readPage(doc,n,signal,ocrSession));}
    const neighbors=[...cache.values()].filter(x=>Math.abs(x.number-i)<=2);
    const current=cache.get(i);
    sample=detectPageLanguage(meta,current,sample,i);
    const parsed=classifySourcePage(neighbors,i,meta.language);
    const narrable=visibleBlocks(parsed).some(b=>['heading','paragraph','note'].includes(b.kind)&&b.text.trim());
    const next=nextPreparationPage(meta,i,parsed,current,narrable);
    cancelled(signal);await store.commitPage(i,parsed,next);meta=next;
    for(const n of cache.keys())if(n<=i-2)cache.delete(n);
    onProgress(meta);if(i%4===0)await new Promise(r=>setTimeout(r,0));
  }
 }
 try{
  meta=(await store.getMeta())||null;cancelled(signal);opened=await openSource(file,{signal});
  timer=setTimeout(()=>opened.task.destroy().catch(()=>{}),BOOK_IMPORT_LIMITS.pdfTimeoutMs);
  const doc=await opened.task.promise;clearTimeout(timer);
  const info=await readPreparationMetadata(doc,opened,signal);
  meta=initialPreparation(meta,doc,file,info);
  if(meta.status==='ready'||meta.status==='no-text')return meta;
  meta={...meta,status:'preparing',error:''};await store.writeMeta(meta);onProgress(meta);
  await preparePages(doc);
  return meta;
 }catch(error){
  const pause=preparationCancelled(signal,error);
  const status=pause?'paused':'error';
  if(meta){meta={...meta,status,error:pause?'':error.message};try{await store.writeMeta(meta);}catch{}onProgress(meta);}
  if(pause)throw abortError();throw error;
 }finally{clearTimeout(timer);ocrSession?.close();try{await opened?.dispose();}finally{await store.close();}}
}
/** Each authority gets its own job registry; no cross-store job reuse. */
export function createPdfPreparationRunner(openStore,openSource=openPdfBlob){
 const jobs=new Map();
 return (key,file,options={})=>{
  if(jobs.has(key))return jobs.get(key);
  const job=runPreparation(openStore,openSource,key,file,options).finally(()=>jobs.delete(key));jobs.set(key,job);return job;
 };
}
export const preparePdfAudio=createPdfPreparationRunner(openBrowserPreparationStore);
export function nearestNarrablePage(meta,page,direction=0){
 const pages=meta?.textPages||[];if(!pages.length)return null;
 if(direction>0)return pages.find(p=>p>page)||null;
 if(direction<0)return [...pages].reverse().find(p=>p<page)||null;
 return pages.find(p=>p>=page)||pages.at(-1);
}
export async function searchPreparedPdf(key,meta,query,{signal}={}){
 if(!String(query||'').trim())return [];
 const db=await dbOpen(),result=[];
 try{for(const page of meta.textPages){cancelled(signal);const doc=await get(db,PAGES,pageKey(key,page));if(!doc)continue;for(const x of searchDocument(doc,query)){result.push(x);if(result.length>=100)return result;}if(page%8===0)await new Promise(r=>setTimeout(r,0));}return result;}finally{db.close();}
}

export async function forgetPdfPreparation(key){validate(key);/* Never await a producer while the GC lock is held. Every producer commit rechecks its source. */const db=await dbOpen();try{await transaction(db,[PAGES,META],'readwrite',tx=>{tx.objectStore(META).delete(key);tx.objectStore(PAGES).delete(IDBKeyRange.bound([key,0],[key,Number.MAX_SAFE_INTEGER]));});}finally{db.close();}}
