const portable=require('@sparticuz/chromium').default;
const os=require('node:os');
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('assert/strict');
const root=path.resolve(process.env.BOOKHAVEN_APK_ASSETS||path.join(__dirname,'base/assets')),origin='https://appassets.androidplatform.net';
const data=[
 {id:'a'.repeat(24),title:'75. QA Collection - issue 03.cbz',format:'cbz',name:'comic1.cbz',pages:3},
 {id:'b'.repeat(24),title:'220. QA Collection - issue 06.cbz',format:'cbz',name:'comic2.cbz',pages:3},
 {id:'c'.repeat(24),title:'400. QA - 01.cbz',format:'cbz',name:'comic3.cbz',pages:3}
].map(b=>({...b,size:fs.statSync(path.join(__dirname,'fixtures',b.name)).size,modifiedTime:'2026-12-24T18:00:00Z#1',importable:true,theme:''}));
const mime={'.mjs':'application/javascript','.js':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.wasm':'application/wasm','.ogg':'audio/ogg','.txt':'text/plain','.mp3':'audio/mpeg','.wav':'audio/wav'};
const assetMime={cbr:'application/vnd.comicbook-rar',cbz:'application/vnd.comicbook+zip'};
const csp="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";
const evidence=process.env.BOOKHAVEN_EVIDENCE_DIR||fs.mkdtempSync(path.join(os.tmpdir(),'bookhaven-qa-'));
fs.mkdirSync(evidence,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||await portable.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--enable-unsafe-swiftshader']});
 try{
 const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true}),errors=[],external=[],downloads=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.addInitScript(({data})=>{
   window.qaDownloads=[];window.qaArrivals=[];window.qaNetwork='wifi';window.qaWifi=[];window.qaDelay=250;
   const emit=d=>setTimeout(()=>dispatchEvent(new CustomEvent('bh-original-library',{detail:d})),window.qaDelay);
   window.BookhavenAndroid={
     connectOriginalLibraryV2(){emit({state:'connected'})},
     refreshOriginalLibraryV2(folder,cursor){let folders=[],books=[];if(!folder)folders=[{id:'image',title:'Image'}];else if(folder==='image')folders=[{id:'spawn',title:'Spawn Universe'}];else if(folder==='spawn')books=data;emit({state:'catalogV2',folder,folders,books,nextCursor:null})},
     importOriginalBook(id,fmt,version,size){window.qaDownloads.push(id);const b=data.find(x=>x.id===id);if(!b)throw Error('unexpected download');emit({state:'importReady',id,format:fmt,url:'/__native_drive/'+id[0].repeat(32)})},
     setOriginalWifiOnly(v){window.qaWifi.push(v)},downloadNetworkState(){return window.qaNetwork},availableDownloadBytes(){return 2e9}
   };
   const obs=new MutationObserver(ms=>{for(const x of ms)if(x.type==='attributes'&&x.attributeName==='data-arriving'&&x.target.dataset.arriving==='true')window.qaArrivals.push(x.target.textContent.slice(0,200));});obs.observe(document,{subtree:true,attributes:true,attributeFilter:['data-arriving']});
 },{data});
 await page.route('**/*',async r=>{
 const u=new URL(r.request().url());if(u.origin!==origin){if(!['data:','blob:'].includes(u.protocol))external.push(u.href);return r.abort();}
 if(u.pathname.startsWith('/__native_drive/')){const b=data.find(b=>u.pathname.endsWith(b.id[0].repeat(32)));if(!b)return r.fulfill({status:404});downloads.push(b.id);return r.fulfill({body:fs.readFileSync(path.join(__dirname,'fixtures',b.name)),headers:{'content-type':assetMime[b.format],'content-length':String(b.size)}})}
 const rel=decodeURIComponent(u.pathname).replace(/^\//,'');if(rel.includes('..')||rel.includes('\\'))return r.fulfill({status:403});const f=path.join(root,rel);if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:'Not found'});return r.fulfill({body:fs.readFileSync(f),headers:{'content-type':mime[path.extname(f)]||'application/octet-stream','content-security-policy':csp,'cache-control':'no-store','x-content-type-options':'nosniff'}});
 });
 const books=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books||[]);

 await page.goto(origin+'/prototype/index.html');await page.waitForFunction(()=>window.bookhavenQA?.ready===true,null,{timeout:60000});
 await page.locator('#library').tap();
 const cabinet=page.locator('.physical-shelf-stage');await cabinet.waitFor();
 const showDrive=async()=>{for(let j=0;j<5&&!await page.getByRole('button',{name:'Importar desde Drive',exact:true}).isVisible();j++){await page.getByRole('button',{name:'Luna del librero'}).tap();await page.waitForTimeout(1050)}await page.getByRole('button',{name:'Importar desde Drive',exact:true}).tap();const m=page.getByRole('dialog',{name:'Catálogo Drive'});await m.waitFor();return m;};
 const folder=async m=>{await m.getByRole('button',{name:'Abrir colección Image'}).tap();await m.getByRole('button',{name:'Abrir colección Spawn Universe'}).tap();};
 const ready=async m=>{await m.getByText('Catálogo disponible · 3 archivo(s).',{exact:true}).waitFor({timeout:30000});};
 const settled=async()=>page.waitForFunction(()=>!document.querySelector('.library-sync-controls button'),null,{timeout:30000});
 const comics=async n=>page.waitForFunction(n=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.filter(b=>b.comicKey).length===n,n,{timeout:60000});
 const snap=async name=>page.screenshot({path:path.join(evidence,name+'.png')});
 await page.locator('#local-book-input').setInputFiles(path.join(__dirname,'fixtures/manual.pdf'));await page.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.some(b=>b.pdfKey));await settled();
 let m=await showDrive();
 await m.getByRole('progressbar',{name:'Consultando catálogo'}).waitFor();await snap('r495-catalog-loading');
 await ready(m);await folder(m);await snap('r495-catalog-ready');assert.equal(await m.getByRole('switch',{name:'Solo Wi-Fi'}).getAttribute('aria-checked'),'false');
 // Metadata scan alone should never occupy physical cabinet.
 await m.getByRole('button',{name:'Cerrar catálogo Drive'}).tap();
 assert.equal(downloads.length,0);assert.equal(await page.locator('.physical-shelf-hit[aria-label*="QA Collection"]').count(),0);
 // Select two on wifi: no warning, two transfers and two arrival animations.
 m=await showDrive();await ready(m);await folder(m);
 await m.getByRole('button',{name:'Seleccionar '+data[0].title,exact:true}).tap();await m.getByRole('button',{name:'Seleccionar '+data[1].title,exact:true}).tap();
 await m.getByRole('button',{name:'Descargar seleccionados'}).tap();await comics(2);await settled();assert.deepEqual(downloads,data.slice(0,2).map(x=>x.id));
 assert.equal(await page.evaluate(()=>window.qaWifi.every(Boolean)),true);
 const n=await page.evaluate(()=>window.qaArrivals.length);console.log('ARRIVALS',n);assert.ok(n>=2);assert.ok((await books()).filter(b=>b.comicKey).every(b=>b.coverFront));
 await snap('r495-local-shelf');
 // Geometry unique across collection back / reenter, and ordering.
 const box1=await cabinet.boundingBox();await page.getByRole('button',{name:'Volver a colección anterior',exact:true}).tap();await page.waitForTimeout(650);const box2=await cabinet.boundingBox();assert.ok(Math.abs(box1.y-box2.y)<1&&Math.abs(box1.width-box2.width)<1,JSON.stringify({box1,box2}));
 await snap('r495-parent-collection');
 const hit=page.getByRole('button',{name:/Spawn Universe/}).first(); console.log('collection hits',await page.getByRole('button').allTextContents());await hit.tap();await page.waitForTimeout(650);
 const box3=await cabinet.boundingBox();assert.ok(Math.abs(box1.y-box3.y)<1&&Math.abs(box1.width-box3.width)<1,JSON.stringify({box1,box3}));
 await page.getByRole('button',{name:/Orden: número/}).tap();await page.getByRole('button',{name:/Orden: título/}).waitFor();
 // Mobile: check switch on blocks, off prompts; cancel doesn't transfer.
 await page.evaluate(()=>window.qaNetwork='other');m=await showDrive();await ready(m);await folder(m);await m.getByRole('button',{name:'Seleccionar '+data[2].title,exact:true}).tap();
 const sw=m.getByRole('switch',{name:'Solo Wi-Fi'});await sw.tap();assert.equal(await m.getByRole('button',{name:'Descargar seleccionados'}).isDisabled(),true);await sw.tap();await m.getByRole('button',{name:'Descargar seleccionados'}).tap();let d=page.getByRole('dialog',{name:'Usar datos móviles'});await d.waitFor();await snap('r495-mobile-confirm');await d.getByRole('button',{name:'Cancelar'}).tap();assert.equal(downloads.length,2);
 await m.getByRole('button',{name:'Descargar seleccionados'}).tap();await d.getByRole('button',{name:'Descargar con datos móviles'}).tap();await comics(3);await settled();assert.equal(downloads.length,3);
 // read page 2, move, preserve reading, remove and redownload without duplicate.
 const b0=page.getByRole('button',{name:'Abrir ficha de '+data[0].title,exact:true});await b0.tap();await page.getByRole('button',{name:'Leer',exact:true}).tap();await page.getByRole('button',{name:'Página siguiente',exact:true}).tap();await page.getByText('Página 2 / 3',{exact:true}).waitFor();await page.getByRole('button',{name:'Cerrar cómic',exact:true}).tap();await page.waitForTimeout(2200);
 if(await b0.getAttribute('aria-expanded')!=='true')await b0.tap();await page.getByRole('button',{name:'Mover a colección',exact:true}).tap();const mv=page.getByRole('dialog',{name:'Mover a colección'});await mv.getByRole('button',{name:'Nueva colección'}).tap();await mv.getByRole('textbox',{name:'Nombre de nueva colección'}).fill('Favoritos QA');await snap('r495-move');await mv.getByRole('button',{name:'Mover libro'}).tap();await mv.waitFor({state:'hidden'});
 let list=await books();assert.ok(list.find(b=>b.driveId===data[0].id).collectionPathOverride.some(x=>x.title==='Favoritos QA'));assert.equal(list.filter(b=>b.driveId===data[0].id).length,1);
 // Find the moved book via search from local cabinet.
 await page.getByRole('button',{name:'Buscar en la biblioteca'}).tap();await page.getByRole('searchbox',{name:'Buscar un libro'}).fill('75. QA Collection');await page.waitForTimeout(500);await b0.tap();await page.getByRole('button',{name:'Leer',exact:true}).tap();await page.getByText('Página 2 / 3',{exact:true}).waitFor();await page.getByRole('button',{name:'Cerrar cómic',exact:true}).tap();await page.waitForTimeout(650);
 if(await b0.getAttribute('aria-expanded')!=='true')await b0.tap();await page.getByRole('button',{name:'Quitar del librero',exact:true}).tap();let rm=page.getByRole('dialog',{name:'Quitar del librero'});await snap('r495-remove');await rm.getByRole('button',{name:'Cancelar'}).tap();assert.equal((await books()).filter(b=>b.comicKey).length,3);await page.getByRole('button',{name:'Quitar del librero',exact:true}).tap();await rm.getByRole('button',{name:'Quitar copia local'}).tap();await comics(2);await rm.waitFor({state:'hidden'});
 await page.evaluate(()=>window.qaNetwork='wifi');m=await showDrive();await ready(m);await folder(m);await m.getByRole('button',{name:'Seleccionar '+data[0].title,exact:true}).tap();await m.getByRole('button',{name:'Descargar seleccionados'}).tap();await comics(3);await settled();assert.equal(downloads.length,4);
 // Reimport should retain collection override and reading state.
 list=await books();assert.ok(list.find(b=>b.driveId===data[0].id).collectionPathOverride.some(x=>x.title==='Favoritos QA'));assert.equal(list.filter(b=>b.driveId===data[0].id).length,1);
 assert.ok(list.some(b=>b.pdfKey));assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log(JSON.stringify({status:'PASS',source:'actual assets + synthetic bridge',downloads:downloads.length,arrivals:await page.evaluate(()=>window.qaArrivals.length),layout:[box1,box2,box3],errors,external}));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});

