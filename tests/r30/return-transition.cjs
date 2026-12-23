const {chromium}=require('playwright'),sp=require('@sparticuz/chromium').default,assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const origin='https://appassets.androidplatform.net',base=path.resolve(process.argv[2]||'.');
const mime={'.html':'text/html','.css':'text/css','.mjs':'application/javascript','.js':'application/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.ttf':'font/ttf','.mp4':'video/mp4','.webm':'video/webm','.wasm':'application/wasm','.svg':'image/svg+xml','.pdf':'application/pdf','.otf':'font/otf'};
const csp="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";
(async()=>{const browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});try{
for(const [width,height,reducedMotion] of [[393,852,'no-preference'],[320,568,'no-preference'],[393,852,'reduce']]){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion});
 const errors=[],missing=[];
 await context.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();const rel=decodeURIComponent(u.pathname.slice(1));if(!/^(prototype|assets|motion-assets|flow-assets|flow-animations)\//.test(rel)||rel.includes('..'))return r.fulfill({status:404,body:''});try{return r.fulfill({body:await fs.readFile(path.join(base,rel)),headers:{'Content-Type':mime[path.extname(rel)]||'application/octet-stream','Content-Security-Policy':csp}})}catch{missing.push(rel);return r.fulfill({status:404,body:''})}});
 const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
 await p.goto(origin+'/prototype/index.html');await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#library').tap();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready');await p.getByRole('button',{name:'Luna del librero',exact:true}).tap();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready'&&document.querySelector('.physical-shelf')?.dataset.doors==='open');
 const phase=v=>p.waitForFunction(v=>document.querySelector('.physical-shelf')?.dataset.phase===v,v);
 await p.locator('#local-book-input').setInputFiles({name:'Libro prueba R29.txt',mimeType:'text/plain',buffer:Buffer.from('Texto de prueba para el retorno de un libro.')});
 await p.getByRole('button',{name:'Abrir ficha de Libro prueba R29',exact:true}).waitFor();
 await p.getByRole('button',{name:'Abrir ficha de Libro prueba R29',exact:true}).tap();await phase('inspecting');
 await p.waitForTimeout(250);
 const id=width+'-'+reducedMotion;
 await p.screenshot({path:'captures/r30/menu-'+id+'.png'});
 await p.evaluate(()=>{
   const shelf=document.querySelector('.physical-shelf'), radial=shelf.querySelector('.shelf-radial'), obj=shelf.querySelector('.physical-book-object[data-location=inspection]');
   window.trace=[];window.startTransform=getComputedStyle(obj).transform;
   const tick=()=>{const phase=shelf.dataset.phase;window.trace.push({t:performance.now(),phase,hidden:radial.hidden,actions:radial.querySelectorAll('button').length,inert:radial.inert,transform:getComputedStyle(obj).transform,location:obj.dataset.location});if(phase!=='ready')requestAnimationFrame(tick);};
   const btn=radial.querySelector('[aria-label="Devolver al estante"]');
   btn.addEventListener('click',()=>{tick();},{once:true});
 });
 await p.getByRole('button',{name:'Devolver al estante',exact:true}).tap();
 if(reducedMotion==='no-preference'){
  await phase('returning');await p.screenshot({path:'captures/r30/return-'+id+'.png'});
 }
 await phase('ready');
 const {trace,startTransform}=await p.evaluate(()=>({trace:window.trace,startTransform:window.startTransform}));
 assert.ok(trace.length,'observed frames');
 const moving=trace.filter(x=>x.phase==='returning');
 const closing=trace.filter(x=>x.phase==='return-menu');
 if(reducedMotion==='no-preference'){
  assert.ok(closing.length>0,'menu dismissal is its own phase');
  assert.ok(closing.every(x=>x.transform===startTransform),'book stays still throughout menu fade');
  assert.ok(closing.filter(x=>!x.hidden).every(x=>x.inert),'actions cannot be activated during dismissal');
  assert.ok(moving.length>1,'book travel is animated');
  assert.ok(moving.every(x=>x.hidden&&x.actions===0),'no radial buttons during travel');
  assert.ok(moving.some(x=>x.transform!==startTransform),'book moves only after menu hidden');
 } else {
  assert.ok(trace.filter(x=>x.phase==='returning').every(x=>x.hidden&&x.actions===0));
 }
 assert.equal(await p.locator('.shelf-radial').getAttribute('hidden'),'');
 assert.equal(await p.locator('.physical-book-object[data-location="inspection"]').count(),0);
 await p.screenshot({path:'captures/r30/saved-'+id+'.png'});
 // A later selection and Escape must work again, not leave the menu inert or locked.
 await p.getByRole('button',{name:'Abrir ficha de Libro prueba R29',exact:true}).tap();await phase('inspecting');
 assert.equal(await p.getByRole('button',{name:'Leer',exact:true}).isEnabled(),true);
 await p.locator('.physical-shelf-front').focus();await p.keyboard.press('Escape');await phase('ready');
 assert.equal(await p.locator('.shelf-radial').isHidden(),true);
 assert.deepEqual(errors,[]);assert.deepEqual(missing.filter(x=>!x.endsWith('favicon.ico')),[]);
 console.log(JSON.stringify({viewport:id,closingFrames:closing.length,travelFrames:moving.length,menuHiddenBeforeTravel:true,stationaryDuringDismissal:true,escapeAndReselect:true,errors,missing}));
 await context.close();
}
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
