const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {generate,chapter,opf,container}=require('../labs/native-durable-media/game-vertical/make-large-epub-fixture.cjs');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bh-epub-range-')),large=path.join(dir,'large.epub'),small=path.join(dir,'small.epub');
 const sizes={large:await generate(large,true),small:await generate(small,false)};assert(sizes.large>=64*1024*1024&&sizes.large<120*1024*1024);
 const root=path.resolve('.'),vendor=process.env.BOOKHAVEN_TEST_VENDOR||path.join(root,'prototype/vendor'),sp=(await import('@sparticuz/chromium')).default;
 const browser=await chromium.launch({executablePath:process.env.BOOKHAVEN_LAB_CHROME||await sp.executablePath(),args:process.env.BOOKHAVEN_LAB_CHROME?[]:sp.args,headless:true});
 try{
  const ctx=await browser.newContext(),page=await ctx.newPage(),errors=[],outside=[],served=[],origin='https://bookhaven.test';page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin){outside.push(u.href);return route.abort();}
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Original EPUB range QA</title>'});
   if(u.pathname==='/small')return route.fulfill({contentType:'application/epub+zip',body:await fs.readFile(small)});
   if(u.pathname==='/range'){const o=Number(u.searchParams.get('o')),n=Number(u.searchParams.get('n'));assert(Number.isSafeInteger(o)&&Number.isSafeInteger(n)&&o>=0&&n>0&&n<=4*1024*1024&&o+n<=sizes.large);const data=Buffer.alloc(n),h=await fs.open(large,'r');try{assert.equal((await h.read(data,0,n,o)).bytesRead,n);}finally{await h.close();}served.push([o,n]);return route.fulfill({contentType:'application/octet-stream',body:data});}
   const rel=decodeURIComponent(u.pathname.slice(1)),name=rel.startsWith('prototype/vendor/')?path.join(vendor,rel.slice(17)):path.join(root,rel);
   try{return route.fulfill({contentType:rel.endsWith('.mjs')?'text/javascript':'application/octet-stream',body:await fs.readFile(name)});}catch{return route.fulfill({status:404,body:''});}
  });await page.goto(origin);
  const report=await page.evaluate(async ({sizes,chapter1,chapter2,opf,container})=>{
   const {readEpubRangeSource,readLocalBook}=await import('/prototype/local-books.mjs');const {zipSync,strToU8,Inflate,strFromU8}=await import('/prototype/vendor/fflate/index.mjs');const {openZipRanges}=await import('/prototype/zip-range-reader.mjs');
   const stats={requests:0,bytes:0,max:0,active:0,peak:0},source={size:sizes.large,async read(o,n,{signal}={}){stats.requests++;stats.bytes+=n;stats.max=Math.max(stats.max,n);stats.active++;stats.peak=Math.max(stats.peak,stats.active);try{return new Uint8Array(await (await fetch('/range?o='+o+'&n='+n,{signal})).arrayBuffer());}finally{stats.active--;}}};
   const small=new File([await (await fetch('/small')).arrayBuffer()],'fixture.epub',{type:'application/epub+zip'}),prior=await readLocalBook(small);
   const candidate=await readEpubRangeSource(source,{name:'fixture.epub'});
   async function canonical(r){const copy={...r};const cover=copy.embeddedCover;delete copy.embeddedCover;return JSON.stringify({record:copy,cover:cover?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await cover.arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join(''):null});}
   if(await canonical(prior)!==await canonical(candidate)||candidate.metadata.chapters!==2||!candidate.content.includes('Pingüino'))throw Error('Markup/semantic/cover mismatch');
   const fixture={'mimetype':strToU8('application/epub+zip'),'META-INF/container.xml':strToU8(container),'OEBPS/content.opf':strToU8(opf),'OEBPS/c1.xhtml':strToU8(chapter1),'OEBPS/c2.xhtml':strToU8(chapter2)};
   const local=bytes=>({size:bytes.length,read:async(o,n)=>bytes.slice(o,o+n)});
   const negatives=[];
   const deny=async(label,code,fn)=>{try{await fn();throw Error('Accepted '+label);}catch(e){if(e.message.startsWith('Accepted')||e.code!==code)throw e;negatives.push([label,code]);}};
   const attempt=bytes=>readEpubRangeSource(local(bytes),{name:'fixture.epub'});
   await deny('DRM','PROTECTED',()=>attempt(zipSync({...fixture,'META-INF/encryption.xml':strToU8('<drm/>')})));
   await deny('traversal','EPUB_INVALID',()=>attempt(zipSync({...fixture,'../escape.txt':strToU8('bad')})));
   await deny('external spine','EPUB_INVALID',()=>attempt(zipSync({...fixture,'OEBPS/content.opf':strToU8(opf.replace('c1.xhtml','https://example.invalid/book.xhtml'))})));
   const archive=zipSync(fixture,{level:0}),entries=await openZipRanges(local(archive),{Inflate,decodeName:strFromU8});
   const changed=archive.slice();changed[entries.entries.find(e=>e.name==='OEBPS/c1.xhtml').start+12]^=1;await deny('markup CRC','EPUB_INVALID',()=>attempt(changed));
   const secret=archive.slice(),entry=entries.entries[0];const view=new DataView(secret.buffer);view.setUint16(entry.local+6,view.getUint16(entry.local+6,true)|1,true);let central=secret.length-22;const start=view.getUint32(central+16,true);view.setUint16(start+8,view.getUint16(start+8,true)|1,true);await deny('encryption flag','PROTECTED',()=>attempt(secret));
   await deny('markup limit','EPUB_LIMIT',()=>attempt(zipSync({...fixture,'huge.xhtml':new Uint8Array(4*1024*1024+1)},{level:0})));
   const abort=new AbortController();abort.abort();await deny('cancel','CANCELLED',()=>readEpubRangeSource(local(archive),{name:'fixture.epub'},{signal:abort.signal}));
   return {stats,negatives,metadata:candidate.metadata,structureBlocks:candidate.structure.blocks.length,contentLength:candidate.content.length,cover:(await canonical(candidate)).slice(-66)};
  },{sizes,chapter1:chapter(1),chapter2:chapter(2),opf,container});
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.equal(report.negatives.length,7);assert(report.stats.bytes<sizes.large/10);assert(report.stats.max<=4*1024*1024&&report.stats.peak===1&&report.stats.active===0);console.log(JSON.stringify({status:'PASS actual EPUB reflow range parity',sizes,...report,hostRequests:served.length}));
 }finally{await browser.close();await fs.unlink(large);await fs.unlink(small);await fs.rmdir(dir);}
})().catch(e=>{console.error(e);process.exitCode=1;});
