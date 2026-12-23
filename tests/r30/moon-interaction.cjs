const {chromium}=require('playwright'),sp=require('@sparticuz/chromium').default,assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const origin='https://appassets.androidplatform.net',base=path.resolve(process.argv[2]||'.');
const mime={'.html':'text/html','.css':'text/css','.mjs':'application/javascript','.js':'application/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.ttf':'font/ttf','.mp4':'video/mp4','.webm':'video/webm','.wasm':'application/wasm','.svg':'image/svg+xml','.pdf':'application/pdf','.otf':'font/otf'};
const csp="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";
(async()=>{const browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});try{
for(const [width,height,reducedMotion] of [[393,852,'no-preference'],[320,568,'no-preference'],[393,852,'reduce']]){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion});
 const errors=[],missing=[];
 await context.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();const rel=decodeURIComponent(u.pathname.slice(1));if(!/^(prototype|assets|motion-assets|flow-assets|flow-animations)\//.test(rel)||rel.includes('..'))return r.fulfill({status:404,body:''});try{return r.fulfill({body:await fs.readFile(path.join(base,rel)),headers:{'Content-Type':mime[path.extname(rel)]||'application/octet-stream','Content-Security-Policy':csp}})}catch{missing.push(rel);return r.fulfill({status:404,body:''})}});
 const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(20000);
 await p.goto(origin+'/prototype/index.html');await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#library').tap();
 const phase=v=>p.waitForFunction(v=>document.querySelector('.physical-shelf')?.dataset.phase===v,v);
 await phase('ready');
 const panel=p.locator('.physical-shelf'), moon=p.getByRole('button',{name:'Luna del librero',exact:true}), radial=p.locator('.shelf-radial');
 const id=width+'-'+reducedMotion;
 assert.equal(await panel.getAttribute('data-doors'),'closed');assert.equal(await radial.isHidden(),true);
 assert.equal(await moon.locator('.scene-medallion').count(),0);assert.equal(await moon.locator('.moon-seal').count(),1);assert.equal(await moon.getAttribute('aria-expanded'),'false');
 await p.screenshot({path:'captures/r30/closed-'+id+'.png'});
 await moon.tap();
 if(reducedMotion==='no-preference'){
  await p.waitForFunction(()=>document.querySelector('.shelf-crest')?.classList.contains('is-casting'));
  await p.waitForTimeout(160);await p.screenshot({path:'captures/r30/spell-'+id+'.png'});
 }
 await phase('ready');await p.waitForFunction(()=>document.querySelector('.shelf-radial')?.dataset.kind==='cabinet'&&!document.querySelector('.shelf-radial').hidden);
 assert.equal(await panel.getAttribute('data-doors'),'open');assert.equal(await moon.getAttribute('aria-expanded'),'true');
 assert.equal(await radial.locator('.scene-radial-center').count(),0);
 assert.deepEqual(await radial.locator('button').evaluateAll(xs=>xs.map(x=>x.getAttribute('aria-label'))),['Importar desde dispositivo','Importar desde Drive','Buscar un libro']);
 const geom=await p.evaluate(()=>{const moon=document.querySelector('.shelf-crest').getBoundingClientRect();const center={x:moon.x+moon.width/2,y:moon.y+moon.height/2};const actions=[...document.querySelectorAll('.shelf-radial button')].map(x=>{const r=x.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,height:r.height}});return {center,actions,moon:{width:moon.width,height:moon.height}}});
 await p.waitForTimeout(350);await p.screenshot({path:'captures/r30/open-'+id+'.png'});
 const geometry=await p.evaluate(()=>{const moon=document.querySelector('.shelf-crest').getBoundingClientRect();const stage=document.querySelector('.physical-shelf-stage').getBoundingClientRect();
 return [...document.querySelectorAll('.shelf-radial button')].map(x=>{const r=x.getBoundingClientRect();return {inside:r.left>=0&&r.right<=innerWidth&&r.top>=0,overlap:r.left<moon.right&&r.right>moon.left&&r.top<moon.bottom&&r.bottom>moon.top,belowFirst:r.bottom>stage.top+stage.height*.17};});});
 assert.ok(geometry.every(x=>x.inside&&!x.overlap&&!x.belowFirst),JSON.stringify({geometry,geom}));
 // Verify moon closes an empty preview and also remains available with a book selected.
 await moon.tap();await phase('ready');assert.equal(await panel.getAttribute('data-doors'),'closed');assert.equal(await radial.isHidden(),true);
 await moon.tap();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready'&&!document.querySelector('.shelf-radial')?.hidden);
 await p.locator('#local-book-input').setInputFiles({name:'Luna test.txt',mimeType:'text/plain',buffer:Buffer.from('Texto propio de prueba.')});
 await p.getByRole('button',{name:'Abrir ficha de Luna test',exact:true}).waitFor();
 await p.getByRole('button',{name:'Abrir ficha de Luna test',exact:true}).tap();await phase('inspecting');
 assert.equal(await radial.getAttribute('data-kind'),'book');assert.equal(await moon.isVisible(),true);
 await p.waitForTimeout(350);await p.screenshot({path:'captures/r30/preview-'+id+'.png'});
 await p.evaluate(()=>{const shelf=document.querySelector('.physical-shelf'),radial=shelf.querySelector('.shelf-radial'),obj=shelf.querySelector('.physical-book-object[data-location=inspection]'),moon=shelf.querySelector('.shelf-crest');window.trace=[];const tick=()=>{const phase=shelf.dataset.phase;window.trace.push({phase,hidden:radial.hidden,buttons:radial.querySelectorAll('button').length,location:obj.dataset.location,doors:shelf.dataset.doors});if(shelf.dataset.doors!=='closed'||phase!=='ready')requestAnimationFrame(tick);};moon.addEventListener('click',()=>tick(),{once:true});});
 await moon.tap();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready'&&document.querySelector('.physical-shelf')?.dataset.doors==='closed');
 const trace=await p.evaluate(()=>window.trace);
 if(reducedMotion==='no-preference'){const ret=trace.filter(x=>x.phase==='returning'),door=trace.filter(x=>x.phase==='door-closing');assert.ok(ret.length&&door.length);assert.ok(ret.every(x=>x.hidden&&x.buttons===0&&x.doors==='open'));assert.ok(door.every(x=>x.hidden&&x.location==='slot'));assert.ok(trace.findIndex(x=>x.phase==='returning')<trace.findIndex(x=>x.phase==='door-closing'));}
 assert.equal(await radial.isHidden(),true);assert.equal(await p.locator('[data-location="inspection"]').count(),0);
 await moon.tap();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready'&&document.querySelector('.physical-shelf')?.dataset.doors==='open');
 assert.equal(await p.getByRole('button',{name:'Abrir ficha de Luna test',exact:true}).isEnabled(),true);
 assert.deepEqual(errors,[]);assert.deepEqual(missing.filter(x=>!x.endsWith('favicon.ico')),[]);
 console.log(JSON.stringify({id,geometry,sequence:trace.map(x=>x.phase).filter((x,i,a)=>i===0||x!==a[i-1]),reopened:true,errors,missing}));
 await context.close();
}
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
