const {chromium}=require('playwright'), sp=require('@sparticuz/chromium').default, fs=require('node:fs/promises'), path=require('node:path'), assert=require('node:assert/strict');
const origin='https://appassets.androidplatform.net', base=path.resolve(process.argv[2]||'.');
const fixtures={'a': 'synthetic-illustrated-covers.pdf','b':'synthetic-scanned-cover.pdf'};
const mime={'.html':'text/html','.css':'text/css','.mjs':'application/javascript','.js':'application/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.ttf':'font/ttf','.mp4':'video/mp4','.webm':'video/webm','.wasm':'application/wasm','.pdf':'application/pdf','.otf':'font/otf','.svg':'image/svg+xml'};
const csp="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";
(async()=>{
 const browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});
 try{
 const context=await browser.newContext({viewport:{width:393,height:852},hasTouch:true,isMobile:true,deviceScaleFactor:1,reducedMotion:'reduce'});
 const errors=[],external=[],missing=[],transfers=[];
 await context.route('**/*',async r=>{
   const url=new URL(r.request().url());if(url.origin!==origin){if(!['blob:','data:'].includes(url.protocol))external.push(url.href);return r.abort();}
   const m=url.pathname.match(/^\/__native_drive\/([ab])\1{31}$/);
   if(m){assert.ok(!transfers.includes(m[1]));transfers.push(m[1]);const body=await fs.readFile('tests/fixtures/'+fixtures[m[1]]);return r.fulfill({body,contentType:'application/pdf'});}
   const rel=url.pathname==='/'?'prototype/index.html':decodeURIComponent(url.pathname.slice(1));if(!/^(prototype|assets|motion-assets|flow-assets|flow-animations)\//.test(rel)||rel.includes('..'))return r.fulfill({status:404,body:''});
   try{return r.fulfill({body:await fs.readFile(path.join(base,rel)),headers:{'Content-Type':mime[path.extname(rel)]||'application/octet-stream','Content-Security-Policy':csp}});}
   catch{missing.push(rel);return r.fulfill({status:404,body:''});}
 });
 await context.addInitScript(()=>{
   let emit=(state,extra={})=>window.dispatchEvent(new CustomEvent('bh-original-library',{detail:{state,...extra}}));
   const books=[{id:'drive-a',title:'Manual ilustrado',theme:'Manuales'},{id:'drive-b',title:'Manual escaneado',theme:'Manuales'},{id:'drive-a',title:'Duplicado desde catálogo'}];
   window.BookhavenAndroid={
    connectOriginalLibrary(){emit('connected');emit('catalog',{books});},
    refreshOriginalLibrary(){emit('catalog',{books});},
    disconnectOriginalLibrary(){emit('disconnected');},
    importOriginalPdf(id){emit('importing');setTimeout(()=>emit('importReady',{id,title:books.find(x=>x.id===id).title,url:'/__native_drive/'+(id==='drive-a'?'a':'b').repeat(32)}),850);}
   };
 });
 const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(45000);
 const phase=async name=>p.waitForFunction(v=>document.querySelector('.physical-shelf')?.dataset.phase===v,name);
 const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}'));
 const screenshot=name=>p.screenshot({path:'captures/r30/'+name+'.png'});
 await p.goto(origin+'/prototype/index.html');await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#library').tap();await phase('ready');
 assert.equal(await p.locator('.physical-shelf').count(),1);
 await p.getByRole('button',{name:'Luna del librero',exact:true}).tap();
 await screenshot('cabinet-radial');
 await p.getByRole('button',{name:'Importar desde Drive',exact:true}).tap();
 await p.waitForFunction(()=>document.querySelector('.library-sync-title')?.textContent.includes('Importando'));
 assert.equal(await p.locator('.library-drive-dialog').count(),0);
 await screenshot('sync-progress-actual');
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.filter(x=>x.driveId).length===2);
 await p.getByText('2 libro(s) añadido(s) al librero correctamente.',{exact:true}).waitFor();
 assert.equal(await p.locator('.physical-shelf').count(),1);
 await screenshot('synced-actual');
  await p.getByRole('button',{name:'Actualizar catálogo Drive',exact:true}).tap();
 await p.getByText('Tu librero ya tiene todos los libros de Drive.',{exact:true}).waitFor();
 assert.equal((await state()).books.filter(x=>x.driveId).length,2);
 const records=(await state()).books.filter(x=>x.driveId);
 for(const b of records){assert.ok(b.pdfKey&&b.coverFront,b.title);if(b.driveId==='drive-a'){assert.ok(b.coverBack);assert.equal(b.coverBackKind,'pdf-back-cover');}else assert.ok(!b.coverBack,'Single page must not be used as a back cover');}
 await p.getByRole('button',{name:'Abrir ficha de Manual ilustrado',exact:true}).tap();await phase('inspecting');
 const book=p.locator('.physical-shelf-front .physical-book-object');
 await book.locator('img.book-cover-front').evaluate(i=>i.decode());
 await book.locator('img.book-cover-rear').evaluate(i=>i.decode());
 assert.equal(await book.getAttribute('data-binding'),'bookhaven-wizarding-base');
 await screenshot('book-radial');
 await p.getByRole('button',{name:'Devolver al estante',exact:true}).tap();await phase('ready');
 await p.getByRole('button',{name:'Abrir ficha de Manual escaneado',exact:true}).tap();await phase('inspecting');
 await book.locator('img.book-cover-front').evaluate(i=>i.decode());
 assert.equal(await book.locator('img.book-cover-rear').count(),0,'Only genuine rear covers');
 await p.getByRole('button',{name:'Devolver al estante',exact:true}).tap();await phase('ready');
 const longFiles=Array.from({length:19},(_,i)=>({name:'Tomo-'+String(i+1).padStart(2,'0')+'.txt',mimeType:'text/plain',buffer:Buffer.from(('Texto singular volumen '+(i+1)+'. ').repeat(16000))}));
 await p.locator('#local-book-input').setInputFiles(longFiles);
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.length===22,{},{timeout:120000});
 await p.getByText('19 nuevo(s)',{exact:true}).waitFor();
 let persisted=await state();assert.ok(persisted.books.slice(3).every(b=>b.textKey&&!Object.hasOwn(b,'content')));
 assert.ok(JSON.stringify(persisted).length<100000,'Settings must remain compact despite >6MB imported text.');
 await p.locator('#local-book-input').setInputFiles(longFiles[0]);
 await p.getByText('0 nuevo(s) · 1 ya existente(s)',{exact:true}).waitFor();
 assert.equal((await state()).books.length,22);
 await p.locator('#room').tap();await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#library').tap();await phase('ready');await p.getByRole('button',{name:'Luna del librero',exact:true}).tap();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready'&&document.querySelector('.physical-shelf')?.dataset.doors==='open');
 await p.getByRole('button',{name:'Página siguiente del librero'}).tap();await phase('ready');
 await p.getByRole('button',{name:'Abrir ficha de Tomo-19',exact:true}).tap();await phase('inspecting');
 await p.getByRole('button',{name:'Leer',exact:true}).tap();await p.locator('#sheetTitle').getByText('Lectura',{exact:true}).waitFor();
 assert.match(await p.locator('.paper').textContent(),/Texto singular volumen 19/);
 await p.locator('#close').tap();await phase('inspecting');
 const bad=missing.filter(x=>!x.endsWith('favicon.ico'));assert.deepEqual(bad,[]);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(transfers,['a','b']);
 console.log(JSON.stringify({status:'PASS',twoDriveBooks:true,oneShelf:true,persistedCovers:true,persistenceReload:true,localMultiple:19,compactSettings:true,localDedup:true,driveResyncDedup:true,readAndReturn:true,external,errors,missing:bad,androidPhysical:'NOT_RUN'},null,2));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
