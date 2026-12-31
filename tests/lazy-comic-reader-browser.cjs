const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
 const root=path.resolve('.'),vendor=process.env.BOOKHAVEN_TEST_VENDOR||path.join(root,'prototype/vendor'),sp=(await import('@sparticuz/chromium')).default;
 const browser=await chromium.launch({executablePath:process.env.BOOKHAVEN_LAB_CHROME||await sp.executablePath(),args:process.env.BOOKHAVEN_LAB_CHROME?[]:sp.args,headless:true});
 try{
  const ctx=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
  const page=await ctx.newPage(),errors=[],outside=[];
  const origin='https://bookhaven.test';page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==origin){outside.push(u.href);return route.abort();}
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/prototype/reader-v2.css"><div id="reader" style="position:absolute;inset:0"></div>'});
   const rel=decodeURIComponent(u.pathname.slice(1)),name=rel.startsWith('prototype/vendor/')?path.join(vendor,rel.slice(17)):path.join(root,rel);
   try{return route.fulfill({contentType:rel.endsWith('.css')?'text/css':rel.endsWith('.mjs')?'text/javascript':'application/octet-stream',body:await fs.readFile(name)});}catch{return route.fulfill({status:404,body:''});}
  });
  await page.goto(origin);
  const admission=await page.evaluate(async()=>{
   const {zipSync}=await import('/prototype/vendor/fflate/index.mjs');
   const {openComicZipIndex}=await import('/prototype/comic-library.mjs');
   const {mountComicReader}=await import('/prototype/comic-reader.mjs');
   const files={};
   for(let i=8;i>=1;i--){const c=document.createElement('canvas');c.width=300;c.height=400;const g=c.getContext('2d');g.fillStyle='hsl('+i*30+' 70% 40%)';g.fillRect(0,0,300,400);g.fillStyle='white';g.font='40px sans-serif';g.fillText(String(i),70,150);files['p'+i+'.png']=new Uint8Array(await (await new Promise(r=>c.toBlob(r))).arrayBuffer());}
   files['ComicInfo.xml']=new TextEncoder().encode('<ComicInfo><Title>Synthetic</Title><Manga>YesAndRightToLeft</Manga></ComicInfo>');
   const bytes=zipSync(files),metrics={reads:0,bytes:0,pages:[],live:0,max:0,closed:0,aborted:0,delay:false,active:0};
   const source={size:bytes.length,async read(offset,length,{signal}={}){if(metrics.delay){metrics.active++;try{await new Promise(r=>setTimeout(r,80));}finally{metrics.active--;}}if(signal?.aborted){metrics.aborted++;throw Error('aborted');}metrics.reads++;metrics.bytes+=length;return bytes.slice(offset,offset+length);}};
   const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL),owned=new Set();
   URL.createObjectURL=b=>{const u=create(b);owned.add(u);metrics.live=owned.size;metrics.max=Math.max(metrics.max,metrics.live);return u;};
   URL.revokeObjectURL=u=>{owned.delete(u);metrics.live=owned.size;revoke(u);};
   const make=async()=>{const index=await openComicZipIndex(source,'sample.cbz');return {...index,getPage(i,opts){metrics.pages.push(i);return index.getPage(i,opts);},close(){metrics.closed++;index.close();}}};
   const index=await make(),book={id:'test-comic',comicKey:'test-cbz',metadata:index.record.metadata};
   window.qa={metrics,book,make,mount(handle){this.reader=mountComicReader(document.querySelector('#reader'),book,{documentPorts:{getComic:async()=>handle}});},close(){this.reader.destroy();}};
   qa.mount(index);
   return {count:index.pages.length,order:index.pages.map(p=>p.name),blobFields:index.pages.filter(p=>'blob' in p).length,reads:metrics.reads,bytes:metrics.bytes,cover:index.record.embeddedCover.size};
  });
  assert.equal(admission.count,8);assert.equal(admission.blobFields,0);assert(admission.cover>0);assert.deepEqual(admission.order,Array.from({length:8},(_,i)=>'p'+(i+1)+'.png'));
  const ready=async()=>{await page.waitForFunction(()=>document.querySelector('.cr2')?.dataset.rendering==='false'&&[...document.querySelectorAll('.cr2-page img')].every(i=>i.complete&&i.naturalWidth));};
  await ready();assert.deepEqual(await page.evaluate(()=>qa.metrics.pages),[0]);
  const click=async label=>{await page.getByRole('button',{name:label,exact:true}).click();await ready();};
  await click('Páginas dobles');assert.deepEqual(await page.locator('.cr2-page').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.index))),[1,0]);
  await click('Página siguiente');assert.deepEqual(await page.locator('.cr2-page').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.index))),[3,2]);
  await click('Modo de lectura');assert.deepEqual(await page.locator('.cr2-page').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.index))),[1,2,3]);
  await page.locator('[aria-label="Ir a página"]').evaluate(el=>{el.value='6';el.dispatchEvent(new Event('change'));});await ready();
  assert.deepEqual(await page.locator('.cr2-page').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.index))),[5,6,7]);
  await page.evaluate(()=>qa.close());assert.equal(await page.evaluate(()=>qa.metrics.live),0);
  await page.evaluate(async()=>qa.mount(await qa.make()));await ready();assert.deepEqual(await page.locator('.cr2-page').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.index))),[5,6,7]);await page.evaluate(()=>qa.close());
  await page.evaluate(async()=>{const h=await qa.make();qa.metrics.delay=true;qa.mount(h);});
  await page.waitForFunction(()=>qa.metrics.active>0);await page.evaluate(()=>qa.close());await page.waitForFunction(()=>qa.metrics.aborted>0&&qa.metrics.active===0);
  const metrics=await page.evaluate(()=>qa.metrics);assert(metrics.max<=3);assert.equal(metrics.live,0);assert.equal(metrics.closed,3);assert(metrics.aborted>0);
  const fixed=await page.evaluate(async()=>{
   const {zipSync,strToU8}=await import('/prototype/vendor/fflate/index.mjs');
   const {inspectNativeEpub}=await import('/prototype/local-books.mjs');
   const {packDerivedPages}=await import('/prototype/product-derived-media.mjs');
   const {hashProductBlob}=await import('/prototype/product-sha256-stream.mjs');
   const {createNativeProductRepository}=await import('/prototype/product-catalog-repository.mjs');
   const {createNativeCoverLoader}=await import('/prototype/product-native-cover-loader.mjs');
   const {storedReader}=await import('/prototype/book-formats.mjs');
   const {mountComicReader}=await import('/prototype/comic-reader.mjs');
   const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
   async function image(color){const c=document.createElement('canvas');c.width=100;c.height=150;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,100,150);return new Uint8Array(await (await new Promise(resolve=>c.toBlob(resolve))).arrayBuffer());}
   const first=await image('#123456'),second=await image('#987654'),decoy=await image('#aabbcc');
   const raw=zipSync({'mimetype':strToU8('application/epub+zip'),'META-INF/container.xml':strToU8('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="content.opf"/></rootfiles></container>'),
    'content.opf':strToU8('<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata><meta property="rendition:layout">pre-paginated</meta></metadata><manifest><item id="one" href="pages/1.png" media-type="image/png"/><item id="two" href="pages/2.png" media-type="image/png"/><item id="cover" href="different.png" media-type="image/png" properties="cover-image"/></manifest><spine><itemref idref="one"/><itemref idref="two"/></spine></package>'),
    'pages/1.png':first,'pages/2.png':second,'different.png':decoy});
   const inspected=await inspectNativeEpub({size:raw.length,read:async(o,n)=>raw.slice(o,o+n),close(){}},{title:'Fixed QA'});
   if(inspected.kind!=='graphic'||inspected.reader.pages.length!==2)throw Error('Pinned fixed EPUB did not resolve graphic profile');
   const pages=[await inspected.reader.getPage(0),await inspected.reader.getPage(1)];await inspected.reader.close();
   const entry=id(21),incarnation=id(22),media=id(23),legacyKey=id(24),rawSha=await hashProductBlob(new Blob([raw]));
   const asset=await packDerivedPages({format:'epub',entryId:entry,incarnation,comicKey:legacyKey,contentHash:rawSha},pages);
   const bytes=new Uint8Array(await asset.blob.arrayBuffer()),base=8+new DataView(bytes.buffer).getUint32(4);
   const counters={open:0,close:0,payloadReads:0,graphicSaves:0};let opened=null;
   const row={id:entry,incarnation,format:'epub',title:'Fixed QA',page:0,collections:[],aliases:[],representation:'LEGACY_DERIVED_V2',source:{id:media,kind:asset.kind,sha:asset.sha,size:asset.size},summary:{contentHash:rawSha,derivedProfile:'decoded-pages',metadata:{pages:2,direction:'ltr'}}};
   const host={async call(name,...args){switch(name){
    case 'catalogStatus':return {mode:'ACTIVE',revision:3,pending:0,books:1};
    case 'catalogList':return {revision:3,nextOffset:-1,books:[row]};
    case 'catalogLegacyDemo':case 'catalogLegacyRoomPreferences':return null;
    case 'catalogBookMetadata':return {metadata:JSON.stringify({contentHash:rawSha,comicKey:legacyKey,metadata:row.summary.metadata})};
    case 'catalogOpenDerived':if(opened||args.join(',')!==[3,entry,incarnation,media].join(','))throw Error('Wrong/overlapping source owner');opened=id(100+ ++counters.open);return {handle:opened,revision:3,sha:asset.sha,size:asset.size};
    case 'catalogCloseSource':if(args[0]!==opened)throw Error('Wrong close owner');opened=null;counters.close++;return {closed:true};
    default:throw Error('Unexpected native call '+name);
   }},async readRange({purpose,handle,revision,offset,count}){
    if(purpose!=='derived'||revision!==3||handle!==opened)throw Error('Wrong range owner');
    if(offset>=base)counters.payloadReads++;return bytes.slice(offset,offset+count);
   }};
   const repo=await createNativeProductRepository({host,state:{mode:'ACTIVE',revision:3},storage:{getItem:()=>null,setItem:()=>{throw Error('Browser library write');}}});
   const book=repo.initial.books.find(b=>b.entryId===entry);
   if(book.comicKey||book.textKey)throw Error('Guessed graphical EPUB key before descriptor');
   for(const invalid of [undefined,'unknown']){
    row.summary.derivedProfile=invalid;
    try{await createNativeProductRepository({host,state:{mode:'ACTIVE',revision:3},storage:{getItem:()=>null,setItem:()=>{throw Error('Browser library write');}}});throw Error('Accepted unproved EPUB projection');}
    catch(error){if(error.message==='Accepted unproved EPUB projection')throw error;}
   }
   row.summary.derivedProfile='semantic-text';
   const wrong=await createNativeProductRepository({host,state:{mode:'ACTIVE',revision:3},storage:{getItem:()=>null,setItem:()=>{throw Error('Browser library write');}}}),wrongBook=wrong.initial.books.find(b=>b.entryId===entry);
   try{await wrong.hydrateBook(wrongBook);throw Error('Accepted mismatched EPUB profile');}catch(error){if(error.message==='Accepted mismatched EPUB profile')throw error;}
   if(wrongBook.comicKey||counters.open!==counters.close)throw Error('Wrong profile mounted or leaked source');
   row.summary.derivedProfile='decoded-pages';
   const cover=await createNativeCoverLoader(repo)(book);
   if(cover?.provenance!=='native-derived-epub-first-page'||cover.manual||cover.color!=='#123456')throw Error('Wrong fixed EPUB cover (OPF image is not first page)');
   await repo.hydrateBook(book);
   if(storedReader(book)!=='graphic'||book.comicKey!==media||book.textKey||book.textUnavailable)throw Error('Fixed EPUB did not route to graphic reader');
   const comic=await repo.openComic(book.comicKey),countBefore=counters.payloadReads;
   try{await comic.getPage(0,{maxBytes:1});throw Error('Accepted cap');}catch(e){if(e.message==='Accepted cap')throw e;}
   if(counters.payloadReads!==countBefore)throw Error('Cover cap read a page before denying');
   await comic.close();
   const storage={graphic:()=>null,saveGraphic:(_book,record)=>{counters.graphicSaves++;window.epubQA.lastGraphic=record;return true;},motion:()=>false};
   window.epubQA={book,repo,counters,cover:cover.color,reader:mountComicReader(document.querySelector('#reader'),book,{readerStorage:storage,documentPorts:{getComic:key=>repo.openComic(key)}})};
   return {profile:book.derivedProfile,cover:cover.color,firstHash:await hashProductBlob(pages[0].blob),secondHash:await hashProductBlob(pages[1].blob)};
  });
  await ready();
  const pixel=async()=>page.locator('.cr2-page img').evaluate(img=>{const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const x=c.getContext('2d');x.drawImage(img,0,0);return [...x.getImageData(0,0,1,1).data];});
  const firstPixel=await pixel();assert.deepEqual(firstPixel,[18,52,86,255]);
  await click('Página siguiente');const secondPixel=await pixel();assert.deepEqual(secondPixel,[152,118,84,255]);
  assert.equal(await page.evaluate(()=>epubQA.lastGraphic.index),1);
  await page.evaluate(()=>epubQA.reader.destroy());await page.waitForFunction(()=>epubQA.counters.open===epubQA.counters.close);
  const graphicCounters=await page.evaluate(()=>epubQA.counters);
  const derivedCbr=await page.evaluate(async()=>{
   const {packDerivedPages}=await import('/prototype/product-derived-media.mjs');
   const {hashProductBlob}=await import('/prototype/product-sha256-stream.mjs');
   const {createNativeProductRepository}=await import('/prototype/product-catalog-repository.mjs');
   const {createNativeCoverLoader}=await import('/prototype/product-native-cover-loader.mjs');
   const {mountComicReader}=await import('/prototype/comic-reader.mjs');
   const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
   async function image(color){const c=document.createElement('canvas');c.width=100;c.height=150;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,100,150);return new Promise(resolve=>c.toBlob(resolve));}
   // Renderer-only synthetic page pixels; actual pinned RAR+native pack proof is in the Android contract.
   const first=await image('#1e64c8'),second=await image('#143c1e'),rawSha=await hashProductBlob(new Blob(['synthetic historical CBR identity']));
   const entry=id(31),incarnation=id(32),media=id(33),legacyKey=id(34);
   const asset=await packDerivedPages({format:'cbr',entryId:entry,incarnation,comicKey:legacyKey,contentHash:rawSha},
    [{blob:first,width:100,height:150,name:'pages/1.png'},{blob:second,width:100,height:150,name:'pages/2.png'}]);
   const bytes=new Uint8Array(await asset.blob.arrayBuffer()),base=8+new DataView(bytes.buffer).getUint32(4),counters={open:0,close:0,payloadReads:0};
   let opened=null;
   const row={id:entry,incarnation,format:'cbr',title:'Migrated CBR QA',page:0,collections:[],aliases:[],representation:'LEGACY_DERIVED_V2',source:{id:media,kind:asset.kind,sha:asset.sha,size:asset.size},summary:{contentHash:rawSha,metadata:{pages:2,direction:'ltr'}}};
   const host={async call(name,...args){switch(name){
    case 'catalogStatus':return {mode:'ACTIVE',revision:3,pending:0,books:1};
    case 'catalogList':return {revision:3,nextOffset:-1,books:[row]};
    case 'catalogLegacyDemo':case 'catalogLegacyRoomPreferences':return null;
    case 'catalogBookMetadata':return {metadata:JSON.stringify({contentHash:rawSha,comicKey:legacyKey,metadata:row.summary.metadata})};
    case 'catalogOpenDerived':if(opened||args.join(',')!==[3,entry,incarnation,media].join(','))throw Error('Wrong CBR owner');opened=id(200+ ++counters.open);return {handle:opened,revision:3,sha:asset.sha,size:asset.size};
    case 'catalogCloseSource':if(args[0]!==opened)throw Error('Wrong CBR close owner');opened=null;counters.close++;return {closed:true};
    default:throw Error('Unexpected CBR native call '+name);
   }},async readRange({purpose,handle,revision,offset,count}){
    if(purpose!=='derived'||revision!==3||handle!==opened)throw Error('Wrong CBR range owner');if(offset>=base)counters.payloadReads++;return bytes.slice(offset,offset+count);
   }};
   const repo=await createNativeProductRepository({host,state:{mode:'ACTIVE',revision:3},storage:{getItem:()=>null,setItem:()=>{throw Error('CBR browser library write');}}});
   const book=repo.initial.books.find(b=>b.entryId===entry),loader=createNativeCoverLoader(repo),cover=await loader(book);
   if(cover?.provenance!=='native-derived-cbr-first-page'||cover.manual||cover.color!=='#1e64c8'||await loader(book,{rear:true})!==null)throw Error('Wrong derived CBR cover');
   const comic=await repo.openComic(book.comicKey),before=counters.payloadReads;
   try{await comic.getPage(0,{maxBytes:1});throw Error('Accepted CBR cap');}catch(error){if(error.message==='Accepted CBR cap')throw error;}
   if(counters.payloadReads!==before)throw Error('CBR cover cap read payload');await comic.close();
   const {createNativeReaderStorage}=await import('/prototype/product-native-reader-storage.mjs');
   let stored={},release;const progress=[],writes=[];const gate=()=>new Promise(resolve=>release=resolve);
   const storage=await createNativeReaderStorage({readReaderRecord:async()=>({record:stored}),saveReaderRecord:async(_book,page,kind,record)=>{writes.push({page,kind,record});if(!await gate())return false;stored[kind]=record;return true;}},book,{preferences:{motion:()=>false}});
   const qa=window.cbrQA={counters,progress,writes,closed:0,release:ok=>release(ok),get lastGraphic(){return stored.graphic;}};
   qa.reader=mountComicReader(document.querySelector('#reader'),book,{readerStorage:storage,onClose:()=>qa.closed++,onProgress:index=>progress.push(index),documentPorts:{getComic:key=>repo.openComic(key)}});
   qa.mountVertical=async()=>{let release;const v=window.verticalQA={writes:[],closed:0,release:ok=>release(ok)};
    const verticalStorage=await createNativeReaderStorage({readReaderRecord:async()=>({record:{graphic:{index:0,mode:'vertical'}}}),saveReaderRecord:async(_b,page,kind,record)=>{v.writes.push(record.index);return new Promise(resolve=>release=resolve);}},book,{preferences:{motion:()=>false}});
    v.reader=mountComicReader(document.querySelector('#reader'),book,{readerStorage:verticalStorage,onClose:()=>v.closed++,documentPorts:{getComic:key=>repo.openComic(key)}});
   };
   return {cover:cover.color,source:book.representation};
  });
  await ready();const cbrFirst=await pixel();assert.deepEqual(cbrFirst,[30,100,200,255]);
  await page.getByRole('button',{name:'Página siguiente',exact:true}).click();await page.waitForFunction(()=>cbrQA.writes.length===1);
  assert.deepEqual(await pixel(),cbrFirst);assert.deepEqual(await page.evaluate(()=>cbrQA.progress),[]);assert.equal(await page.evaluate(()=>cbrQA.writes[0].record.index),1);
  await page.getByRole('button',{name:'Página siguiente',exact:true}).click();await page.getByRole('button',{name:'Cerrar cómic',exact:true}).click();
  assert.equal(await page.evaluate(()=>cbrQA.closed),0);assert.equal(await page.evaluate(()=>cbrQA.writes.length),1);
  await page.evaluate(()=>cbrQA.release(true));await page.waitForFunction(()=>cbrQA.closed===1&&cbrQA.lastGraphic?.index===1&&document.querySelector('.cr2-page')?.dataset.index==='1');await ready();
  const cbrSecond=await pixel();assert.deepEqual(cbrSecond,[20,60,30,255]);assert.deepEqual(await page.evaluate(()=>cbrQA.progress),[1]);
  await page.getByRole('button',{name:'Página anterior',exact:true}).click();await page.waitForFunction(()=>cbrQA.writes.length===2);await page.getByRole('button',{name:'Cerrar cómic',exact:true}).click();await page.evaluate(()=>cbrQA.release(false));
  await page.waitForFunction(()=>document.querySelector('.cr2-save-status')?.textContent.includes('No se confirmó'));
  assert.deepEqual(await pixel(),cbrSecond);assert.equal(await page.evaluate(()=>cbrQA.lastGraphic.index),1);assert.deepEqual(await page.evaluate(()=>cbrQA.progress),[1]);assert.equal(await page.evaluate(()=>cbrQA.closed),1);
  await page.getByRole('button',{name:'Cerrar cómic',exact:true}).click();assert.equal(await page.evaluate(()=>cbrQA.closed),2);
  await page.evaluate(()=>cbrQA.reader.destroy());await page.waitForFunction(()=>cbrQA.counters.open===cbrQA.counters.close);
  const cbrCounters=await page.evaluate(()=>({...cbrQA.counters}));
  await page.evaluate(()=>cbrQA.mountVertical());await ready();await page.waitForTimeout(200);
  const body=page.locator('.cr2-body');await body.evaluate(e=>{e.scrollTop=e.scrollHeight;});await page.waitForFunction(()=>verticalQA.writes.length===1);
  assert.deepEqual(await page.evaluate(()=>verticalQA.writes),[1]);const lockedTop=await body.evaluate(e=>e.scrollTop);assert(lockedTop>0);
  await body.evaluate(e=>{e.scrollTop=0;});await page.waitForFunction(top=>document.querySelector('.cr2-body').scrollTop===top,lockedTop);
  assert.equal(await body.evaluate(e=>getComputedStyle(e).overflow),'hidden');await page.evaluate(()=>verticalQA.release(true));await page.waitForFunction(()=>!document.querySelector('.cr2').dataset.progressLock);
  // Close before the 180 ms debounce: flush must observe the final viewport synchronously.
  await page.evaluate(()=>{const e=document.querySelector('.cr2-body');e.scrollTop=0;document.querySelector('[aria-label="Cerrar cómic"]').click();});
  await page.waitForFunction(()=>verticalQA.writes.length===2);assert.deepEqual(await page.evaluate(()=>verticalQA.writes),[1,0]);assert.equal(await page.evaluate(()=>verticalQA.closed),0);
  await page.evaluate(()=>verticalQA.release(true));await page.waitForFunction(()=>verticalQA.closed===1);await page.evaluate(()=>verticalQA.reader.destroy());
  await page.waitForFunction(()=>cbrQA.counters.open===cbrQA.counters.close);
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);console.log(JSON.stringify({admission,metrics,fixedEpub:{...fixed,firstPixel,secondPixel,counters:graphicCounters},derivedCbr:{...derivedCbr,firstPixel:cbrFirst,secondPixel:cbrSecond,counters:cbrCounters},errors,outside,status:'PASS actual reader UI, synthetic source; not native or full game gate'}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
