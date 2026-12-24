const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const origin='https://appassets.androidplatform.net',base=path.resolve(process.argv[2]||'runtime'),out=path.resolve(process.argv[3]||'r49-evidence');
const doc=Buffer.from('Manual de prueba original.\n\nEl texto se conserva para lectura local.');
const mime={'.html':'text/html','.css':'text/css','.mjs':'application/javascript','.js':'application/javascript','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf','.svg':'image/svg+xml','.ogg':'audio/ogg','.wasm':'application/wasm'};
(async()=>{
 await fs.mkdir(out,{recursive:true});const sp=(await import('@sparticuz/chromium')).default;
 const b=await chromium.launch({executablePath:await sp.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage'],headless:true});
 try{
 const width=Number(process.argv[4]||393),height=Number(process.argv[5]||852);
 const c=await b.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'no-preference',deviceScaleFactor:1});
 const errors=[],missing=[],external=[];let transfers=0;
 await c.route('**/*',async r=>{
 const url=new URL(r.request().url());if(url.origin!==origin){external.push(url.origin);return r.abort();}
 if(url.pathname==='/__native_drive/'+'a'.repeat(32)){transfers++;return r.fulfill({body:doc,headers:{'Content-Type':'text/plain','Content-Length':String(doc.length)}});}
 const rel=decodeURIComponent(url.pathname.slice(1));if(!/^(prototype|assets|motion-assets)\//.test(rel)||rel.includes('..'))return r.fulfill({status:404,body:''});
 try{return r.fulfill({body:await fs.readFile(path.join(base,rel)),headers:{'Content-Type':mime[path.extname(rel)]||'application/octet-stream'}})}catch{missing.push(rel);return r.fulfill({status:404,body:''})}
 });
 await c.addInitScript(({size})=>{
 const books=(id,prefix,n,format='cbz')=>Array.from({length:n},(_,i)=>({id:id+'-'+(i+1),title:prefix+' #'+String(i+1).padStart(3,'0')+'.'+format,format,size:15000000,modifiedTime:'2026-01-01T00:00:00Z',theme:'Cómics',importable:true}));
 const data={
 '':{folders:[{id:'image',title:'Image'},{id:'marvel',title:'Marvel'},{id:'dc',title:'DC'},{id:'manual',title:'Informática'}],books:[]},
 image:{folders:[{id:'phoenix',title:'Crónicas del Fénix'}],books:[]},
 phoenix:{folders:[],books:books('phoenix','Crónicas del Fénix',401)},
 marvel:{folders:[],books:books('marvel','Serie de prueba',51)},
 dc:{folders:[],books:books('dc','Serie original',1)},
 manual:{folders:[],books:[{id:'manual-1',title:'Manual de prueba.txt',format:'txt',size,modifiedTime:'2026-01-01T00:00:00Z',theme:'Manual',importable:true}]}
 };
 window.__r49calls={catalog:[],downloads:[]};const event=d=>queueMicrotask(()=>window.dispatchEvent(new CustomEvent('bh-original-library',{detail:d})));
 window.BookhavenAndroid={
  connectOriginalLibrary(){throw Error('Legacy connect should not be used when v2-first exists');},connectOriginalLibraryV2(){event({state:'connected'});}, refreshOriginalLibraryV2(folder,cursor){
   window.__r49calls.catalog.push([folder,cursor]);
   const pages=data[folder],all=[...pages.folders.map(x=>({kind:'folder',x})),...pages.books.map(x=>({kind:'book',x}))];
   const off=cursor?Number(cursor.slice(7)):0;
   const slice=all.slice(off,off+50);
   event({state:'catalogV2',folder,folders:slice.filter(v=>v.kind==='folder').map(v=>v.x),books:slice.filter(v=>v.kind==='book').map(v=>v.x),nextCursor:off+50<all.length?'offset-'+(off+50):null});
  },downloadNetworkState(){return 'wifi';},availableDownloadBytes(){return 20000000000;},setOriginalWifiOnly(v){window.__r49calls.wifi=v;},cancelOriginalLibraryV2(){},importOriginalBook(id,format,modifiedTime,size){window.__r49calls.downloads.push({id,format,modifiedTime,size});if(id==='manual-1')event({state:'importReady',id,format,size,title:'Manual de prueba.txt',url:'/__native_drive/'+'a'.repeat(32)});else event({state:'error',id,message:'Transferencia no habilitada para esta prueba'});}
 };
 },{size:doc.length});
 const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(25000);
 const phase=v=>p.waitForFunction(v=>document.querySelector('.physical-shelf')?.dataset.phase===v,v);
 await p.goto(origin+'/prototype/index.html');await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#library').click();await phase('ready');await p.getByRole('button',{name:'Luna del librero',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open'&&document.querySelector('.physical-shelf')?.dataset.phase==='ready');
 await p.getByRole('button',{name:'Importar desde Drive',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.r49-drive-status')?.textContent.includes('454 archivo(s)'));
 assert.equal(await p.getByRole('checkbox',{name:'También descargar para leer sin conexión'}).isChecked(),false);
 await p.getByRole('checkbox',{name:'Seleccionar carpeta Image'}).check();
 await p.getByRole('button',{name:'Expandir Image'}).click();await p.waitForTimeout(300);
 await p.screenshot({path:path.join(out,'03-Importacion-Selectiva.png')});
 assert.match(await p.locator('.r49-drive-total').innerText(),/401 seleccionado/);
 assert.equal(await p.evaluate(()=>window.__r49calls.downloads.length),0);assert.equal(transfers,0);
 // Confirm only Image's 401 originals; the remaining 53 must stay out.
 await p.locator('.r49-drive-confirm').click();
 await p.waitForFunction(()=>!document.querySelector('.r49-drive-dialog'));
 assert.deepEqual(await p.evaluate(()=>{const items=JSON.parse(localStorage.getItem('bookhaven-library-catalog-r49'));return [items.length,items.every(b=>b.id.startsWith('phoenix-'))];}),[401,true]);
 await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open'&&document.querySelector('.physical-shelf')?.dataset.phase==='ready');
 await p.getByRole('button',{name:'Luna del librero',exact:true}).click();await phase('ready');
 await p.getByRole('button',{name:'Luna del librero',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open'&&document.querySelector('.physical-shelf')?.dataset.phase==='ready');
 await p.getByRole('button',{name:'Importar desde Drive',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.r49-drive-status')?.textContent.includes('454 archivo(s)'));
 await p.getByRole('checkbox',{name:'Seleccionar todos los nuevos'}).check();
 assert.match(await p.locator('.r49-drive-total').innerText(),/53 seleccionado/);
 await p.locator('.r49-drive-confirm').click();
 await p.waitForFunction(()=>!document.querySelector('.r49-drive-dialog'));
 assert.deepEqual(await p.evaluate(()=>{const items=JSON.parse(localStorage.getItem('bookhaven-library-catalog-r49'));return [items.length,new Set(items.map(b=>b.id)).size];}),[454,454]);
 assert.equal(await p.evaluate(()=>window.__r49calls.downloads.length),0);
 await p.getByRole('button',{name:'Cómics',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open'&&document.querySelector('.physical-shelf')?.dataset.phase==='ready');
 await p.waitForTimeout(300);await p.screenshot({path:path.join(out,'01-Colecciones.png')});
 assert.equal(await p.locator('.physical-collection-row').count(),3);
 await p.getByRole('button',{name:'Abrir colección Image',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open'&&document.querySelector('.physical-shelf')?.dataset.phase==='ready');
 await p.getByRole('button',{name:'Abrir colección Crónicas del Fénix',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open'&&document.querySelector('.physical-shelf')?.dataset.phase==='ready');
 await p.waitForTimeout(350);await p.screenshot({path:path.join(out,'02-Ejemplares.png')});
 assert.equal(await p.locator('.physical-book-object[data-location=slot]').count(),12);
 assert.match(await p.locator('.physical-shelf-page').innerText(),/1–12 de 401/);
 const pager=await p.locator('.physical-shelf-pagination').boundingBox(),dock=await p.locator('nav[aria-label="Menú principal"]').boundingBox();assert.ok(pager.y+pager.height<=dock.y+1,JSON.stringify({pager,dock}));
 const targets=await p.locator('.physical-shelf-hit[data-empty=false]').evaluateAll(els=>els.map(e=>[e.getBoundingClientRect().width,e.getBoundingClientRect().height]));assert.ok(targets.every(([w,h])=>w>=44&&h>=44),JSON.stringify({targets}));
 await p.getByRole('spinbutton',{name:'Ir al número de ejemplar'}).fill('401');await p.locator('.physical-issue-jump button').click();
 await p.waitForFunction(()=>document.querySelector('.physical-shelf-page')?.textContent==='397–401 de 401');
 assert.equal(await p.locator('.physical-book-object[data-location=slot]').count(),5);
 await p.getByRole('button',{name:'Abrir ficha de Crónicas del Fénix #401.cbz',exact:true}).click();await phase('inspecting');
 assert.equal(await p.getByRole('button',{name:'Leer',exact:true}).count(),0);
 await p.getByRole('button',{name:'Devolver al estante',exact:true}).click();await phase('ready');
 // Real metadata reload, then select an actual bounded local TXT download.
 await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready);await p.locator('#library').click();await phase('ready');await p.getByRole('button',{name:'Luna del librero',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open'&&document.querySelector('.physical-shelf')?.dataset.phase==='ready');
 await p.getByRole('button',{name:'Manuales',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open'&&document.querySelector('.physical-shelf')?.dataset.phase==='ready');
 await p.getByRole('button',{name:'Abrir colección Informática',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open'&&document.querySelector('.physical-shelf')?.dataset.phase==='ready');
 await p.getByRole('button',{name:'Abrir ficha de Manual de prueba.txt',exact:true}).click();await phase('inspecting');
 await p.getByRole('button',{name:'Descargar sin conexión',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.r49-drive-status')?.textContent.includes('454 archivo(s)'));
 assert.equal(await p.getByRole('checkbox',{name:'También descargar para leer sin conexión'}).isChecked(),true);
 await p.locator('.r49-drive-confirm').click();
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.some(b=>b.driveId==='manual-1'));
 assert.equal(transfers,1);
 assert.equal(await p.evaluate(()=>window.__r49calls.downloads.length),1);assert.equal(await p.evaluate(()=>window.__r49calls.wifi),true);
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books.filter(b=>b.driveId==='manual-1').length),1);
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).bookIndex),0);
 await p.waitForTimeout(450);
 await p.screenshot({path:path.join(out,'04-Local-After-Download.png')});
 assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);assert.deepEqual(external,[]);
 console.log(JSON.stringify({status:'PASS',metadataCount:454,selectedOnly:401,remaining:53,series:401,pageJump:401,explicitDownloads:transfers,errors,missing,external}));
 await c.close();
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
