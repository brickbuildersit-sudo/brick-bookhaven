import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {createGraphicDocumentSession}=await import(pathToFileURL(process.env.BH_TRANSCRIPT_STAGE+'/assets/prototype/graphic-document-session.mjs'));
const identity={entry:'10000000-0000-4000-8000-000000000001',incarnation:'10000000-0000-4000-8000-000000000002',media:'10000000-0000-4000-8000-000000000003',sha:'a'.repeat(64),size:32768,pages:4,revision:1};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
function make({states=[],prep,acquire,closeFailure=-1}={}){
 const events=[],leases=[];let n=0,opened=0,prepared=0;
 function lease(index,options={}){
  let closed=false;
  const x={size:identity.size,preparationSupported:true,owner:{...identity,revision:index,...options.owner},get closed(){return closed},
   async read(){assert(!closed,'retired lease read');return Uint8Array.of(1)},
   async close(){if(closed)return;if(index===closeFailure){events.push('close-failed-'+index);throw Error('close denied');}closed=true;events.push('close'+index)},...options};
  leases.push(x);return x;
 }
 const ports={getComic:async()=>[],async getPdf(){const i=++n;events.push('get'+i);return acquire?await acquire(i,lease):lease(i,states[i-1]||{})},
  async openPdf(file){opened++;assert(!file.closed);await file.read(0,1);events.push('open'+n);return {task:{promise:Promise.resolve({numPages:4})},dispose:()=>file.close()}},
  getPreparation:async()=>({status:'paused',done:1}),
  async prepare(key,file,opts){prepared++;assert(!file.closed);await file.read(0,1);events.push('prepare'+n);return prep?prep(file,opts):{status:'ready',done:4,total:4}}};
 const session=createGraphicDocumentSession({pdfKey:'fixed',ports,hooks:{onLock:v=>events.push('lock'+v),onReopen:()=>events.push('reopen'),onError:()=>events.push('error'),onReopenError:()=>events.push('reopen-error')}});
 return {session,leases,events,get counts(){return {n,opened,prepared}}};
}
test('three distinct verified range leases: visual→prepare→reopen, each closed once',async()=>{
 const f=make();assert.equal(await f.session.open(),true);assert.equal(f.session.view.available,true);assert.equal(await f.session.prepare(),true);
 assert.deepEqual(f.counts,{n:3,opened:2,prepared:1});assert.deepEqual(f.events,['get1','open1','locktrue','close1','get2','prepare2','close2','get3','open3','reopen','lockfalse']);
 assert(f.leases[0].closed&&f.leases[1].closed&&!f.leases[2].closed);f.session.destroy();assert(f.leases[2].closed);
});
test('unsupported range remains visual only',async()=>{
 const f=make({states:[{preparationSupported:false}]});await f.session.open();assert(!f.session.view.available);assert.equal(await f.session.prepare(),false);assert.equal(f.counts.prepared,0);f.session.destroy();
});
test('typed owner source mismatch denied before prepare; wrong lease closed',async()=>{
 const f=make({states:[{}, {owner:{...identity,revision:2,sha:'b'.repeat(64)}}]});
 await f.session.open();await f.session.prepare();assert.equal(f.counts.prepared,0);assert(f.leases[1].closed);assert(f.events.includes('error'));f.session.destroy();
});
test('fresh owner lower revision denied and never read',async()=>{
 const f=make({states:[{}, {owner:{...identity,revision:0}}]});await f.session.open();await f.session.prepare();assert.equal(f.counts.prepared,0);assert(f.leases[1].closed);assert(f.events.includes('error'));f.session.destroy();
});
test('pause while acquisition pending closes acquired preparation lease and reopens fresh',async()=>{
 const gate=deferred(),reached=deferred();
 const f=make({acquire:async(i,lease)=>{if(i===2){reached.resolve();await gate.promise;}return lease(i)}});
 await f.session.open();const pending=f.session.prepare();await reached.promise;f.session.pause();gate.resolve();
 assert.equal(await pending,false);assert.equal(f.counts.prepared,0);assert(f.leases[1].closed);assert.equal(f.counts.opened,2);f.session.destroy();
});
test('destroy while preparation lease pending closes late acquisition, no reopen',async()=>{
 const gate=deferred(),reached=deferred();const f=make({acquire:async(i,lease)=>{if(i===2){reached.resolve();await gate.promise;}return lease(i)}});
 await f.session.open();const pending=f.session.prepare();await reached.promise;f.session.destroy();gate.resolve();
 assert.equal(await pending,false);assert.equal(f.counts.prepared,0);assert.equal(f.counts.n,2);assert(f.leases[1].closed);
});
test('visual close failure denies fresh preparation and reopen',async()=>{
 const f=make({closeFailure:1});await f.session.open();assert.equal(await f.session.prepare(),false);assert.equal(f.counts.n,1);assert.equal(f.counts.prepared,0);assert(f.events.includes('lockfalse'));f.session.destroy();
});
test('preparation close failure denies reopen; no second lease overlaps',async()=>{
 const f=make({closeFailure:2});await f.session.open();assert.equal(await f.session.prepare(),false);assert.equal(f.counts.n,2);assert.equal(f.counts.opened,1);assert(f.events.includes('reopen-error'));assert(f.events.includes('lockfalse'));f.session.destroy();
});
test('destroy while initial getPdf pending closes late source',async()=>{
 const gate=deferred(),reached=deferred();const f=make({acquire:async(i,lease)=>{reached.resolve();await gate.promise;return lease(i)}});
 const pending=f.session.open();await reached.promise;f.session.destroy();gate.resolve();assert.equal(await pending,false);assert(f.leases[0].closed);assert.equal(f.counts.opened,0);
});

test('native physical page proof mismatch rejects visual document',async()=>{
 const f=make({states:[{owner:{...identity,pages:3}}]});
 await assert.rejects(f.session.open(),/Physical PDF page count mismatch/);assert(f.leases[0].closed);assert.equal(f.counts.prepared,0);f.session.destroy();
});
test('preparation cursor must preserve exact physical count',async()=>{
 const f=make({prep:async()=>({status:'ready',done:2,total:2})});await f.session.open();await f.session.prepare();
 assert(f.events.includes('error'));assert.equal(f.session.view.preparation.done,1);assert(f.leases[1].closed);f.session.destroy();
});
test('reopen rejects foreign source owner rather than rendering replacement',async()=>{
 const f=make({states:[{},{},{owner:{...identity,revision:3,media:'10000000-0000-4000-8000-000000000099'}}]});await f.session.open();await f.session.prepare();
 assert.equal(f.counts.opened,1);assert(f.events.includes('reopen-error'));assert(f.leases[2].closed);f.session.destroy();
});
