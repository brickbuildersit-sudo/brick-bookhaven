// Regression of physical Android screenshot: actual R49 game entrypoint,
 // many v1 results, action pinned; explicit V2 retry. No real Drive or user titles.
const {chromium}=require('playwright'), assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const origin='https://appassets.androidplatform.net',base=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
const mime={'.html':'text/html','.css':'text/css','.mjs':'application/javascript','.js':'application/javascript','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf','.svg':'image/svg+xml','.ogg':'audio/ogg','.wasm':'application/wasm'};
(async()=>{
 await fs.mkdir(out,{recursive:true});const sp=(await import('@sparticuz/chromium')).default;
 const browser=await chromium.launch({executablePath:await sp.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage'],headless:true});
 try{
 for(const [name,width,height,dpr] of [['android-like',360,690,2.625],['short',320,568,2],['normal',393,852,2]]){
 const c=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:dpr});
 let external=[],errors=[],missing=[];
 await c.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.origin!==origin){external.push(u.origin);return r.abort();}
  const rel=decodeURIComponent(u.pathname.slice(1));if(!/^(prototype|assets|motion-assets)\//.test(rel)||rel.includes('..'))return r.fulfill({status:404,body:''});
  try{return r.fulfill({body:await fs.readFile(path.join(base,rel)),headers:{'Content-Type':mime[path.extname(rel)]||'application/octet-stream'}})}catch{missing.push(rel);return r.fulfill({status:404,body:''})}
 });
 await c.addInitScript(()=>{
  const list=Array.from({length:100},(_,i)=>({id:'legacy-'+(i+1),title:'Manual de prueba con un título largo '+(i+1)}));
  const event=detail=>queueMicrotask(()=>window.dispatchEvent(new CustomEvent('bh-original-library',{detail})));
  let scans=0;window.__calls={scans:0,downloads:0};
  window.BookhavenAndroid={
   connectOriginalLibraryV2(){event({state:'connected'});},
   refreshOriginalLibraryV2(folder,cursor){scans++;window.__calls.scans++;if(folder==='docs'){event({state:'catalogV2',folder,folders:[],books:[],nextCursor:null});return;}if(scans===1)event({state:'catalogLegacy',legacyFallback:true,books:list});else event({state:'catalogV2',folder,folders:[{id:'docs',title:'Colecciones'}],books:[{id:'opaque-book',title:'Prueba.pdf',format:'pdf',size:300,modifiedTime:'2026-01-01T00:00:00.000Z.v1',legacyId:'a'.repeat(40)}],nextCursor:null});},
   importOriginalBook(){window.__calls.downloads++;},importOriginalPdf(){window.__calls.downloads++;},cancelOriginalLibraryV2(){},downloadNetworkState(){return 'wifi';},availableDownloadBytes(){return 1000000000;}
  };
 });
 const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(20000);
 await p.goto(origin+'/prototype/index.html');await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#library').click();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready');
 await p.getByRole('button',{name:'Luna del librero',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open'&&document.querySelector('.physical-shelf')?.dataset.phase==='ready');
 await p.getByRole('button',{name:'Importar desde Drive',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.r49-drive-status')?.textContent.includes('solo PDF (v1)'));
 const geometry=()=>p.evaluate(()=>{
  const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height}};
  const sc=document.querySelector('.r49-drive-scroll');return {panel:rect('.r49-drive-dialog'),button:rect('.r49-drive-confirm'),foot:rect('.r49-drive-foot'),dock:rect('nav[aria-label="Menú principal"]'),scrollHeight:sc.scrollHeight,clientHeight:sc.clientHeight,scrollTop:sc.scrollTop};
 });
 const before=await geometry();assert.ok(before.button.bottom<=before.panel.bottom&&before.button.bottom<=before.dock.top&&before.button.height>=44,JSON.stringify(before));
 assert.ok(before.scrollHeight>before.clientHeight);
 await p.screenshot({path:path.join(out,name+'-legacy-initial.png')});
 await p.getByRole('checkbox',{name:'Seleccionar todos los nuevos'}).check();
 await p.evaluate(()=>{const el=document.querySelector('.r49-drive-scroll');el.scrollTop=el.scrollHeight;});
 const scrolled=await geometry();assert.ok(scrolled.scrollTop>0);assert.equal(scrolled.button.top,before.button.top);assert.equal(scrolled.button.bottom,before.button.bottom);
 await p.screenshot({path:path.join(out,name+'-legacy-scrolled.png')});
 // Retry must ask the same authorized bridge, no automatic transfers.
 await p.getByRole('button',{name:'Reintentar catálogo completo (V2)'}).click();
 await p.waitForFunction(()=>document.querySelector('.r49-drive-status')?.textContent.includes('Catálogo disponible'));
 assert.equal(await p.locator('.r49-drive-retry').isHidden(),true);
 assert.equal(await p.evaluate(()=>window.__calls.downloads),0);
 await p.getByRole('checkbox',{name:'Seleccionar todos los nuevos'}).check();
 const after=await geometry();assert.ok(after.button.bottom<=after.panel.bottom&&after.button.bottom<=after.dock.top);
 await p.screenshot({path:path.join(out,name+'-v2.png')});
 await p.locator('.r49-drive-confirm').click();await p.waitForFunction(()=>!document.querySelector('.r49-drive-dialog'));
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-library-catalog-r49')).length),1);
 assert.equal(await p.evaluate(()=>window.__calls.downloads),0);
 assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);assert.deepEqual(external,[]);
 console.log(JSON.stringify({name,width,height,dpr,button:before.button,afterScroll:scrolled.button,scrollHeight:before.scrollHeight,clientHeight:before.clientHeight,footerPinned:true,explicitRetry:true,metadataOnly:true,errors,missing,external}));
 await c.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
