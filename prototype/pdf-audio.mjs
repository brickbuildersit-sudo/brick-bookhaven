// R35: request-based, resumable PDF transcription. Store each source page
// atomically with the checkpoint; keep only a five-page geometry window.
import {BOOK_IMPORT_LIMITS,openPdfBlob,checkPdfCopyPermissions,readPdfMetadata} from './local-books.mjs';
import {pdfBlocks,visibleBlocks,searchDocument} from './reader-document.mjs';
const DB='bookhaven-pdf-audio-v1',PAGES='pages',META='preparations',SCHEMA=1;
const KEY=/^[a-f0-9-]{36}$/i;
const MAX_PAGE_CHARS=100_000;
const MAX_PAGE_ITEMS=60_000;
const jobs=new Map();
const abortError=()=>Object.assign(Error('Preparación pausada. Puedes continuar desde la última página guardada.'),{code:'CANCELLED'});
const cancelled=signal=>{if(signal?.aborted)throw abortError();};
function validate(key){if(!KEY.test(key||''))throw Error('PDF local no disponible.');}
function dbOpen(){return new Promise((resolve,reject)=>{
 const request=indexedDB.open(DB,1);
 request.onupgradeneeded=()=>{const db=request.result;db.createObjectStore(PAGES);db.createObjectStore(META);};
 request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(Error('No se pudo abrir el espacio local de audiolibros.'));request.onblocked=()=>reject(Error('El espacio de audiolibros está ocupado.'));
});}
async function transaction(db,stores,mode,fn){return new Promise((resolve,reject)=>{
 const tx=db.transaction(stores,mode);let r;
 try{r=fn(tx);}catch(error){try{tx.abort()}catch{}reject(error);return;}
 tx.oncomplete=()=>resolve(r?.result);tx.onabort=tx.onerror=()=>reject(Error('No se pudo guardar el audiolibro local. Comprueba el espacio disponible.'));
});}
async function get(db,store,key){return transaction(db,[store],'readonly',tx=>tx.objectStore(store).get(key));}
function pageKey(key,page){return [key,page];}
function writeMeta(db,key,meta){return transaction(db,[META],'readwrite',tx=>tx.objectStore(META).put(meta,key));}
function commitPage(db,key,page,doc,meta){return transaction(db,[PAGES,META],'readwrite',tx=>{
 tx.objectStore(PAGES).put(doc,pageKey(key,page));tx.objectStore(META).put(meta,key);
});}
export async function getPdfPreparation(key){validate(key);const db=await dbOpen();try{return (await get(db,META,key))||null;}finally{db.close();}}
export async function getPreparedPdfPage(key,page){validate(key);if(!Number.isInteger(page)||page<1)return null;const db=await dbOpen();try{return await get(db,PAGES,pageKey(key,page))||null;}finally{db.close();}}
function readableLanguage(value){
 const tag=String(value||'').trim().replace('_','-').match(/^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}$/i)?.[0];return tag||'';
}
// A conservative, local fallback for common languages, not translation.
export function detectNarrationLanguage(sample){
 const words=(String(sample||'').toLowerCase().match(/\p{L}+/gu)||[]).slice(0,1500);
 const markers={es:new Set(['el','la','los','las','de','del','que','una','en','por','para','con','se','sus','y','pero','como']),en:new Set(['the','and','of','to','in','is','was','for','that','you','with','this','from','are','it','but']),pt:new Set(['os','as','uma','dos','das','não','com','que','para','por','isso','são','está','também']),fr:new Set(['les','des','une','dans','pour','avec','est','sont','qui','pas','sur','mais','nous','vous','était']),de:new Set(['der','die','das','und','den','dem','des','ein','eine','ist','nicht','mit','von','zu','auf'])};
 const ranked=Object.entries(markers).map(([lang,set])=>[lang,words.filter(w=>set.has(w)).length]).sort((a,b)=>b[1]-a[1]);
 return ranked[0][1]>=5&&ranked[0][1]>=ranked[1][1]*1.4?ranked[0][0]:'';
}
export function classifySourcePage(neighbors,number,language=''){
 const doc=pdfBlocks(neighbors),blocks=doc.blocks.filter(b=>b.sourcePage===number);let offset=0,chapter=null;
 const ids=new Map(blocks.map((b,i)=>[b.id,'p'+number+'-b'+i]));
 const stable=blocks.map(b=>{const id=ids.get(b.id);if(b.kind==='heading')chapter=id;const row={...b,id,chapter,offset};offset+=b.text.length+2;return row;});
 return {version:doc.version,format:'pdf',sourcePage:number,language,blocks:stable,chapters:stable.filter(b=>b.kind==='heading').map(b=>({id:b.id,title:b.text})),length:offset};
}
async function readPage(doc,number,signal){
 cancelled(signal);let page;
 try{
  page=await doc.getPage(number);cancelled(signal);
  // Stream rather than concatenating an unbounded getTextContent result.
  const reader=page.streamTextContent({disableNormalization:false}).getReader();
  let line=null,chars=0,count=0;const lines=[];
  try{while(true){cancelled(signal);const {done,value}=await reader.read();if(done)break;
    for(const word of value.items||[]){
      if(++count>MAX_PAGE_ITEMS)throw Error('La página '+number+' contiene demasiados elementos de texto. No se guardará una transcripción incompleta.');
      if(typeof word.str!=='string')continue;
      chars+=word.str.length;if(chars>MAX_PAGE_CHARS)throw Error('La página '+number+' supera el límite seguro de texto por página.');
      const y=word.transform?.[5],size=word.height||Math.abs(word.transform?.[3])||12;
      if(!word.str||!Number.isFinite(y))continue;
      if(!line||Math.abs(line.y-y)>Math.max(3,size*.55)){line={text:'',y,size};lines.push(line);}
      line.text+=(line.text&&!/\s$/.test(line.text)&&!/^\s/.test(word.str)?' ':'')+word.str;line.size=Math.max(line.size,size);
      if(word.hasEOL)line=null;
    }
   }}finally{try{await reader.cancel()}catch{}reader.releaseLock();}
  let annotations=[];try{const a=await page.getAnnotations();annotations=a.filter(x=>x.subtype!=='Popup'&&(x.contentsObj?.str||x.contents)).map(x=>({id:x.id,text:String(x.contentsObj?.str||x.contents).slice(0,4000)})).slice(0,100);}catch{}
  return {number,height:page.getViewport({scale:1}).height,lines,annotations};
 }finally{page?.cleanup();}
}
async function runPreparation(key,file,{signal,onProgress=()=>{}}){
 validate(key);const db=await dbOpen();let opened,meta=(await get(db,META,key))||null,timer;
 try{
  cancelled(signal);opened=await openPdfBlob(file,{signal});
  timer=setTimeout(()=>opened.task.destroy().catch(()=>{}),BOOK_IMPORT_LIMITS.pdfTimeoutMs);
  const doc=await opened.task.promise;clearTimeout(timer);
  cancelled(signal);await checkPdfCopyPermissions(doc,opened.pdfjs);
  if(doc.numPages<1||doc.numPages>BOOK_IMPORT_LIMITS.pdfPages)throw Error('Este PDF supera el límite de '+BOOK_IMPORT_LIMITS.pdfPages+' páginas.');
  const info=await readPdfMetadata(doc);
  if(meta?.schema!==SCHEMA||meta?.total!==doc.numPages||meta?.size!==file.size)meta={schema:SCHEMA,total:doc.numPages,size:file.size,done:0,textPages:[],emptyPages:0,charCount:0,language:readableLanguage(info.language),status:'paused'};
  if(meta.status==='ready')return meta;
  if(meta.status==='needs-ocr')return meta;
  meta={...meta,status:'preparing',error:''};await writeMeta(db,key,meta);onProgress(meta);
  const cache=new Map();
  let sample='';
  for(let i=meta.done+1;i<=meta.total;i++){
    cancelled(signal);for(let n=Math.max(1,i-2);n<=Math.min(meta.total,i+2);n++){if(!cache.has(n))cache.set(n,await readPage(doc,n,signal));}
    const neighbors=[...cache.values()].filter(x=>Math.abs(x.number-i)<=2);
    const current=cache.get(i);
    if(!meta.language&&sample.length<16000){sample+=(current.lines.map(l=>l.text).join(' ')+' ').slice(0,16000-sample.length);meta.language=detectNarrationLanguage(sample);}
    const parsed=classifySourcePage(neighbors,i,meta.language);
    const narrable=visibleBlocks(parsed).some(b=>['heading','paragraph','note'].includes(b.kind)&&b.text.trim());
    const next={...meta,done:i,textPages:narrable?[...meta.textPages,i]:meta.textPages,emptyPages:meta.emptyPages+(narrable?0:1),charCount:meta.charCount+parsed.length};
    if(i===meta.total)next.status=next.textPages.length?'ready':'needs-ocr';
    cancelled(signal);await commitPage(db,key,i,parsed,next);meta=next;
    for(const n of cache.keys())if(n<=i-2)cache.delete(n);
    onProgress(meta);if(i%4===0)await new Promise(r=>setTimeout(r,0));
  }
  return meta;
 }catch(error){
  const pause=signal?.aborted||error?.code==='CANCELLED';
  const status=pause?'paused':'error';
  if(meta){meta={...meta,status,error:pause?'':error.message};try{await writeMeta(db,key,meta);}catch{}onProgress(meta);}
  if(pause)throw abortError();throw error;
 }finally{clearTimeout(timer);await opened?.dispose();db.close();}
}
export function preparePdfAudio(key,file,options={}){
 if(jobs.has(key))return jobs.get(key);
 const job=runPreparation(key,file,options).finally(()=>jobs.delete(key));jobs.set(key,job);return job;
}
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
