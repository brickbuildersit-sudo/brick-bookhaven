import test from 'node:test';import assert from 'node:assert/strict';
import {createGiftRouter,CARD,REVEAL,REVEAL_ART} from '../gift-router.mjs';
import {readSegment} from '../apk-byte-stream.mjs';
const release=1000,origin='https://synthetic.invalid';
const path=(p,options={})=>new Request(origin+p,options);
test('worker router dispatch matrix preserves method, limiter, authority and v2 path shapes',async()=>{
 let sessionCalls=0,delegated=[],limitCalls=0,now=release-1,role=null,limiter='allow';
 const env={GIFT_LOGIN_LIMIT:{async limit(){limitCalls++;if(limiter==='throw')throw Error();return {success:limiter==='allow'}}}};
 const art='data:image/webp;base64,AA==';
 const router=createGiftRouter({handle:async req=>{delegated.push(new URL(req.url).pathname);return new Response('delegated')},available:()=>true,session:()=>{sessionCalls++;return role},config:()=>{throw Error('unexpected APK')},authorize:()=>{throw Error('unexpected auth')},deniedArt:{deniedSceneUrl:art,hatRestUrl:art,hatMotionUrl:'data:video/webm;base64,AA==',hatMotionMp4Url:'data:video/mp4;base64,AA=='},media:{[REVEAL_ART]:{data:new Uint8Array([1,2]),type:'image/webp'}},clock:()=>now,release,requireLimiter:true});
 const call=(p,opts={})=>router(path(p,opts),env);
 for(const p of ['/__bookhaven/catalog','/__bookhaven/pdf/legacy','/__bookhaven/v2/catalog','/__bookhaven/v2/file/'+('x'.repeat(512))])assert.equal(await(await call(p)).text(),'delegated');
 assert.equal(delegated.length,4);assert.equal(sessionCalls,0);
 for(const p of ['/__bookhaven/v2/file/','/__bookhaven/v2/file/'+('x'.repeat(513)),'/__bookhaven/v2/file/a/b','/assets/script.js'])assert.equal((await call(p)).status,404);
 assert.equal((await call('/index.html',{method:'HEAD'})).status,303);
 assert.equal((await call(REVEAL)).status,404);assert.equal((await call(CARD)).status,404);
 role='preview';assert.equal((await call(CARD)).status,404);
 const head=await call(REVEAL_ART,{method:'HEAD'});assert.equal(head.status,200);assert.equal(head.headers.get('Content-Length'),'2');assert.equal((await head.arrayBuffer()).byteLength,0);
 assert.equal((await call(REVEAL+'?x=1')).status,404);assert.equal((await call(REVEAL,{method:'POST'})).status,405);
 role='gift';assert.equal((await call(CARD)).status,404);now=release;assert.equal((await call(CARD)).status,200);
 assert.equal((await call(CARD+'?x=1')).status,404);assert.equal((await call(CARD,{method:'POST'})).status,405);
 limiter='deny';assert.equal((await call('/__bookhaven/login',{method:'POST'})).status,429);
 limiter='throw';assert.equal((await call('/__bookhaven/login',{method:'POST'})).status,503);
 limiter='allow';assert.equal((await call('/__bookhaven/login',{method:'POST'})).status,200);assert.equal(limitCalls,3);
});
test('APK segment validates headers/body, retries exactly the same slice and honors shared budget',async()=>{
 const endpoint='https://synthetic.invalid/apk',remaining={count:2};let calls=0;
 const args={endpoint,headers:{Authorization:'Bearer synthetic'},signal:new AbortController().signal,start:3,end:6,remaining,artifactSize:10,fetcher:async(url,init)=>{
  calls++;assert.equal(url,endpoint);assert.equal(init.headers.Range,'bytes=3-6');assert.equal(init.redirect,'manual');assert.equal(init.headers['Accept-Encoding'],'identity');
  const good={'Content-Type':'application/vnd.android.package-archive','Content-Range':'bytes 3-6/10','Content-Length':'4'};
  if(calls===1)return new Response(new Uint8Array(4),{status:206,headers:{...good,'Content-Encoding':'gzip'}});
  if(calls===2)return new Response(new Uint8Array(3),{status:206,headers:good});
  return new Response(new Uint8Array([1,2,3,4]),{status:206,headers:good});
 }};
 assert.deepEqual(await readSegment(args),new Uint8Array([1,2,3,4]));assert.equal(calls,3);assert.equal(remaining.count,0);
 await assert.rejects(readSegment({...args,fetcher:async()=>{calls++;return new Response(null,{status:302,headers:{Location:'https://other.invalid'}})}}));assert.equal(calls,4);
 const abort=new AbortController();abort.abort();const budget={count:8};await assert.rejects(readSegment({...args,signal:abort.signal,remaining:budget,fetcher:async()=>{throw Error('cancelled')}}));assert.equal(budget.count,8);
});
