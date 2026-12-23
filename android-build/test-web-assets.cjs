// Test exact packaged source tree in Chromium with the same virtual HTTPS
// origin, local-only routes and CSP as native WebView. This is not an Android run.
const { chromium }=require('../node_modules/playwright');
const serverChromium=require('@sparticuz/chromium').default;
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const orig='https://appassets.androidplatform.net';
const base=path.resolve(process.argv[2]||path.join(__dirname,'work/assets'));
const csp="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";
const token='/__native_drive/'+ 'a'.repeat(32);
const secondToken='/__native_drive/'+ 'b'.repeat(32);

const policy=()=>csp;
const MIME={'.html':'text/html','.mjs':'application/javascript','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ttf':'font/ttf','.woff':'font/woff','.woff2':'font/woff2','.webm':'video/webm','.mp4':'video/mp4','.gif':'image/gif','.ogg':'audio/ogg','.txt':'text/plain','.pdf':'application/pdf','.wasm':'application/wasm','.bcmap':'application/octet-stream','.pfb':'application/octet-stream','.icc':'application/octet-stream'};
(async()=>{
 const binary=process.env.CHROMIUM_PATH||await serverChromium.executablePath();
 const browser=await chromium.launch({executablePath:binary,args:['--no-sandbox'],headless:true});
 const context=await browser.newContext({viewport:{width:393,height:852},deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const messages=[], errors=[], fetched=[], rejected=[];let tokenTransfers=0,secondTransfers=0;
 await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==orig){if(!['data:','blob:'].includes(u.protocol))rejected.push(u.href);return route.abort();}
   const reqpath=decodeURIComponent(u.pathname);
   if(reqpath===secondToken&&secondTransfers===0){secondTransfers++;const body=await fs.readFile(path.join(__dirname,'../tests/fixtures/synthetic-scanned-cover.pdf'));fetched.push({path:reqpath,status:200});return route.fulfill({status:200,body,headers:{'content-type':'application/pdf','content-length':String(body.length),'cache-control':'no-store','x-content-type-options':'nosniff'}});}
   if(reqpath===token&&tokenTransfers===0){tokenTransfers++;const body=await fs.readFile(path.join(__dirname,'../tests/fixtures/synthetic-two-pages.pdf'));fetched.push({path:reqpath,status:200});return route.fulfill({status:200,body,headers:{'content-type':'application/pdf','content-length':String(body.length),'cache-control':'no-store','x-content-type-options':'nosniff'}});}
   const rel=reqpath==='/'||reqpath==='/prototype/'?'prototype/index.html':reqpath.slice(1);
   if(!/^(assets|prototype|motion-assets|flow-assets|flow-animations)\//.test(rel)||rel.includes('..')||rel.includes('\\')){fetched.push({path:rel,status:404});return route.fulfill({status:404,body:'Not Found'});}
   const p=path.join(base,rel),mime=MIME[path.extname(p)]||'application/octet-stream';
   try{const body=await fs.readFile(p);fetched.push({path:rel,status:200});return route.fulfill({status:200,body,headers:{'content-type':mime,'content-security-policy':policy(rel),'x-content-type-options':'nosniff','cache-control':'no-store','access-control-allow-origin':orig}});}
   catch{fetched.push({path:rel,status:404});return route.fulfill({status:404,body:'Not Found'});}
 });
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error')messages.push(m.text());});
 try{
   await page.goto(orig+'/prototype/index.html',{waitUntil:'load',timeout:30000});
   await page.waitForFunction(()=>window.bookhavenQA?.ready===true,null,{timeout:30000});
   assert.equal(await page.locator('#scene').count(),1);
   assert.equal(await page.locator('#pet,#tea,#look,.quick').count(),0,'No permanent context action buttons');
   const dock=async()=>assert.equal(await page.evaluate(()=>{
       const n=document.querySelector('nav[aria-label="Menú principal"]'),r=n.getBoundingClientRect();
       return Math.abs(r.bottom-innerHeight)<1&&getComputedStyle(n).position==='fixed'&&document.documentElement.scrollWidth<=innerWidth+1;
   }),true);
   await dock();
   await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));await dock();await page.evaluate(()=>scrollTo(0,0));
   await page.locator('#openbook').click();
   assert.equal(await page.locator('#sheet').isVisible(),true);
   await page.locator('#close').click();
   await page.locator('#decorate').click();
   assert.equal(await page.locator('#sheet').isVisible(),true);
   await page.locator('#close').click();
   async function selectBook(title){
     const shelf=page.getByRole('region',{name:'Librero local'});
     const actual=await shelf.locator('.physical-shelf-detail-title').textContent({timeout:1000}).catch(()=>null);
     if(actual!==title){
       if(actual){
         const ret=shelf.getByRole('button',{name:'Devolver al estante',exact:true});
         if(await ret.count()){await ret.click();await page.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready');}
       }
       await shelf.getByRole('button',{name:'Abrir ficha de '+title,exact:true}).click({timeout:60000});
     }
     await page.waitForFunction(title=>document.querySelector('.physical-shelf')?.dataset.phase==='inspecting'&&document.querySelector('.physical-shelf-detail-title')?.textContent===title,title,{timeout:60000});
   }
   const imports=[],negativeImports=[];
   if(await fs.stat(path.join(base,'prototype/local-books.mjs')).catch(()=>null)){
     const fixtures=[
       ['synthetic.txt','text/plain','synthetic','café y ñ'],
       ['synthetic.pdf','application/pdf','Libro PDF de prueba','Café y luna. Prueba de lectura local.'],
       ['synthetic.epub','application/epub+zip','Libro EPUB de prueba','Capítulo inicial']
     ];
     for(const f of fixtures){
       const [filename,type,title,marker]=f,fixturePath=path.join(__dirname,'../tests/fixtures',filename);
       const bytes=[...await fs.readFile(fixturePath)];
       const result=await page.evaluate(async ({bytes,filename,type})=>{
         const {readLocalBook}=await import('/prototype/local-books.mjs');
         const b=await readLocalBook(new File([new Uint8Array(bytes)],filename,{type}));
         return {title:b.title,content:b.content,format:b.format,metadata:b.metadata};
       },{bytes,filename,type});
       assert.equal(result.title,title);assert.ok(result.content.includes(marker),result.content);
       // Test the UI's file-selection input, only when explicitly wired to real formats.
       await page.locator('#library').click();
       const input=page.locator('#local-book-input');
       const accept=(await input.getAttribute('accept'))||'';
       assert.ok(accept.includes('.txt')&&accept.includes('.pdf')&&accept.includes('.epub'),'Local library input advertises all three formats');
       await input.setInputFiles(fixturePath);
       const shelf=page.getByRole('region',{name:'Librero local'});
       await page.waitForFunction(t=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.some(b=>b.title===t),title,{timeout:120000});
       await selectBook(title);
       await shelf.getByRole('button',{name:'Leer',exact:true}).click();
       await page.locator('#sheetBody .paper').waitFor({state:'visible'});
       assert.ok((await page.locator('#sheetBody .paper').textContent()).includes(marker));
       if(result.format==='pdf'){
         await page.getByRole('button',{name:'Ver PDF original'}).click();
         const canvas=page.locator('.pdf-viewer canvas[data-pdf-page="1"]');
         await canvas.waitFor({state:'visible',timeout:30000});
         const pixels=await canvas.evaluate(c=>{const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=0;i<a.length;i+=4)if(a[i]<200&&a[i+3]>0)return true;return false;});
         assert.ok(pixels,'Original PDF rendered visible non-white pixels');
         assert.equal(await page.getByRole('button',{name:'Página PDF ›'}).isDisabled(),true);
       }
       imports.push({filename,title,format:result.format,marker,ui:'PASS'});
       await page.locator('#room').click();
     }
     for(const [filename,expected] of [['password.pdf','PROTECTED'],['copy-restricted.pdf','PROTECTED'],['no-text.pdf','NO_TEXT']]){
       const bytes=[...await fs.readFile(path.join(__dirname,'../tests/fixtures',filename))];
       const result=await page.evaluate(async ({bytes,filename})=>{
         const {readLocalBook}=await import('/prototype/local-books.mjs');
         try { await readLocalBook(new File([new Uint8Array(bytes)],filename,{type:'application/pdf'})); return 'UNEXPECTED_SUCCESS'; }
         catch (e) { return e.code; }
       },{bytes,filename});
       assert.equal(result,expected,filename);
       negativeImports.push({filename,status:result});
     }
     await page.locator('#library').click();
     await page.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready');
     const count=await page.getByRole('region',{name:'Librero local'}).locator('.physical-book-object:not(.physical-empty-slot)').count();
     await page.locator('#local-book-input').setInputFiles(path.join(__dirname,'../tests/fixtures/protected.epub'));
     await page.waitForFunction(()=>/cifrado|DRM|protegido/i.test([...document.querySelectorAll('#sheetBody [role=status],#sheetBody .library-sync-detail')].map(e=>e.textContent).join(' ')),null,{timeout:30000});
     assert.equal(await page.getByRole('region',{name:'Librero local'}).locator('.physical-book-object:not(.physical-empty-slot)').count(),count);
     await page.locator('#close').click();
     await page.reload();await page.waitForFunction(()=>window.bookhavenQA?.ready===true,null,{timeout:30000});
     const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')));
     for(const book of imports)assert.ok(state.books.some(b=>b.title===book.title && b.format===book.format),book.title+' persists');
     await page.locator('#listen').click();
     const audio=page.getByRole('region',{name:'Reproductor local'});
     await audio.getByRole('button',{name:'Reproducir',exact:true}).waitFor();
     await audio.getByText(/No hay una voz local en español/).waitFor();
     assert.equal(await audio.getByRole('button',{name:'Reproducir',exact:true}).isDisabled(),true);
     assert.equal(await audio.getByRole('button',{name:'Exportar esta página a WAV'}).isDisabled(),true);
     await dock();
     assert.equal(await page.evaluate(()=>document.querySelector('#sheet').getBoundingClientRect().bottom<document.querySelector('.app > nav').getBoundingClientRect().top),true);
     await page.locator('#close').click();
   }
   await page.locator('#character').click();
   await page.getByRole('heading',{name:'Gryffindor'}).waitFor();
   assert.equal(await page.locator('.wardrobe-choice').count(),5);
   await page.locator('.wardrobe-choice img').evaluateAll(imgs=>Promise.all(imgs.map(i=>i.decode())));
   await page.locator('#close').click();
   await page.locator('#settings').click();await page.getByLabel('Movimiento ambiental').uncheck();await page.locator('#close').click();
   const r=await page.locator('#scene').boundingBox();
   await page.touchscreen.tap(r.x+365*r.width/480,r.y+410*r.height/570);
   const menu=page.locator('#sceneContextMenu');await menu.waitFor({state:'visible'});
   assert.equal(await page.evaluate(()=>window.bookhavenQA.snapshot().contextTarget),'mushu');
   await menu.locator('[data-context-action=pet]').click();
   await page.waitForFunction(()=>window.bookhavenQA.snapshot().mushuMotion?.clip==='mushu/pet',{},{timeout:20000});
   assert.equal(await page.evaluate(()=>window.bookhavenQA.snapshot().action.paired),false);
   await page.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='read');
   const cup=await page.locator('#scene').boundingBox();
   await page.touchscreen.tap(cup.x+65*cup.width/480,cup.y+385*cup.height/570);
   await menu.waitFor({state:'visible'});
   assert.equal(await page.evaluate(()=>window.bookhavenQA.snapshot().contextTarget),'coffee');
   const drink=menu.locator('[data-context-action=drink]');
   assert.equal(await drink.isDisabled(),false);await drink.click();
   await page.waitForFunction(()=>{const s=window.bookhavenQA.snapshot();return s.mode==='drink'&&s.massielMotion?.clip==='massiel/drink'&&s.cupVisible===false},{},{timeout:20000});
   assert.equal(await page.evaluate(()=>window.bookhavenQA.snapshot().cupVisible),false);
   await page.waitForFunction(()=>{const s=window.bookhavenQA.snapshot();return s.mode==='read'&&s.cupVisible===true},{},{timeout:20000});
   await page.locator('#settings').click();await page.getByLabel('Movimiento ambiental').check();await page.locator('#close').click();

   await page.locator('#shop').click();
   const pack=page.locator('#visual-pack-market');
   await pack.waitFor({state:'visible'});await pack.getByRole('heading',{name:'Harry Potter'}).waitFor();
   const baseThumb=pack.locator('[data-pack-state=base] img');
   assert.equal(await baseThumb.getAttribute('src'),'/assets/market/wizarding-room.png');
   await baseThumb.evaluate(img=>img.decode());
   assert.equal(await pack.locator('[data-pack-state=reference]').count(),4);
   assert.equal(await pack.locator('[data-pack-state=reference] button:disabled').count(),4);
   assert.equal(await page.getByRole('button',{name:'Adquirir gratis'}).count(),0);
   await dock();assert.equal(page.url(),orig+'/prototype/index.html');
   await page.locator('#room').click();await page.locator('#popup').click();
   await page.locator('#sheet img[src$="owl_folded.png"]').waitFor();
   await page.getByRole('button',{name:'Desplegar',exact:true}).click();
   await page.locator('#sheet img[src$="owl_open.png"]').waitFor();
   await page.locator('#room').click();
   // Actual illustrated PDF cover and rear page from local source blob.
   await page.locator('#library').click();
   await page.locator('#local-book-input').setInputFiles(path.join(__dirname,'../tests/fixtures/synthetic-illustrated-covers.pdf'));
   const localShelf=page.getByRole('region',{name:'Librero local'});
   const illustrated=localShelf.getByRole('button',{name:/Abrir ficha de .*sintética|Abrir ficha de .*illustrated|Abrir ficha de .*sintetica/i});
   await illustrated.waitFor({state:'visible'});
   await selectBook((await illustrated.getAttribute('aria-label')).replace('Abrir ficha de ',''));
   const frontModel=localShelf.locator('.physical-shelf-front .physical-book-object');
   await frontModel.locator('img.book-cover-front').evaluate(i=>i.decode());
   const pixel=loc=>loc.evaluate(i=>{const c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const x=c.getContext('2d');x.drawImage(i,0,0);return Array.from(x.getImageData(15,15,1,1).data);});
   const front=await pixel(frontModel.locator('img.book-cover-front'));
   const rear=frontModel.locator('img.book-cover-rear');await rear.evaluate(i=>i.decode());
   assert.notDeepEqual(front,await pixel(rear),'Actual PDF first/last pixels differ');
   await page.locator('#room').click();
   // The old web companion is absent, but this fixture does not contact the actual
   // original Worker. Only a synthetic native catalog/one-shot PDF endpoint is injected.
   await page.addInitScript(({tok,secondTok})=>{
     window.driveCalls=[];
     const dispatch=(state,rest={})=>window.dispatchEvent(new CustomEvent('bh-original-library',{detail:{state,...rest}}));
     const books=[{id:'synthetic-drive',title:'Libro sintético Drive',theme:'Test'},{id:'book-2',title:'Manual escaneado',theme:'Test'},{id:'bad/id',title:'No mostrar'}];
     window.BookhavenAndroid={
       connectOriginalLibrary(){driveCalls.push('connect');dispatch('connected');dispatch('catalog',{books})},
       refreshOriginalLibrary(){driveCalls.push('refresh');dispatch('catalog',{books})},
       disconnectOriginalLibrary(){driveCalls.push('disconnect');dispatch('disconnected')},
       importOriginalPdf(id){driveCalls.push(['import',id]);dispatch('importing');dispatch('importReady',{id,url:id==='synthetic-drive'?tok:secondTok,title:books.find(b=>b.id===id).title})},
       availableVoices(){return '[]';}
     };
   },{tok:token,secondTok:secondToken});
   await page.reload();await page.waitForFunction(()=>window.bookhavenQA?.ready);
   await page.locator('#library').click();
   assert.deepEqual(await page.evaluate(()=>driveCalls),[]);
   await page.getByRole('button',{name:'Acciones del librero',exact:true}).click();
   await page.getByRole('button',{name:'Importar desde Drive',exact:true}).click();
   await page.getByText('2 libro(s) añadido(s) al librero correctamente.',{exact:true}).waitFor({timeout:120000});
   assert.equal(await page.locator('.physical-shelf').count(),1);
   assert.equal(await page.getByRole('dialog').count(),0);
   assert.equal(tokenTransfers,1);assert.equal(secondTransfers,1);
   assert.deepEqual(await page.evaluate(()=>driveCalls),['connect',['import','synthetic-drive'],['import','book-2']]);
   // A second explicit sync refreshes catalog, but existing IDs never redownload.
   const action=page.getByRole('button',{name:'Actualizar catálogo Drive',exact:true});
   if(!(await action.isVisible()))await page.getByRole('button',{name:'Acciones del librero',exact:true}).click();
   await action.click();await page.getByText('Tu librero ya tiene todos los libros de Drive.',{exact:true}).waitFor();
   assert.deepEqual(await page.evaluate(()=>driveCalls),['connect',['import','synthetic-drive'],['import','book-2'],'refresh']);
   assert.equal(tokenTransfers,1);assert.equal(secondTransfers,1);
   assert.equal(await page.getByText('No mostrar',{exact:true}).count(),0);
   const shelf=page.getByRole('region',{name:'Librero local'});
   await selectBook('Manual escaneado');
   const selectedModel=shelf.locator('.physical-shelf-front .physical-book-object');
   await selectedModel.locator('img.book-cover-front').evaluate(i=>i.decode());
   const scannedPixel=await selectedModel.locator('img.book-cover-front').evaluate(img=>{const c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d');x.drawImage(img,0,0,1,1);return Array.from(x.getImageData(0,0,1,1).data);});
   assert.ok(scannedPixel[0]>150&&scannedPixel[1]<70&&scannedPixel[2]<100,'Imported scan cover omitted: '+scannedPixel);
   await shelf.getByRole('button',{name:'Devolver al estante',exact:true}).click();
   await shelf.getByRole('button',{name:'Abrir ficha de Libro sintético Drive',exact:true}).click();
   assert.equal(await selectedModel.locator('img.book-cover-rear').count(),0,'No false back cover from text-only PDF');
   await shelf.getByRole('button',{name:'Leer',exact:true}).click();
   assert.match(await page.locator('.paper').textContent(),/La luna de papel/);
   const record=await page.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books.find(b=>b.title==='Libro sintético Drive'));
   assert.ok(record.pdfKey&&!record.coverBack,'Original source retained; text page not treated as rear');
   const originalSize=await page.evaluate(key=>new Promise((resolve,reject)=>{const r=indexedDB.open('bookhaven-library-r12',1);r.onerror=reject;r.onsuccess=()=>{const db=r.result,q=db.transaction('pdf-sources').objectStore('pdf-sources').get(key);q.onerror=reject;q.onsuccess=()=>{resolve(q.result?.size);db.close()};};}),record.pdfKey);
   assert.equal(originalSize,(await fs.stat(path.join(__dirname,'../tests/fixtures/synthetic-two-pages.pdf'))).size);
   await page.getByRole('button',{name:'Ver PDF original'}).click();await page.locator('.pdf-viewer canvas[data-pdf-page="1"]').waitFor({state:'visible'});
   await page.getByRole('button',{name:'Página PDF ›'}).click();await page.locator('.pdf-viewer canvas[data-pdf-page="2"]').waitFor({state:'visible'});

   await page.reload();await page.waitForFunction(()=>window.bookhavenQA?.ready);
   assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books.some(b=>b.title==='Libro sintético Drive')));
   assert.equal(await page.locator('a[href*="/legacy"], [src^="/legacy/"]').count(),0);
   await page.locator('#openbook').click();await page.getByRole('button',{name:'Ver PDF original'}).click();await page.locator('.pdf-viewer canvas[data-pdf-page="2"]').waitFor({state:'visible'});
   await page.locator('#room').click();
   const snapshot=await page.evaluate(()=>window.bookhavenQA.snapshot());
   const roomLayout=JSON.parse(await fs.readFile(path.join(base,'prototype/scene-layout.json'),'utf8'));
   assert.deepEqual(snapshot.roomLayout,roomLayout);
   assert.equal(roomLayout.candle,false);
   assert.equal(snapshot.fireMotion.source,'procedural thermal field');
   await page.setViewportSize({width:320,height:568});await dock();
   await page.locator('#listen').click();await page.getByRole('region',{name:'Reproductor local'}).waitFor();await dock();
   assert.equal(await page.evaluate(()=>document.querySelector('#sheet').getBoundingClientRect().bottom<document.querySelector('.app > nav').getBoundingClientRect().top),true);
   assert.ok(!fetched.some(x=>/flow-effects-fire|assets\/effects\/fire_/.test(x.path)));
   assert.ok(!Object.hasOwn(snapshot.config,'candle'));
   assert.ok(!fetched.some(x=>/candle|steam/i.test(x.path)));
   assert.ok(fetched.some(x=>x.path==='prototype/scene-layout.json'&&x.status===200));
   assert.equal(errors.length,0,errors.join('\n'));
   assert.equal(messages.length,0,messages.join('\n')+' '+JSON.stringify(fetched.filter(x=>x.status!==200)));
   assert.equal(rejected.length,0,rejected.join('\n'));
   const failed=fetched.filter(x=>x.status!==200 && !x.path.endsWith('favicon.ico'));
   assert.equal(failed.length,0,JSON.stringify(failed));
   console.log(JSON.stringify({status:process.argv[2]?'PASS_SOURCE_PREPACKAGING_CSP':'PASS_PACKAGED_ASSET_BROWSER_SMOKE',native_android:'NOT_RUN',requests:fetched.length,externalRequests:rejected,errors,consoleErrors:messages,imports,negativeImports,drive:'SIMULATED native only, two sequential PDF imports/persistence, no modal, explicit resync skips existing',tokenTransfers,secondTransfers,scannedPixel,shelfCovers:'Actual local and imported first/last pixels, persisted in IndexedDB',pdfOriginal:'actual PDF.js canvas and source blob IndexedDB',childPopup:'PASS',packMarket:'base thumbnail/wardrobe and four disabled references, no individual purchases',legacy:'No old routes requested or links in UI',contextInteraction:'actual Mushu canvas tap and independent reaction; old combined clip gated for scale; coffee tap approved 120-frame drink and cup ownership',responsiveDock:'393x852 and 320x568 no player obstruction',snapshot},null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)})
