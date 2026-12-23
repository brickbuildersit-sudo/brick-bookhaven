const {chromium}=require('playwright'),sp=require('@sparticuz/chromium').default,assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const origin='https://appassets.androidplatform.net',base=path.resolve(process.argv[2]||'.');
const mime={'.html':'text/html','.css':'text/css','.mjs':'application/javascript','.js':'application/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.ttf':'font/ttf','.mp4':'video/mp4','.webm':'video/webm','.wasm':'application/wasm','.svg':'image/svg+xml','.pdf':'application/pdf','.otf':'font/otf'};
const csp="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";
(async()=>{const browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});try{
for(const [width,height,motion] of [[393,852,'no-preference'],[320,568,'reduce']]){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:motion});const errors=[],missing=[];
 await context.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();const rel=decodeURIComponent(u.pathname.slice(1));try{return r.fulfill({body:await fs.readFile(path.join(base,rel)),headers:{'Content-Type':mime[path.extname(rel)]||'application/octet-stream','Content-Security-Policy':csp}})}catch{missing.push(rel);return r.fulfill({status:404,body:''})}});
 const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(20000);
 await p.addInitScript(()=>{if(!localStorage.getItem('bookhaven-lab-state'))localStorage.setItem('bookhaven-lab-state',JSON.stringify({decorItems:{portrait:{anchor:'middle-wall'},'sorting-hat':{anchor:'banner-below'},'time-turner':{anchor:'left-wall'},wand:{anchor:'upper-wall'},broom:{anchor:'broom-wall'},map:{anchor:'window-left'},pensieve:{anchor:'window-below'}}}));localStorage.setItem('bookhaven.wardrobe.v1','ravenclaw');});
 await p.goto(origin+'/prototype/index.html');await p.waitForFunction(()=>window.bookhavenQA?.ready);
 assert.equal(await p.evaluate(()=>Object.keys(window.bookhavenQA.snapshot().decoration.placed).length),7);
 assert.equal(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.placed.portrait.anchor),'portrait-stone');
 const s=await p.evaluate(()=>window.bookhavenQA.snapshot());const pause=async sec=>{const end=await p.evaluate(sec=>window.bookhavenQA.snapshot().t+sec,sec);await p.waitForFunction(end=>window.bookhavenQA.snapshot().t>=end,end,{timeout:20000});};
 const tap=async(id,action)=>{const a=await p.evaluate(async id=>{const {placementFor}=await import('/prototype/decor-catalog.mjs');return placementFor(id,window.bookhavenQA.snapshot().decoration.placed);},id);const box=await p.locator('canvas#scene').boundingBox(),lift=id==='broom'&&await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.broomLift)?22:0;
 await p.touchscreen.tap(box.x+a.x/480*box.width,box.y+(a.y-a.height*(id==='sorting-hat'?.78:id==='broom'?.45:.69)-lift)/570*box.height);
 await p.waitForFunction(id=>document.querySelector('#sceneContextMenu').dataset.target===id,id);await p.waitForTimeout(340);await p.locator('[data-context-action="'+action+'"]').tap();};
 await tap('map','map-reveal');await pause(1.4);
 await p.screenshot({path:'captures/r32-final/room-'+width+'.png'});
 await tap('map','map-hide');await pause(.9);assert.equal(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.mapped),false);
 await tap('portrait','portrait-leave');await pause(2.7);assert.equal(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.portraitAway),true);await p.screenshot({path:'captures/r32-final/portrait-away-'+width+'.png'});
 await tap('portrait','portrait-return');await pause(2.7);assert.equal(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.portraitAway),false);
 await tap('broom','broom-float');await pause(1.4);assert.ok(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.broomLift));await tap('broom','broom-land');await pause(1.4);assert.equal(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.broomLift),false);
 await tap('time-turner','turn-time');await pause(.4);await tap('time-turner','restore-time');assert.equal(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.rewound),false);
 await tap('wand','lumos');await pause(.4);await tap('wand','nox');assert.equal(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.light),false);
 await tap('sorting-hat','hat-story');await pause(.5);assert.equal(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.lastAction.kind),'hat-story');
 await tap('pensieve','memory-swirl');await pause(.5);assert.equal(await p.evaluate(()=>window.bookhavenQA.snapshot().decoration.lastAction.kind),'memory-swirl');
 await p.locator('#decorate').tap();await p.waitForFunction(()=>window.bookhavenQA.snapshot().decorEditorActive);assert.equal(await p.locator('.decor-card').count(),9);await p.screenshot({path:'captures/r32-final/editor-'+width+'.png'});
 await p.getByRole('button',{name:'Terminar de decorar',exact:true}).tap();await p.locator('#library').tap();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready');await p.getByRole('button',{name:'Luna del librero',exact:true}).tap();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready'&&document.querySelector('.physical-shelf')?.dataset.doors==='open');
 assert.deepEqual(errors,[]);assert.deepEqual(missing.filter(x=>!x.endsWith('favicon.ico')),[]);console.log('PASS',width,height,'legacy migration, physical actions, portrait departure and return, broom detach return, library moon intact');await context.close();
}
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
