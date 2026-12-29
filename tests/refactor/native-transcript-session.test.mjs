import test from 'node:test';
import assert from 'node:assert/strict';
import {createTranscriptSession,readBoundedWindows} from '../../prototype/native-transcript-session.mjs';
const ids=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333'];
const owner={entry:ids[0],incarnation:ids[1],media:ids[2],sha:'a'.repeat(64),size:64*1024*1024,pages:110,revision:5};
test('4MiB logical PDF request is exact eight 512KiB authenticated binary windows',async()=>{
 const requests=[],offset=owner.size-4*1024*1024,controller=new AbortController();
 const output=await readBoundedWindows({owner,handle:ids[0]},offset,4*1024*1024,controller.signal,async r=>{
  requests.push(r);return new Uint8Array(r.count).fill(requests.length);
 });
 assert.equal(requests.length,8);
 for(let i=0;i<8;i++){
  const r=requests[i];assert.equal(r.purpose,'transcript');assert.equal(r.revision,5);assert.equal(r.handle,ids[0]);
  assert.equal(r.offset,offset+i*512*1024);assert.equal(r.count,512*1024);assert.equal(output[i*512*1024],i+1);
 }
});
test('wrong length, oversize, out-of-source and aborted source reads fail closed',async()=>{
 let reads=0;
 const b={owner,handle:ids[0]},f=async()=>{reads++;return new Uint8Array(1)};
 await assert.rejects(readBoundedWindows(b,0,2,undefined,f),/window length/);
 await assert.rejects(readBoundedWindows(b,0,4*1024*1024+1,undefined,f),/bounds/);
 await assert.rejects(readBoundedWindows(b,owner.size,1,undefined,f),/bounds/);
 const c=new AbortController();c.abort();
 await assert.rejects(readBoundedWindows(b,0,1,c.signal,f));
 assert.equal(reads,1);
});
test('cancel during first binary window denies further requests',async()=>{
 const c=new AbortController();let reads=0;
 await assert.rejects(readBoundedWindows({owner,handle:ids[0]},0,1024*1024,c.signal,async r=>{
  reads++;c.abort();return new Uint8Array(r.count);
 }));
 assert.equal(reads,1);
});
test('visual revision rebind requires fresh proof and preparation refuses stale owner',async()=>{
 let current={...owner},live=null;const ops=[];
 const session=createTranscriptSession({resolveOwner:()=>current,coordinate:fn=>fn(),readRange:async r=>new Uint8Array(r.count),secure:{
  async call(op,request,revision,entry,incarnation,media){
   ops.push([op,request,revision]);
   if(op==='libraryTranscript2Open'){
    assert.equal(live,null);live=request;
    return {request,status:'ready',handle:request,owner:{...current,entry,incarnation,media,revision}};
   }
   if(op==='libraryTranscript2Close'){assert.equal(request,live);live=null;return true;}
   assert.fail(op);
  }
 }});
 const f=await session.descriptor('book');
 await f.read(0,1);
 current={...current,revision:6};
 await f.read(1,1);
 assert.notEqual(ops[0][1],ops[2][1]);
 assert.deepEqual(ops.map(x=>[x[0],x[2]]),[['libraryTranscript2Open',5],['libraryTranscript2Close',5],['libraryTranscript2Open',6]]);
 f.lockPreparation();current={...current,revision:7};
 await assert.rejects(f.read(2,1),/Preparation revision changed/);
 await f.close();await f.close();assert.equal(live,null);
 await assert.rejects(f.read(0,1),/retired/);
});
test('changed source identity cannot rebind retired catalog owner',async()=>{
 let current={...owner},count=0;
 const session=createTranscriptSession({resolveOwner:()=>current,coordinate:fn=>fn(),readRange:async()=>{assert.fail('unexpected read')},secure:{
  async call(op,request){count++;return op==='libraryTranscript2Open'?{request,status:'ready',handle:request,owner:current}:true;}
 }});
 const f=await session.descriptor('book');
 current={...current,revision:6,incarnation:'44444444-4444-4444-8444-444444444444'};
 await assert.rejects(f.read(0,1),/source changed/);
 await f.close();assert.equal(count,2);
});
test('port close during native proof waits for late acquired descriptor cleanup',async()=>{
 let resolveOpen;let opened=new Promise(r=>resolveOpen=r),request,closedCount=0;
 const port=createTranscriptSession({resolveOwner:()=>owner,coordinate:fn=>fn(),readRange:async()=>assert.fail('read'),
  secure:{async call(op,id){if(op==='libraryTranscript2Open'){request=id;return opened;}if(op==='libraryTranscript2Close'){closedCount++;assert.equal(id,request);return true;}assert.fail(op);}}
 });
 const pending=port.descriptor('book');
 await new Promise(r=>setTimeout(r,0));assert.ok(request);
 const c=port.close();
 resolveOpen({request,status:'ready',handle:request,owner});
 await assert.rejects(pending,/closed/);
 await c;assert.equal(closedCount,1);assert.equal(port.active,null);
});
