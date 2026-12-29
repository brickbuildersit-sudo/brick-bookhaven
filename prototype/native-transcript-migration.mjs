// Frozen browser transcript inventory → exact native shadow page seals.
// Caller holds the actual browser-writer freeze for scan, copy and recheck.
import {BOOK_IMPORT_LIMITS} from './local-books.mjs';
import {getPdfPreparation,getPreparedPdfPage} from './pdf-audio.mjs';
import {UUID,HASH,MAX,CHUNK,require,int,check,bytes,digest,base64,validOwner,args,sameOwner,pause} from './native-transcript-contract.mjs';
const DEFAULT_READ={meta:getPdfPreparation,page:getPreparedPdfPage};
export async function transcriptMigrationHash(...fields){
 const encoded=fields.map(s=>bytes(String(s))),total=encoded.reduce((n,b)=>n+4+b.length,0);
 const payload=new Uint8Array(total),view=new DataView(payload.buffer);let at=0;
 for(const b of encoded){view.setUint32(at,b.length);payload.set(b,at+4);at+=4+b.length;}
 return digest(payload);
}
function validateRecord(record){
 require(validOwner(record?.owner)&&UUID.test(record.pdfKey),'Shadow transcript source identity');
 return record;
}
function compatibleMetadata(meta){
 if(meta.schema!==1){require(meta.schema===2,'Unsupported legacy transcript; preserve browser authority');return meta;}
 // R35–39 explicitly defined finished text-only records. Do not turn skipped
 // or unattempted scans into OCR-empty pages: those remain browser-authoritative.
 require(meta.status==='ready'&&meta.done===meta.total&&meta.emptyPages===0&&Array.isArray(meta.textPages)&&meta.textPages.length===meta.total,'Unsupported legacy transcript; preserve browser authority');
 return {...meta,ocrPages:[],ocrAttemptedPages:0,ocrLowConfidencePages:0};
}
function validateMetadataIndexes(meta){
 for(const k of ['textPages','ocrPages'])require(Array.isArray(meta[k])&&meta[k].length<=meta.done,'Transcript index');
 require(meta.emptyPages===meta.done-meta.textPages.length,'Transcript empty page count');
}
function validateMetadataCounts(meta){
 require(typeof meta.language==='string'&&typeof(meta.detectedLanguage||'')==='string'&&int(meta.charCount,0,Number.MAX_SAFE_INTEGER)&&int(meta.ocrAttemptedPages,0,meta.done)&&int(meta.ocrLowConfidencePages,0,meta.done),'Transcript metadata');
}
function metadata(meta,owner){
 if(meta===null)return null;
 require(meta.size===owner.size&&int(meta.total,1,1200)&&int(meta.done,0,meta.total),'Transcript source metadata');
 const normalized=compatibleMetadata(meta);
 validateMetadataIndexes(normalized);validateMetadataCounts(normalized);
 return normalized;
}
const DOC_KEYS=['version','format','sourcePage','language','extraction','ocrConfidence','ocrRegions','blocks','chapters','length'];
const BLOCK_KEYS=['id','kind','text','sourcePage','chapter','offset','sourceRef'];
const CHAPTER_KEYS=['id','title'];
function ordered(value,keys){
 require(value&&Object.getPrototypeOf(value)===Object.prototype&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k)),'Unsupported transcript fields');
 return Object.fromEntries(keys.map(k=>[k,value[k]]));
}
function normalizedPage(doc,meta){
 if(meta.schema===1&&doc&&(!Object.hasOwn(doc,'extraction')||!Object.hasOwn(doc,'ocrConfidence')||!Object.hasOwn(doc,'ocrRegions'))){
  const legacy=DOC_KEYS.filter(k=>!['extraction','ocrConfidence','ocrRegions'].includes(k));
  require(Object.keys(doc).length===legacy.length&&legacy.every(k=>Object.hasOwn(doc,k)),'Unsupported legacy page fields');
  doc={...doc,extraction:'native',ocrConfidence:null,ocrRegions:0};
 }
 if(meta.schema===1)require(doc?.extraction==='native'&&doc.ocrConfidence===null&&doc.ocrRegions===0,'Unsupported legacy OCR provenance');
 return doc;
}
function canonicalPage(doc,number){
 require(doc?.sourcePage===number&&doc.format==='pdf'&&doc.version===1&&Array.isArray(doc.blocks)&&Array.isArray(doc.chapters),'Transcript source page');
 const result=ordered(doc,DOC_KEYS);
 result.blocks=doc.blocks.map(b=>ordered(b,BLOCK_KEYS));result.chapters=doc.chapters.map(c=>ordered(c,CHAPTER_KEYS));
 return bytes(JSON.stringify(result));
}
function sameIndex(actual,expected){return actual.length===expected.length&&actual.every((v,i)=>v===expected[i]);}
function pageWitness(doc,number,totals){
 if(doc.blocks.some(b=>['heading','paragraph','note'].includes(b.kind)&&typeof b.text==='string'&&b.text.trim()))totals.text.push(number);
 if(doc.extraction==='ocr')totals.ocr.push(number);
 if(doc.extraction!=='native')totals.attempted++;
 if(doc.extraction==='ocr'&&Number.isFinite(doc.ocrConfidence)&&doc.ocrConfidence<75)totals.low++;
 require(int(doc.length,0,2147483647),'Invalid transcript length');totals.chars+=doc.length;
}
function verifyTotals(meta,t){
 require(sameIndex(t.text,meta.textPages)&&sameIndex(t.ocr,meta.ocrPages)&&t.attempted===meta.ocrAttemptedPages&&t.low===meta.ocrLowConfidencePages&&t.chars===meta.charCount,'Browser transcript index witness mismatch');
}
async function scanBook({owner,pdfKey},read,signal){
 const m=metadata(await read.meta(pdfKey),owner);
 const prefix=await transcriptMigrationHash(owner.entry,owner.incarnation,owner.media,owner.sha,owner.size);
 if(!m)return {row:await transcriptMigrationHash(prefix,'absent'),meta:null};
 let row=await transcriptMigrationHash(prefix,'present',m.total,m.done,m.language,m.detectedLanguage||'',m.textPages.length,m.charCount,m.ocrPages.length,m.ocrAttemptedPages,m.ocrLowConfidencePages);
 const totals={text:[],ocr:[],attempted:0,low:0,chars:0};
 for(let n=1;n<=m.done;n++){
  check(signal);const doc=normalizedPage(await read.page(pdfKey,n),m),raw=canonicalPage(doc,n);
  pageWitness(doc,n,totals);row=await transcriptMigrationHash(row,n,await digest(raw));
 }
 verifyTotals(m,totals);return {row,meta:m};
}
/** records contain exact native export identities, plus browser pdfKey.
 * Return one compact commitment, no transcript bodies or per-page digest arrays.
 */
