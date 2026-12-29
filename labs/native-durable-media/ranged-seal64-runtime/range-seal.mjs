// Fixture-only injection into exact shipped PDF preparation runner.
// No full source Blob, no IndexedDB transcript fallback, no production account.
import {createPdfPreparationRunner} from './pdf-audio.mjs';
const SIZE=67108864, WINDOW=4*1024*1024, REQUEST=16*1024*1024, LAB_QUOTA=4*1024*1024, CHUNK=11000, KEY='a0000000-0000-4000-8000-000000000064';
const RANGE_HEADER='X-BookHaven-Range',TAIL_BYTES=262144,TAIL_SHA='89f932313c2a6e781e372ceb991bb539f0a91601f88845e06800ace25baa143a';
const nav=new URL(location.href).searchParams.get('nav'),state=document.getElementById('state'),result=document.getElementById('result');
const byId=k=>document.getElementById(k),insist=(ok,why)=>{if(!ok)throw Error(why)};
const hex=b=>[...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,'0')).join('');
const bytes=s=>new TextEncoder().encode(s),digest=b=>crypto.subtle.digest('SHA-256',b).then(hex);
const normalized=s=>String(s).replace(/\s+/gu,' ').trim(),digestText=s=>digest(bytes(normalized(s)));
let pending=null,id=0,epoch=0,oracle,active=null,rangeTail=Promise.resolve(),rangePending=0,rangePeak=0,rangeBytes=0,rangeRequests=0,rangeMax=0,rangeMaxRequest=0,logicalMax=0,maxWire=0,rangeSignal=null;
let bootStep='ORACLE_FETCH',rangeFailureReject=null,rangeFaulted=false;
const SAFE_CODES=new Set(('NATIVE_READY_TIMEOUT NATIVE_PORT NATIVE_ONE_REQUEST NATIVE_ENVELOPE NATIVE_DENIED RANGE_REQUEST_BOUND RANGE_CANCELLED RANGE_QUEUE RANGE_RESPONSE RANGE_LENGTH RANGE_NEGATIVE_ADMITTED RANGE_NEGATIVE_LEASE NO_FULL_FILE_BLOB RANGE_POSITIVE_HEADER RANGE_POSITIVE_TAIL ORACLE_FETCH NATIVE_SOURCE_PROOF NATIVE_READ_MANIFEST NATIVE_CHUNK_SIZE NATIVE_PAGE_DIGEST NATIVE_READ_PAGE NATIVE_DETECTED NATIVE_STATUS SOURCE_IDENTITY NATIVE_START NATIVE_CURSOR NATIVE_SEQUENCE LAB_LOGICAL_QUOTA LARGE_LOGICAL_PAGE_REQUIRED NATIVE_STAGE NATIVE_SEAL_ACK NATIVE_READ_EXACT NATIVE_RANGE_ACCOUNTING FLOW_CHECKPOINT FINAL_PRODUCT_CURSOR COLD_PAGE1 PAUSE_CHECKPOINT FINAL_HEAD_RECEIPT AUDIT_CURSOR').split(' '));
function safeCode(e){
 const message=String(e?.message||'');
 if(SAFE_CODES.has(message))return message;
 if(/^ORACLE_(PAGE_KIND|BODY_SHA|MARKERS|ANNOTATIONS)_[1-4]$/.test(message))return 'ORACLE_PAGE_CONTENT';
 if(/^ORACLE_ANNOTATION_ORDER_[1-4]_(?:[0-9]|[1-9][0-9])$/.test(message))return 'ORACLE_ANNOTATION_ORDER';
 if(/^NATIVE_META_(done|total|size|language|emptyPages|charCount|ocrAttemptedPages|ocrLowConfidencePages)$/.test(message))return 'NATIVE_META_FIELD';
 if(/^NATIVE_INDEX_(textPages|ocrPages)$/.test(message))return 'NATIVE_INDEX_FIELD';
 if(/^NATIVE_TIMEOUT (proof|rangeStats|meta|openRead|readChunk|start|beginPage|push|seal)$/.test(message))return 'NATIVE_TIMEOUT';
 if(e?.name==='TypeError')return /fetch|network|load failed/i.test(message)?'FETCH_TYPE_ERROR':'TYPE_ERROR';
 if(e?.name==='AbortError')return 'ABORT_ERROR';
 return 'OTHER_ERROR';
}
function emit(kind,payload){const raw=JSON.stringify(payload);console.info('BH_RANGE_SYNTH '+kind+' '+raw);result.textContent=kind+' '+raw.slice(0,2400)}
async function readyPort(){
 if(!window.__bhNativeReady)await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('NATIVE_READY_TIMEOUT')),15000);window.addEventListener('bh-native-ready',()=>{clearTimeout(t);resolve()},{once:true})});
 insist(window.BookhavenRangedSeal?.postMessage,'NATIVE_PORT');
 window.BookhavenRangedSeal.onmessage=event=>{try{const reply=JSON.parse(event.data);if(!pending||reply.nav!==nav||reply.id!==pending.id)return;const p=pending;pending=null;clearTimeout(p.timer);if(reply.ok)p.resolve(reply.value);else p.reject(Error(reply.error||'NATIVE_DENIED'))}catch(e){if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(e)}}};
}
function rpc(op,args=[]){
 insist(!pending&&typeof nav==='string','NATIVE_ONE_REQUEST');const request=++id,raw=JSON.stringify({nav,id:request,op,args}),n=bytes(raw).length;
 insist(n<=16384,'NATIVE_ENVELOPE');maxWire=Math.max(maxWire,n);
 return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending=null;reject(Error('NATIVE_TIMEOUT '+op))},60000);pending={id:request,resolve,reject,timer};window.BookhavenRangedSeal.postMessage(raw)});
}
function rangeFile(){
 return {name:'ranged-annotated64.pdf',type:'application/pdf',size:SIZE,arrayBuffer(){throw Error('NO_FULL_FILE_BLOB')},
  slice(begin,end){
   insist(Number.isSafeInteger(begin)&&Number.isSafeInteger(end)&&begin>=0&&end>begin&&end<=SIZE&&end-begin<=REQUEST,'RANGE_REQUEST_BOUND');
   rangeMaxRequest=Math.max(rangeMaxRequest,end-begin);const signal=rangeSignal;
   return {arrayBuffer(){
    if(signal?.aborted)return Promise.reject(Error('RANGE_CANCELLED'));
    if(rangePending>=Math.ceil(SIZE/(256*1024))+8)return Promise.reject(Error('RANGE_QUEUE'));
    rangePending++;rangePeak=Math.max(rangePeak,rangePending);
    const task=rangeTail.then(async()=>{
     if(signal?.aborted)throw Error('RANGE_CANCELLED');
     const out=new Uint8Array(end-begin);
     for(let at=begin;at<end;at+=WINDOW){
      if(signal?.aborted)throw Error('RANGE_CANCELLED');
      const n=Math.min(WINDOW,end-at);
      let b;
      try{
       emit('RANGE_FETCH',{phase:'dispatch',offset:at,requested:n});
       const r=await fetch('/__native_pdf/'+nav,{cache:'no-store',signal,headers:{[RANGE_HEADER]:`bytes=${at}-${at+n-1}`}});
       emit('RANGE_FETCH',{phase:'headers',offset:at,requested:n,status:r.status});
       insist(r.status===206&&r.headers.get('content-range')===`bytes ${at}-${at+n-1}/${SIZE}`,'RANGE_RESPONSE');
       b=new Uint8Array(await r.arrayBuffer());insist(b.length===n,'RANGE_LENGTH');
       emit('RANGE_FETCH',{phase:'body',offset:at,requested:n,bytes:b.length});
      }catch(e){
       if(!signal?.aborted){rangeFaulted=true;emit('FAIL',{action:'RANGE',step:active?'EXTRACTION_RANGE':'POSITIVE_RANGE',code:safeCode(e)});rangeFailureReject?.(e);active?.abort();}
       throw e;
      }
      rangeBytes+=n;rangeRequests++;rangeMax=Math.max(rangeMax,n);out.set(b,at-begin);
     }return out.buffer;
    });
    rangeTail=task.catch(()=>{}).finally(()=>rangePending--);return task;
   }};
  }
 };
}
const file=rangeFile();
async function verifyRangeDenials(){
 const before=await rpc('rangeStats');
 let native404=0,browserRejected=0,index=0;
 for(const [url,headers] of [
  ['/__native_pdf/'+nav,{[RANGE_HEADER]:'bytes=0-4194304'}],
  ['/__native_pdf/'+nav,{[RANGE_HEADER]:'bytes=67108864-67108864'}],
  ['/__native_pdf/'+nav+'x',{[RANGE_HEADER]:'bytes=0-0'}],
  ['/__native_pdf/'+nav,{[RANGE_HEADER]:'bytes=0-1,3-4'}],
  ['/__native_pdf/'+nav,{Range:'bytes=0-0'}],
  ['/__native_pdf/'+nav,{Range:'bytes=0-0',[RANGE_HEADER]:'bytes=0-0'}],
  ['/__native_pdf/'+nav,{}],
  ['/__native_pdf/'+nav,{[RANGE_HEADER]:'bytes=0-0,bytes=0-0'}]
 ]){
  bootStep='INVALID_RANGE_'+(++index);
  let response;
  try{response=await fetch(url,{cache:'no-store',headers})}catch(e){
   // Only these eight explicitly invalid HTTP requests may be rejected by fetch itself.
   if(e?.name!=='TypeError')throw e;browserRejected++;continue;
  }
  insist(response.status===404,'RANGE_NEGATIVE_ADMITTED');native404++;
 }
 bootStep='LOCAL_RANGE_NEGATIVES';
 let full=false,oversize=false,cancel=false;
 try{file.arrayBuffer()}catch{full=true}
 try{file.slice(0,SIZE)}catch{oversize=true}
 const controller=new AbortController();rangeSignal=controller.signal;controller.abort();
 try{await file.slice(0,1).arrayBuffer()}catch{cancel=true}finally{rangeSignal=null}
 const after=await rpc('rangeStats');insist(full&&oversize&&cancel&&native404+browserRejected===8&&before.bytes===after.bytes&&before.requests===after.requests,'RANGE_NEGATIVE_LEASE');
 emit('RANGE_NEGATIVES',{denied:11,native404,browserRejected,noBytes:true});
}
async function verifyPositiveRange(){
 const b=new Uint8Array(await file.slice(0,32768).arrayBuffer());insist(b.length===32768&&new TextDecoder().decode(b.subarray(0,5))==='%PDF-','RANGE_POSITIVE_HEADER');
 const tail=new Uint8Array(await file.slice(SIZE-TAIL_BYTES,SIZE).arrayBuffer());insist(tail.length===TAIL_BYTES&&await digest(tail)===TAIL_SHA,'RANGE_POSITIVE_TAIL');
 emit('RANGE_POSITIVE',{bytes:b.length,tailBytes:tail.length,tailSha:TAIL_SHA});
}
function base64(b){let raw='';for(const x of b)raw+=String.fromCharCode(x);return btoa(raw)}
function decode(s){const raw=atob(s),out=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);return out}
async function verifyOracle(page,doc){
 const expected=oracle.pages[page-1];insist(doc.sourcePage===page&&doc.extraction===expected.extraction,'ORACLE_PAGE_KIND_'+page);
 const body=doc.blocks.filter(b=>['paragraph','heading','note'].includes(b.kind)).map(b=>b.text).join(' ');
 const bodySha=await digestText(body);insist(bodySha===expected.bodySha256,'ORACLE_BODY_SHA_'+page);
 const markers=expected.marker?body.split(expected.marker).length-1:0;insist(markers===expected.markers,'ORACLE_MARKERS_'+page);
 const annotations=doc.blocks.filter(b=>b.kind==='annotation');insist(annotations.length===expected.annotationSha256.length,'ORACLE_ANNOTATIONS_'+page);
 const annotationHashes=[];
 for(let i=0;i<annotations.length;i++){const hash=await digestText(annotations[i].text);insist(hash===expected.annotationSha256[i],'ORACLE_ANNOTATION_ORDER_'+page+'_'+i);annotationHashes.push(hash);}
 const annotationOrderSha=await digest(bytes(JSON.stringify(annotationHashes)));
 return {bodySha,annotationOrderSha,markers,annotations:annotations.length,extraction:doc.extraction,blocks:doc.blocks.length,length:doc.length};
}
async function readMeta(){return await rpc('meta')}
async function readPage(page){
 const r=await rpc('openRead',[epoch,page]);if(!r)return null;
 insist(Number.isSafeInteger(r.bytes)&&r.bytes>0&&r.bytes<=LAB_QUOTA&&/^[a-f0-9]{64}$/.test(r.digest)&&/^[a-f0-9]{64}$/.test(r.receipt),'NATIVE_READ_MANIFEST');
 const out=new Uint8Array(r.bytes);let at=0,index=0;
 while(at<out.length){const part=decode(await rpc('readChunk',[r.token,index++]));insist(part.length===Math.min(CHUNK,out.length-at),'NATIVE_CHUNK_SIZE');out.set(part,at);at+=part.length;}
 insist(await digest(out)===r.digest,'NATIVE_PAGE_DIGEST');
 const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(out));insist(doc.sourcePage===page,'NATIVE_READ_PAGE');
 return {doc,digest:r.digest,receipt:r.receipt,bytes:r.bytes};
}
function exactMeta(actual,expected){
 for(const k of ['done','total','size','language','emptyPages','charCount','ocrAttemptedPages','ocrLowConfidencePages'])insist(actual[k]===expected[k],'NATIVE_META_'+k);
 for(const k of ['textPages','ocrPages'])insist(JSON.stringify(actual[k])===JSON.stringify(expected[k]),'NATIVE_INDEX_'+k);
 insist(actual.detectedLanguage===(expected.detectedLanguage||''),'NATIVE_DETECTED');
 if(expected.done===expected.total)insist(actual.status===expected.status,'NATIVE_STATUS');
}
async function openStore(key,source){
 insist(key===KEY&&source===file,'SOURCE_IDENTITY');let current=await readMeta();
 return {
  getMeta(){if(!current)return null;const {receipt,ocrUnknown,epoch,...product}=current;return product},
  async writeMeta(meta){if(!current){insist(meta.done===0,'NATIVE_START');current=await rpc('start',[epoch,meta.language||''])}insist(current.done===meta.done,'NATIVE_CURSOR')},
  async commitPage(page,document,meta){
   insist(current&&page===current.done+1&&meta.done===page,'NATIVE_SEQUENCE');
   const oracleProof=await verifyOracle(page,document),raw=bytes(JSON.stringify(document)),hash=await digest(raw);insist(raw.length<=LAB_QUOTA,'LAB_LOGICAL_QUOTA');logicalMax=Math.max(logicalMax,raw.length);
   if(page===1)insist(raw.length>16384,'LARGE_LOGICAL_PAGE_REQUIRED');
   const begin=await rpc('beginPage',[epoch,page,raw.length,hash]);insist(begin.token&&!begin.receipt,'NATIVE_STAGE');
   for(let at=0,i=0;at<raw.length;at+=CHUNK,i++){const part=raw.subarray(at,Math.min(raw.length,at+CHUNK));await rpc('push',[epoch,begin.token,i,base64(part),await digest(part)])}
   const sealed=await rpc('seal',[epoch,begin.token,meta.detectedLanguage||'']);insist(sealed.page===page&&sealed.total===raw.length&&sealed.digest===hash&&sealed.meta.receipt===sealed.receipt,'NATIVE_SEAL_ACK');
   exactMeta(sealed.meta,meta);current=sealed.meta;
   const checked=await readPage(page);insist(checked.digest===hash&&checked.receipt===sealed.receipt&&JSON.stringify(checked.doc)===JSON.stringify(document),'NATIVE_READ_EXACT');
   emit('COMMIT',{page,bytes:raw.length,digest:hash,receipt:sealed.receipt,...oracleProof});
  },close(){}
 };
}
const prepare=createPdfPreparationRunner(openStore);
async function checkpoint(){const meta=await readMeta(),first=await readPage(1),last=meta?.done?await readPage(meta.done):null;
 const summary={done:meta?.done||0,status:meta?.status||'absent',first:first?.digest||null,last:last?.digest||null,receipt:last?.receipt||null};emit('CHECKPOINT',summary);return {meta,...summary}}
