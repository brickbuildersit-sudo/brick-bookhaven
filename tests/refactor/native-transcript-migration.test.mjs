import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {scanBrowserTranscripts,copyBrowserTranscript,transcriptMigrationHash} from '../../prototype/native-transcript-migration.mjs';
const id=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111';
const record=n=>({owner:{entry:id(n),incarnation:id(n+10),media:id(n+20),sha:'a'.repeat(64),size:50000,revision:3},pdfKey:id(n+30)});
function page(n,kind='native'){
 const para='Page '+n;
 return {version:1,format:'pdf',sourcePage:n,language:'es',extraction:kind,ocrConfidence:kind==='ocr'?70:null,ocrRegions:kind==='ocr'?1:0,
  blocks:[{id:'p'+n+'-b0',kind:'paragraph',text:para,sourcePage:n,chapter:null,offset:0,sourceRef:null}],chapters:[],length:para.length+2};
}
const docs=[page(1),page(2,'ocr')],r=record(1),missing=record(2);
const meta={schema:2,total:2,size:r.owner.size,done:2,language:'es',detectedLanguage:'es',textPages:[1,2],ocrPages:[2],emptyPages:0,charCount:16,ocrAttemptedPages:1,ocrLowConfidencePages:1,status:'ready'};
const read={meta:async key=>key===r.pdfKey?meta:null,page:async(key,n)=>{assert.equal(key,r.pdfKey);return docs[n-1]}};
function independentHash(...parts){const h=createHash('sha256');for(const p of parts){const b=Buffer.from(String(p),'utf8'),size=Buffer.alloc(4);size.writeUInt32BE(b.length);h.update(size).update(b);}return h.digest('hex')}
test('root independent length-prefix oracle, exact pages and all PDF identity including absent',async()=>{
 const root=await scanBrowserTranscripts([missing,r],{read});
 const prefix=rec=>independentHash(rec.owner.entry,rec.owner.incarnation,rec.owner.media,rec.owner.sha,rec.owner.size);
 let first=independentHash(prefix(r),'present',2,2,'es','es',2,16,1,1,1);
 for(let i=0;i<2;i++)first=independentHash(first,i+1,createHash('sha256').update(JSON.stringify(docs[i])).digest('hex'));
 const expected=independentHash(independentHash(independentHash('bookhaven-shadow-transcripts-v1'),first),independentHash(prefix(missing),'absent'));
 assert.equal(root,expected);assert.equal(await transcriptMigrationHash('é',1),independentHash('é',1));
 assert.notEqual(root,await scanBrowserTranscripts([r],{read}));
 const altered={...r,owner:{...r.owner,sha:'b'.repeat(64)}};
 assert.notEqual(root,await scanBrowserTranscripts([altered,missing],{read}));
});
test('refuse unsupported legacy schema, duplicate owner, missing/wrong physical page, wrong metadata',async()=>{
 await assert.rejects(scanBrowserTranscripts([r,r],{read}),/Duplicate/);
 for(const variant of [{...read,meta:async()=>({...meta,schema:1})},{...read,page:async()=>null},{...read,page:async()=>page(3)},{...read,meta:async()=>({...meta,ocrPages:[]})}]){
  await assert.rejects(scanBrowserTranscripts([r],{read:variant}));
 }
});
test('copy exact source pages with typed bounded chunks and replay durable seals',async()=>{
 const state={done:0,epoch:1,stage:null,rows:new Map(),language:'es',detectedLanguage:''};let handle,request,closes=0,opens=0;
 const current=()=>({status:state.done===2?'ready':'paused',total:2,size:r.owner.size,done:state.done,epoch:state.epoch,
  language:state.language,detectedLanguage:state.detectedLanguage,charCount:state.done*8,textCount:state.done,ocrCount:state.done===2?1:0,
  ocrAttemptedPages:state.done===2?1:0,ocrLowConfidencePages:state.done===2?1:0,receipt:state.rows.get(state.done)?.receipt||'',incomplete:!!state.stage});
 const call=async(op,...a)=>{
  switch(op){
   case 'libraryTranscriptMigrationOpen':request=a[0];handle=request;opens++;assert.equal(a[5],'f'.repeat(64));return{request,handle,status:'ready',owner:{...r.owner,pages:2}};
   case 'libraryTranscript2Close':assert.equal(a[0],handle);closes++;handle=null;return true;
   case 'libraryTranscript2Meta':return opens===1&&state.done===0&&!state.stage&&!state.initialized?{...current(),status:'absent'}:current();
   case 'libraryTranscript2Start':state.initialized=true;return current();
   case 'libraryTranscript2Begin':{
    const [,epoch,p,total,hash]=a;assert.equal(epoch,state.epoch);
    if(state.rows.has(p)){assert.equal(state.rows.get(p).digest,hash);return{receipt:state.rows.get(p).receipt};}
    assert.equal(p,state.done+1);state.stage={p,total,hash,parts:[],token:id(99)};return{token:state.stage.token,next:0};
   }
   case 'libraryTranscript2Push':{
    const [,,token,i,data,hash]=a;assert.equal(token,state.stage.token);assert.equal(i,state.stage.parts.length);
    const part=Buffer.from(data,'base64');assert.ok(part.length<=11000);assert.equal(createHash('sha256').update(part).digest('hex'),hash);state.stage.parts.push(part);return i+1;
   }
   case 'libraryTranscript2Seal':{
    const [,,token,detected]=a,s=state.stage;assert.equal(token,s.token);const raw=Buffer.concat(s.parts);
    assert.equal(raw.length,s.total);assert.equal(createHash('sha256').update(raw).digest('hex'),s.hash);
    assert.equal(raw.toString(),JSON.stringify(docs[s.p-1]));const receipt=String(s.p).repeat(64);
    state.rows.set(s.p,{digest:s.hash,receipt});state.done++;state.detectedLanguage=detected;state.stage=null;return{page:s.p,bytes:s.total,digest:s.hash,receipt};
   }
   default:assert.fail(op);
  }
 };
 const known=(await scanBrowserTranscripts([r],{read}));assert.ok(known);
 const row1=await copyBrowserTranscript(r,'f'.repeat(64),{call,read});
 const row2=await copyBrowserTranscript(r,'f'.repeat(64),{call,read});
 assert.equal(row1,row2);assert.equal(state.rows.size,2);assert.equal(closes,2);
});
test('finished historical text-only schema1 canonicalizes only known native fields',async()=>{
 const historical=page(1);delete historical.extraction;delete historical.ocrConfidence;delete historical.ocrRegions;
 const first={...meta,total:1,done:1,textPages:[1],ocrPages:[],charCount:8,ocrAttemptedPages:0,ocrLowConfidencePages:0};
 const v2={meta:async()=>first,page:async()=>page(1)};
 const v1={meta:async()=>({...first,schema:1,ocrPages:undefined,ocrAttemptedPages:undefined,ocrLowConfidencePages:undefined}),page:async()=>historical};
 assert.equal(await scanBrowserTranscripts([r],{read:v1}),await scanBrowserTranscripts([r],{read:v2}));
 await assert.rejects(scanBrowserTranscripts([r],{read:{...v1,meta:async()=>({...first,schema:1,status:'needs-ocr',emptyPages:1})}}),/Unsupported legacy/);
});
