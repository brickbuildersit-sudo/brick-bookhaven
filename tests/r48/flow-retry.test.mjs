import test from 'node:test';
import assert from 'node:assert/strict';

const valid=file=>({w:10,h:10,count:1,cols:1,fps:24,anchor:[5,10],contentHeight:10,displayHeight:10,file});
const manifest={schema:1,clips:{
 transient:valid('transient.webp'),persistent:valid('persistent.webp'),
 wrongDimensions:valid('wrong.webp'),invalid:{...valid('invalid.webp'),w:0}
}};
const fetchOriginal=globalThis.fetch, imageOriginal=globalThis.Image;
const counts=new Map();
globalThis.fetch=async()=>({ok:true,json:async()=>manifest});
globalThis.Image=class {
 set src(url){
  if(!url)return;
  const file=String(url).split('/').pop(),count=(counts.get(file)||0)+1;
  counts.set(file,count);
  queueMicrotask(()=>{
   if(file==='persistent.webp'||(file==='transient.webp'&&count===1)){this.onerror();return;}
   this.naturalWidth=file==='wrong.webp'?9:10;this.naturalHeight=10;this.onload();
  });
 }
};
const flow=await import('../../prototype/flow-motion.mjs');
globalThis.fetch=fetchOriginal;
test('one deliberate re-preload recovers a transient decode failure; no automatic retry',async()=>{
 const first=flow.preloadClip('transient');assert.equal(flow.preloadClip('transient'),first);
 assert.equal(await first,false);assert.equal(counts.get('transient.webp'),1);
 assert.equal(flow.hasClip('transient'),true);assert.equal(flow.motionStatus().loadFailures.transient,1);
 const retry=flow.preloadClip('transient');assert.equal(flow.preloadClip('transient'),retry);
 assert.equal(await retry,true);assert.equal(flow.isClipReady('transient'),true);
 assert.equal(counts.get('transient.webp'),2);assert.equal(flow.motionStatus().loadFailures.transient,undefined);
 assert.equal(flow.motionStatus().errors.transient,undefined);
});
test('two consecutive decode failures block further loads',async()=>{
 assert.equal(await flow.preloadClip('persistent'),false);
 assert.equal(await flow.preloadClip('persistent'),false);
 assert.equal(flow.hasClip('persistent'),false);
 assert.equal(await flow.preloadClip('persistent'),false);assert.equal(counts.get('persistent.webp'),2);
});
test('manifest and atlas geometry errors are permanent and fail closed',async()=>{
 assert.equal(flow.hasClip('invalid'),false);assert.equal(await flow.preloadClip('invalid'),false);
 assert.equal(counts.has('invalid.webp'),false);
 assert.equal(await flow.preloadClip('wrongDimensions'),false);assert.equal(flow.hasClip('wrongDimensions'),false);
 assert.equal(await flow.preloadClip('wrongDimensions'),false);assert.equal(counts.get('wrong.webp'),1);
});
test.after(()=>{globalThis.Image=imageOriginal});
