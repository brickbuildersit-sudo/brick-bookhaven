const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {createReadStream}=require('node:fs');
const [fixture,vendor,baselinePath,report]=process.argv.slice(2);const origin='https://bookhaven-range.test';
const root=path.resolve('.'),pin='a9e71689f1fc509a7d72d566a0fc0959872f75ac9dad3b60bb0ab9bca366fe8e';
const sha=async file=>{const h=crypto.createHash('sha256');for await(const c of createReadStream(file))h.update(c);return h.digest('hex')};
const percentile=(a,p)=>[...a].sort((a,b)=>a-b)[Math.ceil(p*a.length)-1];
(async()=>{
 assert.equal(await sha(fixture),pin);const fd=await fs.open(fixture,'r'),size=(await fd.stat()).size;assert.equal(size,73805267);
 const baseline=await fs.readFile(baselinePath),candidate=await fs.readFile(path.join(root,'prototype/zip-range-reader.mjs'));
 assert.equal(crypto.createHash('sha256').update(baseline).digest('hex'),'c6df5541a11ac3e6a6810f9515bf88c085cfbda672066a432cb237da5a451ead');assert(!baseline.equals(candidate));const browser=await chromium.launch({headless:true,executablePath:process.env.BOOKHAVEN_LAB_CHROME,args:['--no-sandbox']});
 const arms=[];let witness=null,cache=null;
 try{
 for(const mode of ['baseline','candidate','candidate','baseline']){
  const ctx=await browser.newContext({serviceWorkers:'block'}),page=await ctx.newPage(),outside=[],errors=[];let windowCount=0,windowBytes=0,maxWindow=0;
  page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Bounded window QA</title>'});
   if(u.pathname==='/source'){
    const m=/^bytes=(\d+)-(\d+)$/.exec(route.request().headers().range||'');assert(m);const lo=+m[1],hi=+m[2],n=hi-lo+1;assert(lo>=0&&hi<size&&n>0&&n<=4194304);
    const buffer=Buffer.alloc(n),r=await fd.read(buffer,0,n,lo);assert.equal(r.bytesRead,n);windowCount++;windowBytes+=n;maxWindow=Math.max(maxWindow,n);
    return route.fulfill({status:206,headers:{'Content-Type':'application/octet-stream','Content-Range':`bytes ${lo}-${hi}/${size}`,'Cache-Control':'no-store'},body:buffer});
   }
   if(u.pathname==='/prototype/zip-range-reader.mjs')return route.fulfill({contentType:'text/javascript',body:mode==='baseline'?baseline:candidate});
   if(!/^\/prototype\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+$/.test(u.pathname))return route.fulfill({status:404});
   const rel=u.pathname.slice(11),f=rel.startsWith('vendor/')?path.join(vendor,rel.slice(7)):path.join(root,'prototype',rel);
   try{return route.fulfill({contentType:'text/javascript',body:await fs.readFile(f)});}catch{return route.fulfill({status:404});}
  });
  await page.goto(origin);
  const r=await page.evaluate(async({size,cache,witness})=>{
   const {openComicZipIndex}=await import('/prototype/comic-library.mjs'),{openZipRanges}=await import('/prototype/zip-range-reader.mjs'),{Inflate,strFromU8}=await import('/prototype/vendor/fflate/index.mjs');
   let calls=0,bytes=0;const source={size,async read(offset,length,{signal}={}){
    const r=await fetch('/source',{headers:{Range:`bytes=${offset}-${offset+length-1}`},signal,cache:'no-store'});
    if(r.status!==206||r.headers.get('Content-Range')!==`bytes ${offset}-${offset+length-1}/${size}`)throw Error('window denied');
    const data=new Uint8Array(await r.arrayBuffer());if(data.length!==length)throw Error('window short');calls++;bytes+=length;return data;
   }};
   const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).map(x=>x.toString(16).padStart(2,'0')).join('');
   if(!cache){
    const initial=await openComicZipIndex(source,'high-count.cbz');cache=initial.cache;initial.close();
    const archive=await openZipRanges(source,{Inflate,decodeName:strFromU8});
    witness={directoryDigest:cache.directoryDigest,centralDigest:await hash(new TextEncoder().encode(JSON.stringify([2,size,archive.entries.map(e=>[e.name,e.flags,e.method,e.crc,e.compressed,e.expanded,e.local])])))}; 
   }
   const handle=await openComicZipIndex(source,'high-count.cbz',{cache,verifiedSourceWitness:witness});if(handle.pages.length!==110)throw Error('page count');
   const rows=[];for(const i of Array.from({length:15},(_,n)=>n%3===2?109:n%3)){
    const c0=calls,b0=bytes,t=performance.now();const p=await handle.getPage(i);const ms=performance.now()-t;const digest=await hash(await p.blob.arrayBuffer());
    rows.push({i,ms,calls:calls-c0,bytes:bytes-b0,digest,width:p.width,height:p.height});
   }handle.close();return {rows,cache,witness};
  },{size,cache,witness});
  cache=r.cache;witness=r.witness;
  assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);assert(maxWindow<=4194304);
  arms.push({mode,rows:r.rows,windowCount,windowBytes,maxWindow});await ctx.close();
 }
 const stats={};for(const mode of ['baseline','candidate']){
  const rows=arms.filter(a=>a.mode===mode).flatMap(a=>a.rows);
  stats[mode]={n:rows.length,p50:percentile(rows.map(x=>x.ms),.5),p95:percentile(rows.map(x=>x.ms),.95),totalReads:rows.reduce((n,r)=>n+r.calls,0),totalBytes:rows.reduce((n,r)=>n+r.bytes,0)};
 }
 const b=arms.filter(a=>a.mode==='baseline').flatMap(a=>a.rows),c=arms.filter(a=>a.mode==='candidate').flatMap(a=>a.rows);
 assert.deepEqual(b.map(({i,digest,width,height})=>({i,digest,width,height})),c.map(({i,digest,width,height})=>({i,digest,width,height})));
 assert(stats.candidate.totalReads<stats.baseline.totalReads);assert.equal(stats.baseline.n,30);assert.equal(stats.candidate.n,30);
 await fs.writeFile(report,JSON.stringify({scope:'actual Chromium range parser+decode, exact 110-page fixture; intercepted local transport, no Android grants/hash/physical memory',sourceSHA256:pin,baselineSHA256:crypto.createHash('sha256').update(baseline).digest('hex'),candidateSHA256:crypto.createHash('sha256').update(candidate).digest('hex'),stats,arms},null,2));console.log(JSON.stringify(stats));
 }finally{await browser.close();await fd.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
