// Synthetic standalone OCR benchmark. Exact production OCR/reader preparation modules,
// separate private test store and UI; no native authority or real-library access.
import {createPdfOcrSession} from './pdf-ocr.mjs';
import {openPdfBlob} from './local-books.mjs';
import {createPdfPreparationRunner} from './pdf-audio.mjs';
const SHA='fd6be46baa4fb552d27f1578aaaae5cffb571496a4da73c97b6e031a1a188296', REF_SHA='1c49e4c0604986ed2b58119c4991bbaf5b97d9d64496b4a4bbce492dd17085cd';
const KEY='a0000000-0000-4000-8000-000000000061';
const byId=id=>document.getElementById(id),state=byId('state'),result=byId('result');
const insist=(ok,code)=>{if(!ok)throw Error(code);};
const digest=async data=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(v=>v.toString(16).padStart(2,'0')).join('');
const stringDigest=x=>digest(new TextEncoder().encode(JSON.stringify(x)));
const normalize=x=>String(x).normalize('NFC').replace(/\s+/gu,' ').trim();
function ed(a,b){
 let previous=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=0;i<a.length;i++){const row=[i+1];for(let j=0;j<b.length;j++)row[j+1]=Math.min(row[j]+1,previous[j+1]+1,previous[j]+(a[i]===b[j]?0:1));previous=row;}
 return previous[b.length];
}
function metrics(expected,actual){
 const a=normalize(expected),b=normalize(actual),ac=[...a],bc=[...b],aw=a?a.split(' '):[],bw=b?b.split(' '):[];
 return {chars:ac.length,charErrors:ed(ac,bc),words:aw.length,wordErrors:ed(aw,bw)};
}
function percentile(xs,p){const a=[...xs].sort((x,y)=>x-y);return a[Math.max(0,Math.ceil(a.length*p)-1)]??null;}
function emit(kind,payload){
 const out=JSON.stringify(payload);console.info('BH_OCR_SYNTH '+kind+' '+out);
 result.textContent=kind+' '+out.slice(0,2400);
}
let corpus,reference,active=null;
async function fetchExact(url,sha){
 const r=await fetch(url,{cache:'no-store'});insist(r.ok,'FIXTURE_FETCH');const b=await r.arrayBuffer();
 insist(await digest(b)===sha,'FIXTURE_HASH');return b;
}
// Exact synthetic fixture owner only. No IndexedDB authority or legacy JS fallback.
const nav=new URL(location.href).searchParams.get('nav');
let requestId=0,pending=null;
async function readyPort(){
 if(!window.__bhNativeReady)await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('NATIVE_READY_TIMEOUT')),15000);window.addEventListener('bh-native-ready',()=>{clearTimeout(timer);resolve();},{once:true});});
 insist(window.BookhavenOcrFixture?.postMessage,'NATIVE_PORT');
 window.BookhavenOcrFixture.onmessage=event=>{
  try{const reply=JSON.parse(event.data);if(!pending||reply.nav!==nav||reply.id!==pending.id)return;const p=pending;pending=null;clearTimeout(p.timer);if(reply.ok)p.resolve(reply.value);else p.reject(Error(reply.error||'NATIVE_DENIED'));}
  catch(e){if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(e);}}
 };
}
function rpc(op,args=[]){
 insist(!pending&&typeof nav==='string','NATIVE_ONE_REQUEST');
 const id=++requestId,raw=JSON.stringify({nav,id,op,args});
 insist(new TextEncoder().encode(raw).length<=16384,'NATIVE_ENVELOPE');
 return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending=null;reject(Error('NATIVE_TIMEOUT '+op));},30000);pending={id,resolve,reject,timer};window.BookhavenOcrFixture.postMessage(raw);});
}
async function readMeta(){return await rpc('meta');}
async function readPage(page){const r=await rpc('read',[page]);if(!r)return null;const d=JSON.parse(r.document);insist(d.sourcePage===page&&/^[a-f0-9]{64}$/.test(r.receipt),'NATIVE_PAGE');return d;}
function exactMeta(actual,expected){
 for(const k of ['done','total','size','language','emptyPages','charCount','ocrAttemptedPages','ocrLowConfidencePages'])insist(actual[k]===expected[k],'NATIVE_META_'+k);
 for(const k of ['textPages','ocrPages'])insist(JSON.stringify(actual[k])===JSON.stringify(expected[k]),'NATIVE_META_'+k);
 insist(actual.detectedLanguage===(expected.detectedLanguage||''),'NATIVE_LANGUAGE');
 if(expected.done===expected.total)insist(actual.status===expected.status,'NATIVE_STATUS');
}
async function openStore(key,file){
 insist(key===KEY&&file.size===corpus.size,'SOURCE_MISMATCH');
 let current=await readMeta();
 return {
  getMeta:()=>{if(!current)return null;const {receipt,ocrUnknown,...productMeta}=current;return productMeta;},
  async writeMeta(meta){
   if(!current){insist(meta.done===0,'NATIVE_BEGIN_CURSOR');current=await rpc('begin',[meta.language||'']);}
   insist(meta.done===current.done,'NATIVE_META_CURSOR'); // paused/error is derived over committed preparing state
  },
  async commitPage(page,document,meta){
   insist(current&&page===current.done+1&&meta.done===page&&document.sourcePage===page,'CURSOR_MISMATCH');
   insist(!await readPage(page),'DUPLICATE_PAGE');
   const raw=JSON.stringify(document),response=await rpc('commit',[page,raw,meta.detectedLanguage||'',current.receipt||'']);
   insist(/^[a-f0-9]{64}$/.test(response.receipt)&&response.receipt===response.meta.receipt,'NATIVE_RECEIPT');
   exactMeta(response.meta,meta);current=response.meta;
   const verified=await readPage(page);insist(JSON.stringify(verified)===raw,'NATIVE_BYTE_ROUNDTRIP');
   emit('COMMIT',{page,extraction:document.extraction,length:document.length,regions:document.ocrRegions,confidence:document.ocrConfidence,digest:await stringDigest(document),receipt:response.receipt,t:Math.round(performance.now())});
  },close:()=>{}
 };
}
const prepare=createPdfPreparationRunner(openStore);
async function checkpoint(){const meta=await readMeta(),p1=await readPage(1),last=meta?.done?await readPage(meta.done):null;
 const summary={done:meta?.done||0,status:meta?.status||'absent',total:meta?.total||0,p1:p1?await stringDigest(p1):null,last:last?await stringDigest(last):null};
 emit('CHECKPOINT',summary);return {meta,...summary};}
