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
   // Exercise the actual native presentation adapter with the exact synthetic EPUB.
   const {createNativeCoverLoader}=await import('/prototype/product-native-cover-loader.mjs');
   const {mountBookCovers}=await import('/prototype/book-covers.mjs');
   const coverSource=new Uint8Array(await small.arrayBuffer()),calls={open:0,close:0,read:0,assigned:0};
   const owner=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
   const book={entryId:owner(1),incarnation:owner(2),source:{id:owner(3),size:coverSource.length,sha:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',coverSource))).map(n=>n.toString(16).padStart(2,'0')).join('')},title:'QA EPUB',format:'epub',representation:'ORIGINAL'};
   let input=coverSource,onRead=null,assigned=prior.embeddedCover;
   const repo={nativeAuthority:true,revision:1,async nativeRange(b){
     if(b.entryId!==book.entryId||b.incarnation!==book.incarnation)throw Error('Wrong cover owner');
     calls.open++;return {size:input.length,async read(o,n,{signal}={}){if(signal?.aborted)throw signal.reason;calls.read++;onRead?.();return input.slice(o,o+n);},async close(){calls.close++;}};
   },async readCover(){calls.assigned++;return assigned;}};
   const readCover=createNativeCoverLoader(repo),embedded=await readCover(book);
   if(embedded?.provenance!=='native-epub-embedded'||embedded.blob.type!=='image/png')throw Error('Native EPUB embedded cover missing');
   const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer()))).join(',');
   if(await sha(embedded.blob)!==await sha(prior.embeddedCover)||calls.open!==1||calls.close!==1||calls.assigned!==0)throw Error('Native EPUB cover mismatched bytes or lease');
   const img=await createImageBitmap(embedded.blob),canvas=new OffscreenCanvas(img.width,img.height),c=canvas.getContext('2d');c.drawImage(img,0,0);
   if(String([...c.getImageData(0,0,1,1).data])!=='42,42,42,255')throw Error('Native EPUB cover pixel mismatch');img.close();
   await readCover(book);if(calls.open!==1)throw Error('Native EPUB cover was not cached');
   if(await readCover(book,{rear:true})!==null||calls.open!==1)throw Error('EPUB cover incorrectly reused for rear');
   const host=document.createElement('div');document.body.append(host);const remove=mountBookCovers(host,book,{loader:readCover});
   for(let tries=0;tries<60&&!host.querySelector('img')?.complete;tries++)await new Promise(r=>setTimeout(r,30));
   if(host.querySelector('img')?.alt!=='Portada integrada del EPUB'||host.querySelector('.book-covers')?.hidden)throw Error('Embedded EPUB cover not visible with correct description');
   remove();host.remove();
   const manual={...book,coverFront:owner(4),coverFrontKind:'assigned',coverFrontColor:'#123456'};
   if((await readCover(manual))?.provenance!=='native-assigned'||calls.assigned!==1||calls.open!==1)throw Error('Manual cover must take precedence');
   assigned=null;repo.revision++;if(await readCover(manual)!==null||calls.open!==1)throw Error('Missing assigned cover silently fell back');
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
   // Missing/corrupt/oversized cover, cancellation and revision retirement.
   const coverless=zipSync({...fixture,'OEBPS/content.opf':strToU8(opf.replace('<item id="cover" href="cover.png" media-type="image/png" properties="cover-image"/>',''))});
   input=coverless;repo.revision++;if(await readCover(book)!==null)throw Error('Fabricated cover for coverless EPUB');
   const pixels=new Uint8Array(await prior.embeddedCover.arrayBuffer()),withCover={...fixture,'OEBPS/cover.png':pixels};
   // Same exact two image witnesses used in the native EPUB2/3 admission contract.
   const {readEpubEmbeddedCover}=await import('/prototype/local-books.mjs'),smallZip=await openZipRanges(local(coverSource),{Inflate,decodeName:strFromU8});
   const legacyPixels=await smallZip.readEntry(smallZip.entries.find(e=>e.name==='OEBPS/images/1.png'));
   const hex=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))).map(n=>n.toString(16).padStart(2,'0')).join('');
   const coverFixture=(version,properties,meta='<meta name="cover" content="legacy"/>')=>zipSync({
    'mimetype':strToU8('application/epub+zip'),'META-INF/container.xml':strToU8(container),
    'OEBPS/content.opf':strToU8('<package xmlns="http://www.idpf.org/2007/opf" version="'+version+'"><metadata>'+meta+'</metadata><manifest><item id="legacy" href="images/1.png" media-type="image/png"/><item id="modern" href="cover.png" media-type="image/png"'+properties+'/><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>'),
    'OEBPS/c1.xhtml':strToU8('<html xmlns="http://www.w3.org/1999/xhtml"><body><p>Primera pagina sintetica.</p></body></html>'),'OEBPS/cover.png':pixels,'OEBPS/images/1.png':legacyPixels
   });
   const legacy=await readEpubEmbeddedCover(local(coverFixture('2.0',''))),modern=await readEpubEmbeddedCover(local(coverFixture('3.0',' properties="cover-image"')));
   if(!legacy||await hex(legacy)!=='0cd5d3d4a236abafa09b70b435094869d16eec813f952020955aed35083461dc'||!modern||await hex(modern)!=='f8b4c4790ec641c6772e7156c15f68c1a429d60bd1b774314795f2d58d34eded')throw Error('EPUB2/3 native selector witness differs');
   if(await readEpubEmbeddedCover(local(coverFixture('3.0','','')))!==null)throw Error('Coverless fixture fabricated image');
   const stored={...book,representation:'LEGACY_DERIVED_V2',coverFront:owner(5),coverFrontKind:'embedded',coverFrontColor:'#2a2a2a'};
   const {normalizeCoverBlob}=await import('/prototype/cover-processing.mjs');assigned=(await normalizeCoverBlob(modern)).blob;repo.revision++;const regenerated=await readCover(stored);
   if(regenerated?.manual!==false||regenerated.provenance!=='native-epub-embedded'||regenerated.blob.type!=='image/jpeg'||await hex(regenerated.blob)!==await hex(assigned))throw Error('Stored regenerated embedded cover provenance mismatch');
   const damaged=zipSync(withCover,{level:0}),coverEntries=await openZipRanges(local(damaged),{Inflate,decodeName:strFromU8});damaged[coverEntries.entries.find(e=>e.name==='OEBPS/cover.png').start+12]^=1;
   input=damaged;repo.revision++;if(await readCover(book)!==null)throw Error('Corrupt EPUB cover was rendered');
   input=zipSync({...withCover,'OEBPS/cover.png':new Uint8Array([1,2,3,4,5,6,7,8])});repo.revision++;if(await readCover(book)!==null)throw Error('Invalid image with valid ZIP CRC was rendered');
   input=zipSync({...withCover,'OEBPS/content.opf':strToU8(opf.replace('media-type="image/png" properties="cover-image"','media-type="image/jpeg" properties="cover-image"'))});repo.revision++;if(await readCover(book)!==null)throw Error('Mismatched image MIME was rendered');
   input=zipSync({...withCover,'OEBPS/cover.png':new Uint8Array(5*1024*1024+1)});repo.revision++;if(await readCover(book)!==null)throw Error('Oversized EPUB cover was rendered');
   input=coverSource;repo.revision++;const coverAbort=new AbortController();onRead=()=>coverAbort.abort();
   try{await readCover(book,{signal:coverAbort.signal});throw Error('Cancelled cover published');}catch(e){if(e.message==='Cancelled cover published')throw e;}onRead=null;
   repo.revision++;onRead=()=>{repo.revision++;onRead=null;};
   try{await readCover(book);throw Error('Stale cover published');}catch(e){if(e.message==='Stale cover published')throw e;}
   if(calls.open!==calls.close)throw Error('Leaked owned EPUB cover lease');
   const changed=archive.slice();changed[entries.entries.find(e=>e.name==='OEBPS/c1.xhtml').start+12]^=1;await deny('markup CRC','EPUB_INVALID',()=>attempt(changed));
   const secret=archive.slice(),entry=entries.entries[0];const view=new DataView(secret.buffer);view.setUint16(entry.local+6,view.getUint16(entry.local+6,true)|1,true);let central=secret.length-22;const start=view.getUint32(central+16,true);view.setUint16(start+8,view.getUint16(start+8,true)|1,true);await deny('encryption flag','PROTECTED',()=>attempt(secret));
   await deny('markup limit','EPUB_LIMIT',()=>attempt(zipSync({...fixture,'huge.xhtml':new Uint8Array(4*1024*1024+1)},{level:0})));
   const abort=new AbortController();abort.abort();await deny('cancel','CANCELLED',()=>readEpubRangeSource(local(archive),{name:'fixture.epub'},{signal:abort.signal}));
   return {stats,negatives,coverPresentation:{...calls,pixel:[42,42,42,255],manualPrecedence:true,failClosed:true,epub2RawSha:await hex(legacy),epub3RawSha:await hex(modern),storedEmbeddedProvenance:regenerated.provenance},metadata:candidate.metadata,structureBlocks:candidate.structure.blocks.length,contentLength:candidate.content.length,cover:(await canonical(candidate)).slice(-66)};
  },{sizes,chapter1:chapter(1),chapter2:chapter(2),opf,container});
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.equal(report.negatives.length,7);assert(report.stats.bytes<sizes.large/10);assert(report.stats.max<=4*1024*1024&&report.stats.peak===1&&report.stats.active===0);console.log(JSON.stringify({status:'PASS actual EPUB reflow range parity',sizes,...report,hostRequests:served.length}));
 }finally{await browser.close();await fs.unlink(large);await fs.unlink(small);await fs.rmdir(dir);}
})().catch(e=>{console.error(e);process.exitCode=1;});