export async function scanBrowserTranscripts(records,{read=DEFAULT_READ,signal}={}){
 const orderedRecords=records.map(validateRecord).sort((a,b)=>a.owner.entry<b.owner.entry?-1:a.owner.entry>b.owner.entry?1:0);
 let root=await transcriptMigrationHash('bookhaven-shadow-transcripts-v1'),last='';
 for(const record of orderedRecords){
  check(signal);require(record.owner.entry!==last,'Duplicate transcript source');last=record.owner.entry;
  root=await transcriptMigrationHash(root,(await scanBook(record,read,signal)).row);
 }
 return root;
}
async function exactCall(call,op,...a){
 try{return await call(op,...a)}catch(e){if(e.message!=='BRIDGE_TIMEOUT')throw e;return call(op,...a);}
}
async function openShadow(call,owner,exportDigest,signal){
 const request=crypto.randomUUID(),fixed=args(request,owner);
 let result,ready=false;const started=performance.now();
 try{
  result=await exactCall(call,'libraryTranscriptMigrationOpen',...fixed,exportDigest);
  while(result?.status==='pending'){
   check(signal);require(result.request===request&&performance.now()-started<BOOK_IMPORT_LIMITS.pdfTimeoutMs,'Shadow proof timeout');
   await pause(250);result=await exactCall(call,'libraryTranscript2Status',...fixed);
  }
  require(result?.status==='ready'&&result.handle===request&&sameOwner(result.owner,owner)&&int(result.owner.pages,1,1200),'Shadow physical proof');
  ready=true;return {request,fixed,owner:result.owner};
 }finally{if(!ready)require(await exactCall(call,'libraryTranscript2Close',...fixed)===true,'Shadow close unconfirmed');}
}
async function commitShadowPage(call,b,epoch,number,raw,detected,signal){
 const hash=await digest(raw),beginArgs=[b.request,epoch,number,raw.length,hash];
 const begin=await exactCall(call,'libraryTranscript2Begin',...beginArgs);
 if(begin.receipt){require(HASH.test(begin.receipt),'Shadow replay receipt');return;}
 require(UUID.test(begin.token)&&int(begin.next,0,Math.ceil(raw.length/CHUNK)),'Shadow stage identity');
 for(let i=begin.next,at=i*CHUNK;at<raw.length;i++,at+=CHUNK){
  check(signal);const part=raw.subarray(at,Math.min(raw.length,at+CHUNK));
  require(await exactCall(call,'libraryTranscript2Push',b.request,epoch,begin.token,i,base64(part),await digest(part))===i+1,'Shadow chunk receipt');
 }
 let seal;try{seal=await call('libraryTranscript2Seal',b.request,epoch,begin.token,detected)}catch(error){
  if(error.message!=='BRIDGE_TIMEOUT')throw error;
  const replay=await call('libraryTranscript2Begin',...beginArgs);require(HASH.test(replay.receipt),'Shadow seal unconfirmed');return;
 }
 require(seal.page===number&&seal.bytes===raw.length&&seal.digest===hash&&HASH.test(seal.receipt),'Shadow seal receipt');
}
async function resetIncomplete(call,b,m){
 if(!m.incomplete)return m;
 try{await call('libraryTranscript2Reset',b.request,m.epoch)}catch(e){if(e.message!=='BRIDGE_TIMEOUT')throw e;}
 const after=await call('libraryTranscript2Meta',b.request);
 require(after.epoch===m.epoch+1&&after.done===m.done&&after.receipt===m.receipt&&!after.incomplete,'Shadow reset witness');
 return after;
}
async function startShadowCopy(call,b,meta){
 require(b.owner.pages===meta.total,'Shadow physical page mismatch');
 let m=await call('libraryTranscript2Meta',b.request);
 require(m.status!=='legacy','Unmigrated native legacy transcript');
 if(m.status==='absent')m=await exactCall(call,'libraryTranscript2Start',b.request,meta.language);
 m=await resetIncomplete(call,b,m);
 require(m.total===meta.total&&m.size===meta.size&&int(m.done,0,meta.done),'Shadow durable cursor mismatch');
 return m;
}
async function copyShadowPages(call,b,m,meta,pdfKey,read,signal){
 // Replay every prefix digest (bounded one page); native begin checks prior sealed SHA.
 for(let n=1;n<=meta.done;n++){
  check(signal);const raw=canonicalPage(normalizedPage(await read.page(pdfKey,n),meta),n);
  await commitShadowPage(call,b,m.epoch,n,raw,n===meta.done?meta.detectedLanguage||'':'',signal);
 }
}
function verifyShadowFinal(current,meta){
 require(current.done===meta.done&&current.language===meta.language&&current.detectedLanguage===(meta.detectedLanguage||'')&&current.charCount===meta.charCount&&current.textCount===meta.textPages.length&&current.ocrCount===meta.ocrPages.length&&current.ocrAttemptedPages===meta.ocrAttemptedPages&&current.ocrLowConfidencePages===meta.ocrLowConfidencePages,'Shadow transcript final witness');
}
/** Copy one exact PDF's durable pages on demand while frozen in journal COPYING.
 * Native verifies all pages again prior to ACTIVE; partial work remains shadow.
 */
export async function copyBrowserTranscript(record,exportDigest,{call,read=DEFAULT_READ,signal}={}){
 validateRecord(record);require(HASH.test(exportDigest),'Shadow export digest');
 const {owner,pdfKey}=record,scan=await scanBook(record,read,signal),meta=scan.meta;
 if(!meta)return scan.row; // native final root independently checks absence
 const b=await openShadow(call,owner,exportDigest,signal);
 try{
  const m=await startShadowCopy(call,b,meta);
  await copyShadowPages(call,b,m,meta,pdfKey,read,signal);
  verifyShadowFinal(await call('libraryTranscript2Meta',b.request),meta);
  return scan.row;
 }finally{require(await exactCall(call,'libraryTranscript2Close',...b.fixed)===true,'Shadow close unconfirmed');}
}
