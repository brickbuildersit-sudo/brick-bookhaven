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
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);console.log(JSON.stringify({admission,metrics,errors,outside,status:'PASS actual reader UI, synthetic source; not native or full game gate'}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
