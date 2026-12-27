// Synthetic original fixture authority. This is a MOCK of native typed transport,
// not SQLite, Android WebView, or proof of physical durability.
import {createHash,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const hash=b=>createHash('sha256').update(b).digest('hex'),clone=structuredClone;
export function makeFixtures(){
 const fixtures=new Map();
 function pdf(label){
  const streams=[1,2].map(n=>{const s=Buffer.from(`BT /F1 18 Tf 72 700 Td (${label} synthetic page ${n}) Tj ET`);return `<< /Length ${s.length} >>\nstream\n${s}\nendstream`;});
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',...streams,`<< /Title (${label} PDF fixture) >>`];
  let body='%PDF-1.4\n';const offsets=[];objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(body));body+=`${i+1} 0 obj\n${o}\nendobj\n`;});const x=Buffer.byteLength(body);
  return Buffer.from(body+`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('')+`trailer\n<< /Size ${objects.length+1} /Root 1 0 R /Info 8 0 R >>\nstartxref\n${x}\n%%EOF\n`);
 }
 for(const name of ['legacy','new']){
  const text=name==='legacy'?'Legacy synthetic text. Reading proof for the native library.\nSecond paragraph.':Array.from({length:18},(_,i)=>`Párrafo ${i+1}. `+'La luz ilumina el rincón de lectura. Un personaje descubre una página y continúa su camino. '.repeat(6)).join('\n\n');
  for(const [kind,bytes] of [['txt',Buffer.from(text)],['pdf',pdf(name)]]){const key=`${name}.${kind}`;fixtures.set(key,{name:key,kind,bytes,hash:hash(bytes),size:bytes.length});}
 }
 return fixtures;
}
export function makeMockAuthority(fixtures=makeFixtures()){
 let state={mode:'EMPTY',revision:0,digest:null,pending:0,books:[]};let failpoint=null,pendingOp=null;const sourceTickets=new Map(),reads=new Map(),bytes=new Map(),log=[];const sessions=new Map(),receipts=new Map(),originalOverride=new Set();
 const get=()=>clone(state);
 const require=(v,msg)=>{if(!v)throw Error(msg);};
 function row(record,f,page,reader={}){require(record.contentHash===f.hash&&record.format===f.kind,'Source fingerprint mismatch');return {record:clone(record),hash:f.hash,size:f.size,page,reader:clone(reader)};}
 function revision(rev){require(rev===state.revision&&state.mode==='ACTIVE','STALE_REVISION');if(failpoint==='quota'){failpoint=null;throw Error('QUOTA');}}
 function entry(id,inc){const v=state.books.find(x=>x.record.entryId===id&&x.record.incarnation===inc);require(v,'STALE_ENTRY');return v;}
 function write(op,fn){const next=clone(state);fn(next);state={...next,revision:next.revision+(op==='libraryImport'?2:1)};log.push({op,revision:state.revision});if(failpoint==='afterCommit'){failpoint=null;throw Error('ACK_LOST');}return get();}
 function invoke(op,args,nav){
  if(op==='librarySnapshot'){
   const result=get();if(failpoint==='tamperActiveSnapshot'||failpoint==='tamperMoveSnapshot'){failpoint=null;result.books[0].record.title='Altered by test';result.books[0].record.collectionPathOverride=[{id:'tampered',title:'Altered'}];}return result;
  }
  if(op==='libraryFixture'){const f=fixtures.get(args[0]);require(f,'UNLISTED_FIXTURE');require(sourceTickets.size<8,'TICKET_LIMIT');const token=randomUUID();sourceTickets.set(token,{f,nav});return {token,hash:f.hash,size:f.size,kind:f.kind};}
  if(op==='libraryReleaseFixture'){const t=sourceTickets.get(args[0]);if(t?.nav===nav)sourceTickets.delete(args[0]);return null;}
  if(op==='libraryShadow'){
   require(['EMPTY','SHADOW'].includes(state.mode)&&args[0].length===2,'SHADOW_STATE');
   require(new Set(args[0].map(r=>r.fixture)).size===2&&args[0].every(r=>['legacy.txt','legacy.pdf'].includes(r.fixture)&&r.size===fixtures.get(r.fixture)?.size),'SHADOW_FIXTURE');
   const ids=args[0].flatMap(r=>[r.record.entryId,r.record.incarnation,r.record.pdfKey||r.record.textKey]);require(new Set(ids).size===6,'SHADOW_IDENTITY');
   const rows=args[0].map(r=>row(r.record,fixtures.get(r.fixture),r.page,r.reader||{}));const digest=hash(Buffer.from(JSON.stringify(rows)));if(state.mode==='SHADOW')require(state.digest===digest,'SHADOW_DIGEST');else{state={mode:'SHADOW',revision:1,digest,pending:0,books:rows};for(const r of rows)if(Object.hasOwn(r.record,'collectionPathOverride'))originalOverride.add(r.record.entryId);}rows.forEach((r,i)=>bytes.set(r.record.pdfKey||r.record.textKey,fixtures.get(args[0][i].fixture)));if(failpoint==='shadowAfter'){failpoint=null;throw Error('SHADOW_ACK_LOST');}return {mode:'SHADOW',digest,count:rows.length};
  }
  if(op==='libraryActivate'){require(state.mode==='SHADOW'&&args[0]===state.digest,'MIGRATION_DIGEST');return write(op,n=>{n.mode='ACTIVE';});}
  if(op==='libraryRead'){revision(args[0]);const v=state.books.find(x=>x.record.entryId===args[1]&&x.record.incarnation===args[2]&&(x.record.pdfKey||x.record.textKey)===args[3]);require(v,'READ_ID');const token=randomUUID();reads.set(token,{nav,f:bytes.get(args[3])});return {token,size:v.size};}
  if(op==='libraryReaderDelta')return readerDelta(args);
  if(op==='libraryPendingImport'){
   require(args.length===1&&args[0]===state.revision&&state.pending===1&&pendingOp,'PENDING_QUERY');
   return clone(pendingOp.intent);
  }
  if(op==='libraryResumeImport')return importBook(args,nav,true);
  if(op==='libraryImport'&&args.length===5)return importBook(args,nav,false);
  revision(args[0]);
  if(op==='libraryImport'){
   const [rev,record,token,page]=args,t=sourceTickets.get(token);require(t?.nav===nav,'SOURCE_TICKET');sourceTickets.delete(token);const f=t.f;
   require(!state.books.some(x=>x.hash===f.hash||x.record.entryId===record.entryId||[x.record.pdfKey,x.record.textKey].includes(record.pdfKey||record.textKey)),'DUPLICATE');
   const v=row(record,f,page);bytes.set(record.pdfKey||record.textKey,f);return write(op,n=>n.books.push(v));
  }
  if(op==='libraryProgress'){const [,id,inc,page,reader]=args;entry(id,inc);require(Number.isSafeInteger(page)&&page>=0&&page<=1200&&reader&&Buffer.byteLength(JSON.stringify(reader))<=8192,'BAD_PROGRESS');return write(op,n=>{const v=n.books.find(x=>x.record.entryId===id);v.page=page;v.reader=clone(reader);});}
  if(op==='libraryMove'){const [,id,inc,path]=args;entry(id,inc);require(Array.isArray(path)&&path.length<=16,'BAD_COLLECTION');const projected={...entry(id,inc).record,collectionPathOverride:path};require(Buffer.byteLength(JSON.stringify(projected))<=8192,'PROJECTED_METADATA_BOUND');const result=write(op,n=>{const b=n.books.find(x=>x.record.entryId===id).record;if(path.length||originalOverride.has(id))b.collectionPathOverride=clone(path);else delete b.collectionPathOverride;});return {entryId:id,incarnation:inc,kind:'move',revision:result.revision};}
  throw Error('UNKNOWN_OP '+op);
 }
 function importBook(args,nav,resume){
  require(args.length===5,'IMPORT_ARITY');const [rev,record,token,page,opId]=args,t=sourceTickets.get(token);
  require(t?.nav===nav,'SOURCE_TICKET');sourceTickets.delete(token);require(/^[0-9a-f-]{36}$/.test(opId),'IMPORT_ID');
  const f=t.f,v=row(record,f,page),fingerprint=hash(Buffer.from(JSON.stringify({record,page,hash:f.hash,size:f.size})));
  if(resume)require(state.revision===rev+1&&state.pending===1&&pendingOp?.opId===opId&&pendingOp.fingerprint===fingerprint,'PENDING_MISMATCH');
  else{revision(rev);require(state.pending===0&&!state.books.some(x=>x.hash===f.hash||x.record.entryId===record.entryId||[x.record.pdfKey,x.record.textKey].includes(record.pdfKey||record.textKey)),'DUPLICATE');pendingOp={opId,fingerprint,intent:{version:1,opId,name:f.name,hash:f.hash,size:f.size,revision:rev,record:clone(record),page,prior:clone(state.books)}};state={...state,revision:rev+1,pending:1};}
  if(failpoint==='importReserved'){failpoint=null;throw Error('IMPORT_RESERVED');}
  bytes.set(record.pdfKey||record.textKey,f);
  return write('libraryImportCommit',n=>{n.books.push(v);n.pending=0;pendingOp=null;if(Object.hasOwn(v.record,'collectionPathOverride'))originalOverride.add(v.record.entryId);});
 }
 function readerDelta(args){
  require(args.length===7,'DELTA_ARITY');const [rev,id,inc,page,kind,value,opId]=args;
  require(/^[0-9a-f-]{36}$/.test(opId)&&['page','text','graphic'].includes(kind),'DELTA_SCHEMA');
  const fingerprint=hash(Buffer.from(JSON.stringify(args))),prior=receipts.get(opId);
  if(prior){require(prior.fingerprint===fingerprint,'OP_COLLISION');return clone(prior.receipt);}
  revision(rev);const old=entry(id,inc);require(Number.isSafeInteger(page)&&page>=0&&page<=1200,'BAD_PROGRESS');
  require(kind==='page'?value===null:!!value&&typeof value==='object'&&!Array.isArray(value),'BAD_DELTA');
  require(kind==='page'||kind==='text'&&old.record.format==='txt'||kind==='graphic'&&old.record.format==='pdf','DELTA_KIND');
  const reader=kind==='page'?old.reader:{...old.reader,[kind]:clone(value)};
  require(Buffer.byteLength(JSON.stringify(reader))<=8192,'BAD_PROGRESS');
  const receipt={opId,entryId:id,incarnation:inc,revision:rev+1,kind};
  write('libraryReaderDelta',n=>{const v=n.books.find(x=>x.record.entryId===id);v.page=page;v.reader=reader;receipts.set(opId,{fingerprint,receipt});});
  return clone(receipt);
 }
 async function request(r){
  require(r&&typeof r.nav==='string'&&Number.isSafeInteger(r.id)&&r.id>0&&Array.isArray(r.args),'BAD_MESSAGE');
  const previous=sessions.get(r.nav)||0;require(r.id>previous,'STALE_MESSAGE');sessions.set(r.nav,r.id);
  try{return {id:r.id,nav:r.nav,ok:true,value:await invoke(r.op,r.args,r.nav)};}
  catch(error){return {id:r.id,nav:r.nav,ok:false,error:String(error.message)};}
 }
 function range(token,range,nav){const v=reads.get(token);require(v&&v.nav===nav&&range==="bytes=0-"+(v.f.size-1),'BAD_RANGE');reads.delete(token);log.push({op:'range',hash:v.f.hash});return v.f;}
 return {request,range,fixtures,get,log,failNext:name=>{failpoint=name;},invoke,bytes};
}
export async function assertNegatives(){
 const m=makeMockAuthority(),nav=randomUUID(),id=randomUUID(),inc=randomUUID(),media=randomUUID();
 assert.throws(()=>m.invoke('libraryActivate',['bad'],nav),/MIGRATION/);
 assert.throws(()=>m.invoke('libraryFixture',['other.txt'],nav),/UNLISTED/);
 assert.throws(()=>m.range(id,'bytes=0-1',nav),/BAD_RANGE/);
 assert.throws(()=>m.invoke('libraryProgress',[1,id,id,1,{}],nav),/STALE/);
 const rows=['legacy.txt','legacy.pdf'].map((name,i)=>{const f=m.fixtures.get(name);return {fixture:name,size:f.size,page:i?2:0,record:{entryId:i?randomUUID():id,incarnation:i?randomUUID():inc,[i?'pdfKey':'textKey']:i?randomUUID():media,format:f.kind,contentHash:f.hash,title:name,warnings:Array(8).fill('x'.repeat(384))}};});
 assert.throws(()=>m.invoke('libraryShadow',[[]],nav),/SHADOW/);
 assert.throws(()=>m.invoke('libraryShadow',[[rows[0],rows[0]]],nav),/SHADOW/);
 const duplicateMedia=structuredClone(rows);duplicateMedia[1].record.pdfKey=media;
 assert.throws(()=>m.invoke('libraryShadow',[duplicateMedia],nav),/SHADOW_IDENTITY/);
 const alteredSize=structuredClone(rows);alteredSize[1].size++;
 assert.throws(()=>m.invoke('libraryShadow',[alteredSize],nav),/SHADOW_FIXTURE/);
 const shadow=m.invoke('libraryShadow',[rows],nav);assert.throws(()=>m.invoke('libraryActivate',['wrong'],nav),/MIGRATION/);m.invoke('libraryActivate',[shadow.digest],nav);
 const before=m.get();
 for(let i=0;i<8;i++){const token=m.invoke('libraryFixture',['legacy.txt'],nav).token;
  const duplicate={...rows[0].record,entryId:randomUUID(),incarnation:randomUUID(),textKey:randomUUID()};
  assert.throws(()=>m.invoke('libraryImport',[before.revision,duplicate,token,0,randomUUID()],nav),/DUPLICATE/);}
 const valid=m.invoke('libraryFixture',['new.txt'],nav);m.invoke('libraryReleaseFixture',[valid.token],nav);assert.deepEqual(m.get(),before);
 console.log('PASS mock empty/duplicate shadow, duplicate raw content with fresh identities, eight failed tickets followed by valid issue');
 assert.throws(()=>m.invoke('libraryRead',[before.revision,id,randomUUID(),media],nav),/READ_ID/);
 const largePath=Array.from({length:16},(_,i)=>({id:String(i).padStart(128,'x'),title:'界'.repeat(80)}));
 assert.throws(()=>m.invoke('libraryMove',[before.revision,id,inc,largePath],nav),/PROJECTED_METADATA_BOUND/);assert.deepEqual(m.get(),before);console.log('PASS near-cap move preflight leaves native state unchanged');
 const grant=m.invoke('libraryRead',[before.revision,id,inc,media],nav);assert.throws(()=>m.range(grant.token,`bytes=0-${grant.size-1}`,randomUUID()),/BAD_RANGE/);assert.equal(m.range(grant.token,`bytes=0-${grant.size-1}`,nav).hash,rows[0].record.contentHash);
 const exact=m.invoke('libraryRead',[before.revision,id,inc,media],nav);assert.equal(m.range(exact.token,`bytes=0-${exact.size-1}`,nav).hash,rows[0].record.contentHash);
 assert.throws(()=>m.invoke('libraryProgress',[before.revision,id,randomUUID(),1,{}],nav),/STALE_ENTRY/);
 m.failNext('quota');assert.throws(()=>m.invoke('libraryProgress',[before.revision,id,inc,1,{}],nav),/QUOTA/);assert.deepEqual(m.get(),before);
 m.failNext('afterCommit');assert.throws(()=>m.invoke('libraryProgress',[before.revision,id,inc,1,{text:{marks:[{block:'b1',offset:0}]}}],nav),/ACK_LOST/);assert.equal(m.get().books[0].page,1);assert.equal(m.get().books[0].reader.text.marks.length,1);
 assert.throws(()=>m.invoke('libraryProgress',[before.revision,id,inc,2,{}],nav),/STALE_REVISION/);assert.equal(m.get().books[0].reader.text.marks.length,1);
 assert.throws(()=>m.invoke('libraryProgress',[m.get().revision,id,inc,2,{text:{notes:[{text:'x'.repeat(8193)}]}}],nav),/BAD_PROGRESS/);
 const delta=[m.get().revision,id,inc,2,'text',{marks:[{block:'b1',offset:0}],notes:[{block:'b1',start:0,end:1,text:'note',created:1}]},randomUUID()];
 m.failNext('afterCommit');assert.throws(()=>m.invoke('libraryReaderDelta',delta,nav),/ACK_LOST/);const committed=m.get();
 const receipt=m.invoke('libraryReaderDelta',delta,nav);assert.equal(receipt.revision,committed.revision);assert.deepEqual(m.get(),committed);
 const collision=structuredClone(delta);collision[3]=3;assert.throws(()=>m.invoke('libraryReaderDelta',collision,nav),/OP_COLLISION/);
 assert.throws(()=>m.invoke('libraryReaderDelta',[committed.revision,id,inc,2,'graphic',{},randomUUID()],nav),/DELTA_KIND/);
 assert.throws(()=>m.invoke('libraryReaderDelta',[committed.revision,id,inc,2,'text',{notes:[{text:'x'.repeat(8193)}]},randomUUID()],nav),/BAD_PROGRESS/);
 const pageReceipt=m.invoke('libraryReaderDelta',[committed.revision,id,inc,3,'page',null,randomUUID()],nav);
 assert.equal(pageReceipt.revision,committed.revision+1);assert.deepEqual(m.get().books[0].reader,committed.books[0].reader);
 console.log('PASS mock typed receipt exact replay, collision, kind, bound, page-only metadata retention');
 const request={nav,id:1,op:'librarySnapshot',args:[]};assert((await m.request(request)).ok);await assert.rejects(m.request(request),/STALE_MESSAGE/);
 console.log('PASS mock negatives: digest, unlisted source, range ownership/one-use, stale revision/incarnation, quota, lost ACK exactly one, size and replay');
}