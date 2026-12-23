const {chromium}=require('playwright'),sp=require('@sparticuz/chromium').default,assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const origin='https://appassets.androidplatform.net',base=path.resolve(process.argv[2]||'.');
const mime={'.html':'text/html','.css':'text/css','.mjs':'application/javascript','.js':'application/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.ttf':'font/ttf','.mp4':'video/mp4','.webm':'video/webm','.wasm':'application/wasm','.svg':'image/svg+xml','.pdf':'application/pdf','.otf':'font/otf'};
const csp="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";
(async()=>{const browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});try{
for(const [width,height,motion] of [[393,852,'no-preference'],[320,568,'reduce']]){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:motion});const errors=[],missing=[];
 await context.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();const rel=decodeURIComponent(u.pathname.slice(1));try{return r.fulfill({body:await fs.readFile(path.join(base,rel)),headers:{'Content-Type':mime[path.extname(rel)]||'application/octet-stream','Content-Security-Policy':csp}})}catch{missing.push(rel);return r.fulfill({status:404,body:''})}});
 const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000);
 await p.addInitScript(()=>{localStorage.setItem('bookhaven.wardrobe.v1','ravenclaw');});await p.goto(origin+'/prototype/index.html');await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#decorate').tap();await p.waitForFunction(()=>window.bookhavenQA.snapshot().decorEditorActive);
 assert.ok(await p.locator('#sheet').isHidden());assert.ok(await p.locator('#decorEditor').isVisible());
 assert.equal(await p.locator('.decor-card').count(),9);assert.equal(await p.locator('.decor-place-ring').getAttribute('data-decor-preview'),'portrait');
 await p.waitForTimeout(400);await p.screenshot({path:'captures/r32/editor-'+width+'.png'});
 const fits=await p.evaluate(()=>{const a=document.querySelector('.decor-drawer').getBoundingClientRect(),n=document.querySelector('nav').getBoundingClientRect();return {top:a.top,bottom:a.bottom,nav:n.top,scroll:document.documentElement.scrollHeight,viewport:innerHeight};});assert.ok(fits.bottom<=fits.nav+3,JSON.stringify(fits));
 const names={'portrait':'Retrato parlante','sorting-hat':'Sombrero Seleccionador','time-turner':'Giratiempo','wand':'Varita','broom':'Escoba','map':'Mapa del Merodeador','pensieve':'Pensadero'};
 for(const [id,name] of Object.entries(names)){await p.locator('[data-decor-item="'+id+'"]').scrollIntoViewIfNeeded();await p.locator('[data-decor-item="'+id+'"]').tap();await p.getByRole('button',{name:'Colocar '+name,exact:true}).tap();assert.ok(await p.evaluate(id=>!!window.bookhavenQA.snapshot().decoration.placed[id],id),id);}
 await p.screenshot({path:'captures/r32/editor-all-'+width+'.png'});
 await p.getByRole('button',{name:'Terminar de decorar',exact:true}).tap();await p.waitForFunction(()=>!window.bookhavenQA.snapshot().decorEditorActive);
 const tapArtifact=async(id)=>{const a=await p.evaluate(async id=>{const {placementFor}=await import('/prototype/decor-catalog.mjs');return placementFor(id,window.bookhavenQA.snapshot().decoration.placed);},id);let box=await p.locator('canvas#scene').boundingBox();await p.touchscreen.tap(box.x+a.x/480*box.width,box.y+(a.y-a.height*(id==='sorting-hat'?.78:id==='broom'?.45:.69))/570*box.height);await p.waitForFunction(id=>document.querySelector('#sceneContextMenu').dataset.target===id,id);};
 await tapArtifact('wand');await p.waitForTimeout(340);await p.getByRole('button',{name:'Lumos',exact:true}).tap();assert.ok(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.light));
 await tapArtifact('wand');await p.waitForTimeout(340);await p.getByRole('button',{name:'Nox',exact:true}).tap();assert.equal(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.light),false);
 await tapArtifact('time-turner');await p.waitForTimeout(340);await p.getByRole('button',{name:'Retroceder la hora de la sala',exact:true}).tap();assert.ok(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.rewound));
 await tapArtifact('map');await p.waitForTimeout(340);await p.locator('[data-context-action="map-reveal"]').tap();assert.ok(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.mapped));
 await tapArtifact('portrait');await p.waitForTimeout(340);await p.locator('[data-context-action="portrait-talk"]').tap();assert.equal(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.lastAction.kind),'portrait-talk');
 await p.waitForTimeout(3700);
 await tapArtifact('portrait');await p.waitForTimeout(340);await p.locator('[data-context-action="portrait-leave"]').tap();await p.waitForTimeout(2800);assert.ok(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.portraitAway));await p.screenshot({path:'captures/r32/portrait-away-'+width+'.png'});
 await tapArtifact('portrait');await p.waitForTimeout(340);await p.locator('[data-context-action="portrait-return"]').tap();await p.waitForTimeout(2800);assert.equal(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.portraitAway),false);
 await tapArtifact('broom');await p.waitForTimeout(340);await p.locator('[data-context-action="broom-float"]').tap();assert.ok(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.broomLift));
 await p.waitForTimeout(1400);
 await p.screenshot({path:'captures/r32/room-all-'+width+'.png'});
 await tapArtifact('pensieve');await p.waitForTimeout(340);await p.locator('[data-context-action="memory-view"]').tap();await p.getByRole('heading',{name:'Pensadero',exact:true}).waitFor();await p.locator('#close').tap();
 await tapArtifact('sorting-hat');await p.waitForTimeout(340);await p.locator('[data-context-action="sort"]').tap();await p.getByRole('button',{name:'Curiosidad',exact:true}).tap();await p.getByText('El Sombrero sugiere Ravenclaw. Tú decides tu atuendo.').waitFor();await p.locator('#close').tap();

 await p.locator('#decorate').tap();await p.locator('[data-decor-item="wand"]').scrollIntoViewIfNeeded();await p.locator('[data-decor-item="wand"]').tap();await p.getByRole('button',{name:'Retirar Varita',exact:true}).tap();assert.equal(await p.evaluate(()=>!!window.bookhavenQA.snapshot().decoration.placed.wand),false);
 await p.getByRole('button',{name:'Terminar de decorar',exact:true}).tap();await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready);assert.equal(await p.evaluate(()=>Object.keys(window.bookhavenQA.snapshot().decoration.placed).length),6);
 assert.deepEqual(errors,[]);assert.deepEqual(missing.filter(x=>!x.endsWith('favicon.ico')),[]);console.log('PASS',width,height,fits);await context.close();
}
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
