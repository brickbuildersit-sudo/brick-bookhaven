const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
 const root=path.resolve('.'),vendor=process.env.BOOKHAVEN_TEST_VENDOR||path.join(root,'prototype/vendor'),sp=(await import('@sparticuz/chromium')).default;
 const browser=await chromium.launch({executablePath:process.env.BOOKHAVEN_LAB_CHROME||await sp.executablePath(),args:process.env.BOOKHAVEN_LAB_CHROME?[]:sp.args,headless:true});
 try{
  const ctx=await browser.newContext(),page=await ctx.newPage(),errors=[],outside=[],origin='https://bookhaven.test';page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin){outside.push(u.href);return route.abort();}
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Original cache QA</title>'});
   const rel=decodeURIComponent(u.pathname.slice(1)),name=rel.startsWith('prototype/vendor/')?path.join(vendor,rel.slice(17)):path.join(root,rel);
   try{return route.fulfill({contentType:rel.endsWith('.mjs')?'text/javascript':'application/octet-stream',body:await fs.readFile(name)});}catch{return route.fulfill({status:404,body:''});}
  });await page.goto(origin);
  const report=await page.evaluate(async()=>{
   const {zipSync,Inflate,strFromU8}=await import('/prototype/vendor/fflate/index.mjs');
   const {openComicZipIndex,decodeComicZipSource}=await import('/prototype/comic-library.mjs');const {openZipRanges}=await import('/prototype/zip-range-reader.mjs');
   const files={};for(let n=12;n>=1;n--){const c=document.createElement('canvas');c.width=201+n;c.height=302+n;const g=c.getContext('2d');g.fillStyle='hsl('+n*18+' 55% 35%)';g.fillRect(0,0,c.width,c.height);g.fillStyle='white';g.fillText(String(n),20,20);files['p'+n+'.png']=[new Uint8Array(await (await new Promise(r=>c.toBlob(r))).arrayBuffer()),{level:0}];}
   files['ComicInfo.xml']=new TextEncoder().encode('<ComicInfo><Title>Original synthetic index</Title></ComicInfo>');const bytes=zipSync(files),results=[],stats=[];
   const source=(data=bytes)=>{const m={reads:0,bytes:0,max:0};stats.push(m);return {size:data.length,async read(o,n,{signal}={}){if(signal?.aborted)throw signal.reason||Error('Cancelled');m.reads++;m.bytes+=n;m.max=Math.max(m.max,n);return data.slice(o,o+n);}};};
   const open=(s,c)=>openComicZipIndex(s,'fixture.cbz',{cache:c});
   const eager=await decodeComicZipSource(source(), "fixture.cbz");if(eager.pages.length!==12)throw Error("Eager fallback failed");
   const admitted=await open(source()),cache=structuredClone(admitted.cache),first=await admitted.getPage(0),last=await admitted.getPage(11);admitted.close();
   const initial=await open(source());const originalOpen={...stats.at(-1)};initial.close();
   const reopen=await open(source(),cache),cachedOpen={...stats.at(-1)};const pages=JSON.stringify(reopen.pages),pixels=[];
   for(const i of [0,11]){const p=await reopen.getPage(i);pixels.push([p.width,p.height,Array.from(new Uint8Array(await p.blob.arrayBuffer())).join(',')]);}
   if(pixels[0][2]!==Array.from(new Uint8Array(await first.blob.arrayBuffer())).join(',')||pixels[1][2]!==Array.from(new Uint8Array(await last.blob.arrayBuffer())).join(','))throw Error('Cached page changed');
   if(pages!==JSON.stringify(initial.pages))throw Error('Cached order/dimensions changed');reopen.close();
   async function reject(label,fn){try{await fn();throw Error('Accepted invalid '+label);}catch(e){if(e.message.startsWith('Accepted invalid'))throw e;results.push(label);}}
   for(const [label,mutate] of [['version',c=>c.version=2],['digest',c=>c.directoryDigest='0'.repeat(64)],['count',c=>c.dimensions.pop()],['shape',c=>c.extra=true],['pixels',c=>c.dimensions[0]=[100000,100000]]]){const c=structuredClone(cache);mutate(c);await reject(label,()=>open(source(),c));}
   const wrong=structuredClone(cache);wrong.dimensions[0][0]++;const wrongHandle=await open(source(),wrong);await reject('wrong-but-bounded-dimension',()=>wrongHandle.getPage(0));wrongHandle.close();
   const archive=await openZipRanges(source(),{Inflate,decodeName:strFromU8});const changed=bytes.slice();changed[archive.entries.find(e=>e.name==='p1.png').start+40]^=1;
   const corrupt=await open(source(changed),cache);await reject('corrupt page CRC',()=>corrupt.getPage(0));corrupt.close();
   const cancelHandle=await open(source(),cache),abort=new AbortController();abort.abort();await reject('cancelled page',()=>cancelHandle.getPage(0,{signal:abort.signal}));cancelHandle.close();
   const centralFields=archive.entries.map(e=>[e.name,e.flags,e.method,e.crc,e.compressed,e.expanded,e.local]);
   const centralDigest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([2,bytes.length,centralFields]))))).map(n=>n.toString(16).padStart(2,'0')).join('');
   const witness={directoryDigest:cache.directoryDigest,centralDigest};
   const deferred=(src,c=cache,w=witness)=>openComicZipIndex(src,'fixture.cbz',{cache:c,verifiedSourceWitness:w});
   const fast=await deferred(source()),deferredOpen={...stats.at(-1)};
   for(const [i,original] of [[0,first],[11,last]]){const p=await fast.getPage(i);if(JSON.stringify(Array.from(new Uint8Array(await p.blob.arrayBuffer())))!==JSON.stringify(Array.from(new Uint8Array(await original.blob.arrayBuffer()))))throw Error('Deferred page changed');}
   fast.close();await reject('deferred-central-mismatch',()=>deferred(source(),cache,{...witness,centralDigest:'0'.repeat(64)}));
   await reject('deferred-full-index-mismatch',()=>deferred(source(),cache,{...witness,directoryDigest:'0'.repeat(64)}));
   const localChanged=bytes.slice();localChanged[archive.entries.find(e=>e.name==='p1.png').local]^=1;
   const localBad=await deferred(source(localChanged));await reject('deferred-local-header',()=>localBad.getPage(0));localBad.close();
   const dataBad=await deferred(source(changed));await reject('deferred-CRC',()=>dataBad.getPage(0));dataBad.close();
   const abortFast=await deferred(source());await reject('deferred-cancel',()=>abortFast.getPage(0,{signal:abort.signal}));abortFast.close();
   const rebuilt=await open(source());if(JSON.stringify(rebuilt.cache)!==JSON.stringify(cache))throw Error('Rebuilt witness changed');rebuilt.close();
   // Explicit bounded coalescing: real stored/DEFLATE entries, local extra,
   // large-window fallback, byte corruption and cancellation during the read.
   const small=Uint8Array.from({length:80000},(_,i)=>i%251),large=Uint8Array.from({length:4194304+513},(_,i)=>i%251);
   const packed=zipSync({'small.bin':[small,{level:0,extra:{257:Uint8Array.of(1,2,3,4)}}],'compressed.bin':[small,{level:6}],'large.bin':[large,{level:0}]});
   const zipped=await openZipRanges(source(packed),{Inflate,decodeName:strFromU8,deferHeaders:true});
   const windowCases=[];
   for(const [name,expected,reads] of [['small.bin',small,1],['compressed.bin',small,1],['large.bin',large,3]]){
    const e=zipped.entries.find(e=>e.name===name),m=stats.at(-1),before=m.reads;
    const decoded=await zipped.readEntry(e);if(decoded.length!==expected.length||decoded.some((b,i)=>b!==expected[i]))throw Error('coalesced payload changed');
    if(m.reads-before!==reads)throw Error('Unexpected bounded window count '+name+' '+(m.reads-before));
    windowCases.push([name,m.reads-before]);
   }
   const disallowed=packed.slice(),smallEntry=zipped.entries.find(e=>e.name==='small.bin');disallowed[smallEntry.local+30]^=1;
   const tampered=await openZipRanges(source(disallowed),{Inflate,decodeName:strFromU8,deferHeaders:true});await reject('coalesced-local-name',()=>tampered.readEntry(tampered.entries[0]));
   const interrupted=new AbortController();let during=false;const interruptedSource={size:packed.length,async read(o,n){if(during)interrupted.abort();return packed.slice(o,o+n);}};
   const interruptedArchive=await openZipRanges(interruptedSource,{Inflate,decodeName:strFromU8,deferHeaders:true});during=true;
   await reject('coalesced-cancel-during-window',()=>interruptedArchive.readEntry(interruptedArchive.entries[0],{signal:interrupted.signal}));
   return {originalOpen,cachedOpen,deferredOpen,pages:cache.dimensions.length,negatives:results,windowCases,indexBytes:JSON.stringify(cache).length,max:Math.max(...stats.map(s=>s.max))};
  });assert.equal(report.negatives.length,15);assert.equal(report.pages,12);assert(report.cachedOpen.bytes<report.originalOpen.bytes);assert(report.deferredOpen.reads<=report.cachedOpen.reads);assert(report.max<=4*1024*1024);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);console.log(JSON.stringify({status:'PASS verified metadata cache; headers/CRC/dimensions rechecked, synthetic browser',...report}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
