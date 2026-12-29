import {openPdfRangeSource} from './local-books.mjs';
import {createPdfPreparationRunner} from './pdf-audio.mjs';
import {UUID,HASH,MAX,CHUNK,require,int,check,bytes,digest,base64,unbase64,sameSource} from './native-transcript-contract.mjs';
export function createTranscriptStore(session){
 const {call,descriptor,exactOwner}=session;
 async function retrySame(op,...args){
  try{return await call(op,...args)}catch(e){if(e.message!=='BRIDGE_TIMEOUT')throw e;return call(op,...args)}
 }
 async function pushChunks(b,epoch,begin,raw,signal){
     for(let i=begin.next,at=i*CHUNK;at<raw.length;i++,at+=CHUNK){
      check(signal);const part=raw.subarray(at,Math.min(raw.length,at+CHUNK)),a=[b.handle,epoch,begin.token,i,base64(part),await digest(part)];
      const ack=await retrySame('libraryTranscript2Push',...a);
      require(ack===i+1,'Native chunk receipt');
     }
 }
 async function writeLogicalPage(b,epoch,page,doc,next,signal){
    const raw=bytes(JSON.stringify(doc)),hash=await digest(raw);
    const beginArgs=[b.handle,epoch,page,raw.length,hash];
    const begin=await retrySame('libraryTranscript2Begin',...beginArgs);
    if(begin.receipt){require(HASH.test(begin.receipt),'Native replay receipt')}
    else{
     require(UUID.test(begin.token)&&int(begin.next,0,Math.ceil(raw.length/CHUNK)),'Native stage');
     await pushChunks(b,epoch,begin,raw,signal);
     check(signal);let sealed;try{sealed=await call('libraryTranscript2Seal',b.handle,epoch,begin.token,next.detectedLanguage||'')}
     catch(e){if(e.message!=='BRIDGE_TIMEOUT')throw e;const recovery=await call('libraryTranscript2Begin',...beginArgs);require(HASH.test(recovery.receipt),'Seal unconfirmed; staged resume required');sealed={page,bytes:raw.length,digest:hash,receipt:recovery.receipt,meta:await call('libraryTranscript2Meta',b.handle)}}
     require(sealed.page===page&&sealed.bytes===raw.length&&sealed.digest===hash&&HASH.test(sealed.receipt)&&sealed.meta.receipt===sealed.receipt,'Native seal receipt');
    }
    return hash;
 }
 async function index(b,meta,ocr){
  const out=[];let after=0;
  while(after<meta.done){
   const part=await call('libraryTranscript2Index',b.handle,meta.epoch,ocr,after,128);require(Array.isArray(part)&&part.length<=128,'Transcript index shape');
   if(!part.length)break;
   for(const page of part){require(int(page,after+1,meta.done),'Transcript index ordinal');out.push(page);after=page}
   if(part.length<128)break;
  }
  require(out.length===(ocr?meta.ocrCount:meta.textCount),'Transcript index witness');return out;
 }
 function compact(meta,owner){
  require(meta&&meta.total===owner.pages&&meta.size===owner.size,'Native transcript meta source');
  if(['absent','legacy'].includes(meta.status))return null;
  require(int(meta.done,0,owner.pages)&&int(meta.epoch,1,2147483647)&&int(meta.textCount,0,meta.done)&&int(meta.ocrCount,0,meta.done)&&int(meta.charCount,0,Number.MAX_SAFE_INTEGER)&&(meta.done===0?meta.receipt==='':HASH.test(meta.receipt)),'Native transcript meta cursor');
  return meta;
 }
 async function productMeta(b,m){
  if(!compact(m,b.owner))return null;
  const textPages=await index(b,m,false),ocrPages=await index(b,m,true);
  const {epoch,textCount,ocrCount,ocrUnknown,receipt,incomplete,...rest}=m;return {...rest,textPages,ocrPages,error:''};
 }
 function exactCommit(meta,expected,b){
  require(compact(meta,b.owner)&&meta.done===expected.done&&meta.total===expected.total&&meta.size===expected.size&&meta.textCount===expected.textPages.length&&meta.ocrCount===expected.ocrPages.length,'Native transcript cursor mismatch');
  for(const k of ['emptyPages','charCount','language','ocrAttemptedPages','ocrLowConfidencePages'])require(meta[k]===expected[k],'Native transcript projection mismatch '+k);
  require(meta.detectedLanguage===(expected.detectedLanguage||''),'Native detected language mismatch');
  if(expected.done===expected.total)require(meta.status===expected.status,'Native transcript final status');
 }
 async function readPage(b,epoch,page,signal){
  const m=await call('libraryTranscript2Read',b.handle,epoch,page);
  require(m?.page===page&&UUID.test(m.token)&&HASH.test(m.digest)&&HASH.test(m.receipt)&&int(m.bytes,1,MAX),'Native sealed page manifest');
  // At most one logical source page, not an entire book. Source PDF is always ranged.
  const out=new Uint8Array(m.bytes);let at=0;
  for(let n=0;at<out.length;n++){
   check(signal);const data=unbase64(await call('libraryTranscript2ReadChunk',b.handle,m.token,n));require(data.length===Math.min(CHUNK,out.length-at),'Native sealed chunk size');out.set(data,at);at+=data.length;
  }
  require(await digest(out)===m.digest,'Native sealed page hash');
  const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(out));require(doc.sourcePage===page,'Native physical page mismatch');return {doc,digest:m.digest,receipt:m.receipt};
 }
 const preparation=createPdfPreparationRunner(async(key,file,{signal}={})=>{
  require(file&&file===session.active&&file.preparationSupported===true,'Native preparation requires exact active lease');file.lockPreparation();let meta;
  return {
   async getMeta(){return file.transact(async b=>{
    meta=await call('libraryTranscript2Meta',b.handle);if(meta.status==='legacy'){
     // Explicit native migration only on user-triggered Prepare, never on import.
     meta=await call('libraryTranscript2Migrate',b.handle);
    }
    if(compact(meta,b.owner)&&meta.incomplete===true){
     // User demand starts a new incomplete stage generation; sealed cursor/receipt and
     // immutable source remain intact. Do not reauthorize a stale pre-restart token.
     const old=meta;
     try{await call('libraryTranscript2Reset',b.handle,old.epoch);}catch(e){if(e.message!=='BRIDGE_TIMEOUT')throw e;}
     meta=await call('libraryTranscript2Meta',b.handle);
     require(compact(meta,b.owner)&&meta.epoch===old.epoch+1&&meta.incomplete===false&&meta.done===old.done&&meta.receipt===old.receipt,'Native incomplete stage reset unconfirmed');
    }
    return productMeta(b,meta);
   },signal)},
   async writeMeta(next){await file.transact(async b=>{
    if(!meta||meta.status==='absent')meta=await call('libraryTranscript2Start',b.handle,next.language||'');
    require(compact(meta,b.owner)&&meta.done===next.done,'Native transcript cursor');
   },signal)},
   async commitPage(page,doc,next){await file.transact(async b=>{
    require(meta&&page===meta.done+1&&doc.sourcePage===page,'Native transcript sequence');
    const hash=await writeLogicalPage(b,meta.epoch,page,doc,next,signal);
    const epoch=meta.epoch;
    meta=await call('libraryTranscript2Meta',b.handle);exactCommit(meta,next,b);
    const stored=await readPage(b,epoch,page);require(stored.digest===hash&&stored.receipt===meta.receipt,'Native sealed readback');
   },signal)},
   async close(){/* session owns the descriptor and closes on preparation exit */}
  };
 },(file,{signal}={})=>openPdfRangeSource(file,{signal}));
 async function getPreparation(key){
  if(session.active&&sameSource(session.active.owner,exactOwner(key)))return session.active.transact(async b=>productMeta(b,await call('libraryTranscript2Meta',b.handle)));
  const file=await descriptor(key);try{return await file.transact(async b=>productMeta(b,await call('libraryTranscript2Meta',b.handle)))}finally{await file.close();}
 }
 return {getPreparation,prepare:(key,file,options)=>preparation(key,file,options),compact,readPage};
}