async function stats(){await rangeTail;const n=await rpc('rangeStats');insist(n.bytes>=rangeBytes&&n.requests>=rangeRequests&&n.bytes<SIZE&&rangeBytes<SIZE&&rangeMax<=WINDOW,'NATIVE_RANGE_ACCOUNTING');
 const value={jsBytes:rangeBytes,jsRequests:rangeRequests,maxWindow:rangeMax,maxRequest:rangeMaxRequest,peakPending:rangePeak,nativeBytes:n.bytes,nativeRequests:n.requests,logicalMax,maxWire};emit('RANGE_STATS',value);return value}
function toggle(run){for(const k of ['pause','resume','audit'])byId(k).disabled=run||rangeFaulted;byId('stop').disabled=!run}
async function action(name,work){if(active||rangeFaulted)return;active=new AbortController();toggle(true);state.textContent=name;
 try{await work(active.signal,active);state.textContent=name+' finalizó'}catch(e){state.textContent='FAIL '+safeCode(e);emit('FAIL',{action:name,code:safeCode(e)})}finally{active=null;toggle(false)}}
async function flow(signal,controller,pause){
 const before=await checkpoint();insist(pause?before.done===0:before.done===1&&before.status==='paused','FLOW_CHECKPOINT');rangeSignal=signal;
 const failed=new Promise((_,reject)=>{rangeFailureReject=reject});failed.catch(()=>{});
 try{
  // Adapter settles immediately if a range read fails; product preparation is aborted.
  const preparation=prepare(KEY,file,{signal,onProgress:m=>{state.textContent=`Preparación ${m.done} / ${m.total}`;if(pause&&m.done===1&&!m.processingPage)controller.abort()}});
  const meta=await Promise.race([preparation,failed]);
  insist(!pause&&meta.done===4&&meta.status==='ready'&&!('receipt' in meta)&&!('epoch' in meta),'FINAL_PRODUCT_CURSOR');
  const after=await checkpoint();insist(after.first===before.first&&after.meta.done===4,'COLD_PAGE1');exactMeta(after.meta,meta);
  await auditPages(after.meta);await stats();emit('PERSISTENCE',{done:4,receipt:after.meta.receipt});
 }catch(e){if(!pause||e.code!=='CANCELLED')throw e;const after=await checkpoint();insist(after.done===1&&after.status==='paused'&&after.first,'PAUSE_CHECKPOINT');await stats();emit('PAUSED',{done:1,first:after.first,receipt:after.receipt})}
 finally{rangeFailureReject=null;rangeSignal=null}
}
async function auditPages(meta){
 for(let i=1;i<=4;i++){const r=await readPage(i),proof=await verifyOracle(i,r.doc);emit('PERSIST_PAGE',{page:i,bytes:r.bytes,digest:r.digest,receipt:r.receipt,...proof});if(i===4)insist(r.receipt===meta.receipt,'FINAL_HEAD_RECEIPT')}
}
byId('pause').onclick=()=>action('Preparación con pausa',(s,c)=>flow(s,c,true));
byId('resume').onclick=()=>action('Reanudación',(s,c)=>flow(s,c,false));
byId('audit').onclick=()=>action('Auditoría nativa',async()=>{const c=await checkpoint();insist(c.done===4&&c.status==='ready','AUDIT_CURSOR');await auditPages(c.meta);await stats();emit('PERSISTENCE',{done:4,receipt:c.meta.receipt})});
byId('stop').onclick=()=>active?.abort();
(async()=>{
 const response=await fetch('/fixtures/oracle.json',{cache:'no-store'});insist(response.ok,'ORACLE_FETCH');oracle=await response.json();
 bootStep='NATIVE_READY';await readyPort();bootStep='SOURCE_PROOF';const proof=await rpc('proof');insist(proof.sha===oracle.sha256&&proof.size===SIZE&&proof.total===4&&oracle.bytes===SIZE,'NATIVE_SOURCE_PROOF');epoch=proof.epoch;bootStep='RANGE_STATS_BEFORE';await verifyRangeDenials();
 bootStep='CHECKPOINT';const c=await checkpoint();if(c.done===0){bootStep='POSITIVE_RANGE';await verifyPositiveRange();}
 state.textContent='RANGE_SEAL_READY';emit('READY',{sha:proof.sha,pages:proof.total,bytes:proof.size});toggle(false);
})().catch(e=>{state.textContent='FAIL BOOT';emit('FAIL',{action:'BOOT',step:bootStep,code:safeCode(e)})});
