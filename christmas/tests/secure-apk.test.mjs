import test from 'node:test';
import assert from 'node:assert/strict';
import {serveGiftApk,APK_PATH,APK_NAME,APK_SIZE,APK_SHA256} from '../secure-apk.mjs';
const release=Date.parse('2026-12-25T03:00:00Z'),origin='https://fixture.invalid',folder='synthetic_root',id='synthetic_apk',mime='application/vnd.android.package-archive';
const file={id,name:APK_NAME,mimeType:mime,parents:[folder],trashed:false,size:String(APK_SIZE),sha256Checksum:APK_SHA256,capabilities:{canDownload:true}};
const request=(path=APK_PATH,opts={})=>new Request(origin+path,opts);
function fixtures(changes={}){
 let calls=[];
 const cfg={role:'gift',release,now:release,env:{},config:()=>({folder}),authorize:async()=>{calls.push('token');return 'fixture-only'},fetcher:async(url,init)=>{
  calls.push(new URL(url).pathname+new URL(url).search);
  const u=new URL(url);
  if(u.pathname.endsWith('/'+folder))return Response.json({id:folder,name:'Massiel',trashed:false,mimeType:'application/vnd.google-apps.folder',...changes.root});
  if(u.pathname.endsWith('/files'))return Response.json({files:[{...file,...changes.file}],...changes.list});
  if(u.pathname.endsWith('/'+id)&&u.searchParams.get('alt')==='media'){
   const range=init.headers.Range;assert.equal(init.headers.Authorization,'Bearer fixture-only');
   if(range){assert.equal(range,'bytes=0-3');return new Response(Uint8Array.from([80,75,3,4]),{status:206,headers:{'content-type':mime,'content-range':'bytes 0-3/'+APK_SIZE,'content-length':'4',...changes.media}})}
   // Full download emits synthetic bytes in small chunks; no need to read the full fixture.
   return new Response(new ReadableStream({pull(c){c.enqueue(new Uint8Array(4096))}}),{headers:{'content-type':mime,'content-length':String(APK_SIZE),...changes.media}});
  }
  throw Error('unexpected endpoint');
 },...changes.cfg};
 return {cfg,calls};
}
test('anonymous, preview, pre-release, incorrect route and query never touch Google',async()=>{for(const [p,c] of [[APK_PATH,{role:null}],[APK_PATH,{role:'preview'}],[APK_PATH,{now:release-1}],[APK_PATH+'?id=other',{}]]){const f=fixtures({cfg:c});const r=await serveGiftApk(request(p),f.cfg);assert.equal(r.status,404);assert.deepEqual(f.calls,[])}assert.equal(await serveGiftApk(request('/other'),fixtures().cfg),null)});
test('HEAD checks exact metadata and returns private attachment without downloading media',async()=>{const {cfg,calls}=fixtures();const r=await serveGiftApk(request(APK_PATH,{method:'HEAD'}),cfg);assert.equal(r.status,200);assert.equal(r.headers.get('content-length'),String(APK_SIZE));assert.equal(r.headers.get('content-disposition'),'attachment; filename="BookHaven.apk"');assert.equal(r.headers.get('cache-control'),'private, no-store, max-age=0');assert.equal(calls.length,3);assert.equal(r.body,null)});
test('Range passes only the correct four bytes, no Google IDs or token in output',async()=>{const {cfg,calls}=fixtures();const r=await serveGiftApk(request(APK_PATH,{headers:{Range:'bytes=0-3'}}),cfg);assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),'bytes 0-3/'+APK_SIZE);assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],[80,75,3,4]);assert.equal(calls.length,4);assert.doesNotMatch(JSON.stringify([...r.headers]),/fixture|synthetic/)});
test('bad parent, digest, download permission, duplicate file, wrong root fail closed',async()=>{for(const changes of [{file:{parents:['other']}},{file:{sha256Checksum:'abcd'}},{file:{capabilities:{canDownload:false}}},{list:{files:[file,file]}},{root:{name:'Other'}}]){const f=fixtures(changes);const r=await serveGiftApk(request(),f.cfg);assert.equal(r.status,404);assert.ok(f.calls.length<=3)}});
test('wrong media length and malformed range fail, full streaming does not buffer',async()=>{const f=fixtures({media:{'content-length':'7'}});assert.equal((await serveGiftApk(request(),f.cfg)).status,502);const g=fixtures();assert.equal((await serveGiftApk(request(APK_PATH,{headers:{Range:'bytes=0-1,4-5'}}),g.cfg)).status,416);assert.deepEqual(g.calls,[]);const h=fixtures();const r=await serveGiftApk(request(),h.cfg);assert.equal(r.status,200);const reader=r.body.getReader();assert.equal((await reader.read()).value.byteLength,4096);await reader.cancel()});

test('R40 exact pinned release rejects previous R32 hash and size',async()=>{const f=fixtures({file:{size:'96933986',sha256Checksum:'f6758b3a9d3a2e2c049b33186451a86ee6914e5ca86d79cb197100f76bcb49a8'}});assert.equal((await serveGiftApk(request(),f.cfg)).status,404);assert.equal(APK_SIZE,107672627);assert.equal(APK_SHA256,'15139460c1e1625ccbd062c20107556abb31253df570aead031edeeb22f0c59e')});
