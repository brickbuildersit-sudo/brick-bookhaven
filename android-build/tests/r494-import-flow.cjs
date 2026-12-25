const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('assert/strict');
const root=path.resolve(process.env.BOOKHAVEN_APK_ASSETS||path.join(__dirname,'extracted/assets')),origin='https://appassets.androidplatform.net';
const data=[
 {id:'a'.repeat(24),title:'75. QA Collection - issue 03.cbr',format:'cbr',name:'actual.cbr',pages:11},
 {id:'b'.repeat(24),title:'220. QA Collection - issue 06.cbz',format:'cbz',name:'actual.cbz',pages:36},
 {id:'c'.repeat(24),title:'400. QA - 01.cbz',format:'cbz',name:'qa.cbz',pages:3}
].map(b=>({...b,size:fs.statSync(path.join(__dirname,'fixtures',b.name)).size,modifiedTime:'2026-12-24T18:00:00Z#1',importable:true,theme:''}));
const mime={'.mjs':'application/javascript','.js':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.wasm':'application/wasm','.ogg':'audio/ogg','.txt':'text/plain','.mp3':'audio/mpeg','.wav':'audio/wav'};
const assetMime={cbr:'application/vnd.comicbook-rar',cbz:'application/vnd.comicbook+zip'};
const csp="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||path.join(__dirname,'toolchain/chrome/opt/google/chrome/chrome'),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--enable-unsafe-swiftshader']});
 try{
 const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true}),errors=[],external=[],downloads=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.addInitScript(({data})=>{
   window.qaDownloads=[];window.qaArrivals=[];window.qaNetwork='wifi';
   const emit=d=>setTimeout(()=>dispatchEvent(new CustomEvent('bh-original-library',{detail:d})),40);
   window.BookhavenAndroid={
     connectOriginalLibraryV2(){emit({state:'connected'})},
     refreshOriginalLibraryV2(folder,cursor){let folders=[],books=[];if(!folder)folders=[{id:'image',title:'Image'}];else if(folder==='image')folders=[{id:'spawn',title:'Spawn Universe'}];else if(folder==='spawn')books=data;emit({state:'catalogV2',folder,folders,books,nextCursor:null})},
     importOriginalBook(id,fmt,version,size){window.qaDownloads.push(id);const b=data.find(x=>x.id===id);if(!b)throw Error('unexpected download');emit({state:'importReady',id,format:fmt,url:'/__native_drive/'+id[0].repeat(32)})},
     setOriginalWifiOnly(){},downloadNetworkState(){return window.qaNetwork},availableDownloadBytes(){return 2e9}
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
 await page.locator('#library').click();
 await page.locator('#local-book-input').setInputFiles({name:'QA baseline.pdf',mimeType:'application/pdf',buffer:fs.readFileSync(path.join(__dirname,'fixtures/qa.pdf'))});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.some(b=>b.pdfKey),null,{timeout:60000});
 await page.waitForFunction(()=>!document.querySelector('.library-sync-controls button'),null,{timeout:15000});
 for(let j=0;j<4&&!await page.getByRole('button',{name:'Importar desde Drive',exact:true}).isVisible();j++){await page.getByRole('button',{name:'Luna del librero'}).click();await page.waitForTimeout(1100)};
 await page.getByRole('button',{name:'Importar desde Drive',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Importar desde Drive'});await modal.getByText('Catálogo disponible · 3 archivo(s).').waitFor({timeout:20000});
 await modal.getByRole('button',{name:'Expandir Image'}).click();await modal.getByRole('button',{name:'Expandir Spawn Universe'}).click();await modal.getByRole('checkbox',{name:'Seleccionar '+data[0].title}).check();await modal.getByRole('checkbox',{name:'Seleccionar '+data[1].title}).check();
 assert.equal(await modal.getByText('Descargar para leer sin conexión',{exact:true}).locator('..').locator('input').isChecked(),true);
 await modal.getByRole('button',{name:/Añadir y descargar 2/}).click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.filter(b=>b.comicKey).length===2,null,{timeout:120000});
 await page.waitForFunction(()=>!document.querySelector('.library-sync-controls button'),null,{timeout:20000});
 let list=await books();assert.equal(list.filter(b=>b.comicKey).length,2);assert.equal(list.find(b=>b.format==='cbr').metadata.pages,11);assert.equal(list.find(b=>b.format==='cbz').metadata.pages,36);assert.ok(list.filter(b=>b.comicKey).every(b=>b.coverFront));assert.ok(list.some(b=>b.pdfKey));assert.deepEqual(downloads,[data[0].id,data[1].id]);
 let n=await page.evaluate(()=>window.qaArrivals.length);console.log('ARRIVALS',n);assert.ok(n>=2,'two real decoded books should animate');
 assert.ok(await page.getByText('Cómics / Image / Spawn Universe',{exact:true}).isVisible());
 assert.ok(await page.getByText('#075',{exact:true}).count()>0);assert.ok(await page.getByText('#220',{exact:true}).count()>0);
 // select metadata-only third file; no media should be requested.
 await page.getByRole('button',{name:'Luna del librero'}).click();if(!await page.getByRole('button',{name:'Importar desde Drive',exact:true}).isVisible())await page.getByRole('button',{name:'Luna del librero'}).click();
 await page.getByRole('button',{name:'Importar desde Drive',exact:true}).click();
 await modal.getByText('Catálogo disponible · 3 archivo(s).').waitFor({timeout:20000});
 await modal.getByRole('button',{name:'Expandir Image'}).click();await modal.getByRole('button',{name:'Expandir Spawn Universe'}).click();
 await modal.getByText('Descargar para leer sin conexión',{exact:true}).locator('..').locator('input').uncheck();await modal.getByRole('checkbox',{name:'Seleccionar '+data[2].title}).check();
 await modal.getByRole('button',{name:/Solo catalogar · 1/}).click();assert.equal(downloads.length,2);
 await page.getByRole('button',{name:'Abrir ficha de '+data[2].title,exact:true}).click();await page.getByRole('button',{name:'Descargar y leer',exact:true}).click();
 const dm=page.getByRole('dialog',{name:'Importar desde Drive'});await dm.getByText('Descargar y leer',{exact:true}).waitFor();
 assert.equal(await dm.getByRole('checkbox',{name:/Seleccionar/}).count(),0);
 await dm.getByRole('button',{name:/Descargar y leer ·/}).click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.filter(b=>b.comicKey).length===3,null,{timeout:120000});
 await page.getByRole('button',{name:'Página siguiente',exact:true}).waitFor({timeout:30000});const next=page.getByRole('button',{name:'Página siguiente',exact:true});await next.click();
 list=await books();assert.ok(list.some(b=>b.comicKey&&b.metadata.pages===3&&b.coverFront));assert.deepEqual(downloads,data.map(b=>b.id));assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log(JSON.stringify({status:'PASS',actualMedia:'CBR 11/CBZ 36',downloaded:downloads.length,inlineReader:true,arrivals:await page.evaluate(()=>window.qaArrivals.length),baselinePDF:true,network:'synthetic native bridge; no live Android claim',errors,external}));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