function toggle(run){for(const k of ['measure','cancel','pause','resume','audit'])byId(k).disabled=run;byId('stop').disabled=!run;}
async function action(name,fn){
 if(active)return;active=new AbortController();toggle(true);state.textContent=name;
 try{await fn(active.signal,active);state.textContent=name+' finalizó';}
 catch(e){const code=active.signal.aborted?'CANCELLED':String(e?.message||'FAILED').slice(0,140);emit('FAIL',{action:name,code});state.textContent=name+': '+code;}
 finally{active=null;toggle(false);}
}
async function measure(signal){
 const opened=await openPdfBlob(corpus,{signal}),session=createPdfOcrSession({signal,onStage:s=>{if(s.progress===0)state.textContent='OCR página '+s.page+' / '+s.stage;}});
 const observations=[];try{
  const doc=await opened.task.promise;insist(doc.numPages===18,'PAGE_COUNT');
  for(const expected of reference.pages){
   const page=await doc.getPage(expected.page),text=await page.getTextContent();
   if(expected.extraction==='native'){insist(text.items.some(x=>x.str?.includes('Digital control page')),'DIGITAL_CONTROL');emit('CONTROL',{page:expected.page,type:'native',ok:true});continue;}
   insist(!text.items.some(x=>x.str?.trim()),'SCAN_HAS_TEXT_LAYER');
   const begin=performance.now(),actual=await session.recognize(page,expected.page),ms=performance.now()-begin;page.cleanup();
   if(expected.extraction==='empty'){insist(actual.blank&&actual.lines.length===0,'BLANK_CONTROL');emit('CONTROL',{page:expected.page,type:'blank',ok:true,ms:Math.round(ms)});continue;}
   const recognized=actual.lines.map(x=>x.text).join('\n');
   const row={page:expected.page,lang:expected.language,columns:expected.columns,regions:actual.regions,confidence:actual.confidence,ms:Math.round(ms),...metrics(expected.expected,recognized),recognized:normalize(recognized)};
   observations.push(row);emit('PAGE',row);
  }
  const sum=k=>observations.reduce((s,r)=>s+r[k],0),times=observations.map(x=>x.ms);
  insist(observations.length===16,'OBSERVATION_COUNT');
  emit('SUMMARY',{n:16,p50:percentile(times,.5),p95:percentile(times,.95),max:Math.max(...times),cer:sum('charErrors')/sum('chars'),wer:sum('wordErrors')/sum('words'),regionMatches:observations.filter(x=>x.regions===x.columns).length,elapsed:sum('ms')});
 }finally{session.close();await opened.dispose();}
}
async function cancelProof(signal,controller){
 const opened=await openPdfBlob(corpus,{signal});let scheduled=false,at=0;
 const session=createPdfOcrSession({signal,onStage:s=>{
  if(!scheduled&&s.stage==='recognizing'){scheduled=true;at=performance.now();setTimeout(()=>controller.abort(),250);}
 }});
 try{const doc=await opened.task.promise,page=await doc.getPage(1);try{await session.recognize(page,1);throw Error('CANCEL_NOT_OBSERVED');}
 catch(e){insist(scheduled&&signal.aborted&&e.code==='CANCELLED','CANCEL_REJECT_MISMATCH');emit('CANCEL',{passed:true,ms:Math.round(performance.now()-at),code:e.code});}
 }finally{session.close();await opened.dispose();}
}
async function prepareFlow(signal,controller,pause){
 const before=await checkpoint();if(pause)insist(before.done===0,'REQUIRE_FRESH_CHECKPOINT');else insist(before.done===1&&before.status==='paused'&&before.p1,'REQUIRE_PAUSED_PAGE1');
 try{
  const meta=await prepare(KEY,corpus,{signal,onProgress:m=>{
    state.textContent='Preparación '+m.done+' / '+m.total+(m.processingPage?' · página '+m.processingPage:'');
    if(pause&&m.done===1&&!m.processingPage)controller.abort();
  }});
  insist(!pause&&meta.done===18&&meta.status==='ready','FINAL_CURSOR');
  const after=await checkpoint();insist(after.p1===before.p1,'PAGE1_CHANGED');
  for(let i=1;i<=18;i++){const d=await readPage(i);insist(d&&d.sourcePage===i,'MISSING_PREPARED_PAGE');insist(d.extraction===reference.pages[i-1].extraction,'NATIVE_EXTRACTION_KIND');emit('PERSIST_PAGE',{page:i,extraction:d.extraction,regions:d.ocrRegions,sha:await stringDigest(d)});}
  insist(!('receipt' in meta)&&!('ocrUnknown' in meta),'NATIVE_PRIVATE_METADATA_LEAK');
  exactMeta(after.meta,meta);
  const last=await rpc('read',[18]);
  insist(last&&last.receipt===after.meta.receipt,'NATIVE_FINAL_HEAD_RECEIPT');
  emit('PERSISTENCE',{done:18,p1Unchanged:true,meta:after.meta});
 }catch(e){
  if(!pause||e.code!=='CANCELLED')throw e;
  const after=await checkpoint();insist(after.done===1&&after.status==='paused'&&after.p1,'PAUSE_CHECKPOINT');emit('PAUSED',{done:1,p1:after.p1});
 }
}
byId('measure').onclick=()=>action('Medición OCR',measure);
byId('cancel').onclick=()=>action('Cancelación OCR',cancelProof);
byId('pause').onclick=()=>action('Preparación con pausa',(s,c)=>prepareFlow(s,c,true));
byId('resume').onclick=()=>action('Reanudación',(s,c)=>prepareFlow(s,c,false));
byId('audit').onclick=()=>action('Auditoría nativa',async()=>{
 const before=await checkpoint();insist(before.done===18&&before.status==='ready','AUDIT_CURSOR');
 for(let i=1;i<=18;i++){const r=await rpc('read',[i]);insist(r&&/^[a-f0-9]{64}$/.test(r.receipt),'AUDIT_RECEIPT');const d=JSON.parse(r.document);insist(d.sourcePage===i&&d.extraction===reference.pages[i-1].extraction,'AUDIT_PAGE');emit('PERSIST_PAGE',{page:i,extraction:d.extraction,regions:d.ocrRegions,sha:await stringDigest(d),receipt:r.receipt});}
 emit('PERSISTENCE',{done:18,p1Unchanged:true,meta:before.meta});
});
byId('stop').onclick=()=>active?.abort();
(async()=>{
 const [b,r]=await Promise.all([fetchExact('/fixtures/ocr-corpus.pdf',SHA),fetchExact('/fixtures/ocr-reference.json',REF_SHA)]);
 corpus=new File([b],'ocr-corpus.pdf',{type:'application/pdf'});reference=JSON.parse(new TextDecoder().decode(r));
 insist(reference.pdfSha256===SHA&&reference.pdfBytes===corpus.size&&reference.pages.length===18,'REFERENCE_MISMATCH');
 await readyPort();const proof=await rpc('proof');insist(proof.sha===SHA&&proof.total===18&&proof.size===corpus.size,'NATIVE_PDF_PROOF');await checkpoint();state.textContent='OCR_LAB60_READY';emit('READY',{sha:SHA,pages:18,bytes:corpus.size});toggle(false);
})().catch(e=>{state.textContent='OCR_LAB60_BLOCKED';emit('FAIL',{action:'BOOT',code:String(e?.message).slice(0,140)});});
