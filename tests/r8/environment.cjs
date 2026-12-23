const {chromium}=require('playwright'), assert=require('node:assert/strict'), fs=require('node:fs');
(async()=>{
 const {FIREPLACE,spriteAttachment,steamParticles}=await import('../../prototype/scene-effects.mjs');
 const layout=JSON.parse(fs.readFileSync('prototype/scene-layout.json','utf8'));
 assert(layout.chair.y-layout.chair.height>layout.fire.y,'chair silhouette must not obscure hearth');
 const box=[39,14,271,352],{x,y,height:h,flip}=layout.telescope;assert(flip);
 const a=spriteAttachment(box,x,y,h,[289,35]),b=spriteAttachment(box,x,y,h,[56,137]);
 const objective={x:2*x-a.x,y:a.y},eyepiece={x:2*x-b.x,y:b.y};
 const wallY=157,wallX=objective.x+(objective.x-eyepiece.x)*(wallY-objective.y)/(objective.y-eyepiece.y);
 assert(wallX>1026/1448*480&&wallX<1073/1448*480&&wallY>403/700*232&&wallY<491/700*232,'optical axis must enter lower window glass');
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
 const page=await browser.newPage({viewport:{width:412,height:915},deviceScaleFactor:1,isMobile:true,hasTouch:true}),external=[],errors=[],requests=[];
 const url=process.env.LAB_URL||'http://127.0.0.1:8778/';
 page.on('pageerror',e=>errors.push(String(e)));page.on('request',req=>{requests.push(req.url());if(!req.url().startsWith(url))external.push(req.url());});
 // Simulate an installation with legacy candle state so removal isn't only true on fresh sessions.
 await page.addInitScript(()=>{if(!localStorage.getItem('bookhaven-lab-state'))localStorage.setItem('bookhaven-lab-state',JSON.stringify({candle:true}));});
 await page.goto(url+'prototype/');await page.waitForFunction(()=>window.bookhavenQA?.ready);await page.waitForTimeout(250);
 const snap=()=>page.evaluate(()=>window.bookhavenQA.snapshot());
 const roi=()=>page.evaluate(()=>{const ctx=document.querySelector('#scene').getContext('2d');const pixels=(x,y,w,h)=>Array.from(ctx.getImageData(x,y,w,h).data);return{fire:pixels(8,156,57,66),steam:pixels(54,323,31,45),telescope:pixels(360,151,110,144),formerCandle:pixels(427,300,30,95)}});
 const delta=(a,b)=>a.reduce((n,v,i)=>n+(Math.abs(v-b[i])>7?1:0),0)/a.length;
 const first=await snap(),p1=await roi();await page.locator('#scene').screenshot({path:'captures/r8-environment/room-visible.png'});await page.waitForTimeout(400);
 const second=await snap(),p2=await roi();await page.locator('#scene').screenshot({path:'captures/r8-environment/room-moving.png'});
 assert.equal(first.steamMotion.source,'procedural advecting vapor');assert.equal(first.fireMotion.source,'Flow');assert.notEqual(first.fireMotion.frame,second.fireMotion.frame);assert(delta(p1.fire,p2.fire)>.015);assert(delta(p1.steam,p2.steam)>.005);
 assert.deepEqual(first.roomLayout,layout);
 assert(!('candle' in first.config));assert(!('candleMotion' in first));assert(!requests.some(u=>/\/props\/candle|flow-effects-candle|\/effects\/candle_flame/.test(u)));
 await page.locator('#settings').tap();await page.getByLabel('Movimiento ambiental').uncheck();await page.getByLabel('Chimenea').uncheck();await page.getByText('Volver a la sala').tap();await page.waitForTimeout(150);const off=await snap(),offROI=await roi();
 assert.equal(off.fireMotion.source,'disabled');assert(delta(p2.fire,offROI.fire)>.05);assert.equal(off.steamMotion.particles,0);await page.locator('#scene').screenshot({path:'captures/r8-environment/fire-off.png'});
 const seed=await page.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')));assert(!('candle' in seed));
 await page.locator('#decorate').tap();assert.equal(await page.getByText('Vela').count(),0);await page.getByText('Telescopio · Visible').tap();await page.getByText('Cerrar y aplicar').tap();await page.waitForTimeout(120);
 const telescopeOff=await roi();assert(delta(offROI.telescope,telescopeOff.telescope)>.05);await page.locator('#scene').screenshot({path:'captures/r8-environment/telescope-off.png'});
 const oldCandle=await page.evaluate(async()=>{const {FOOTPRINTS,collisionAt}=await import('/prototype/scene-world.mjs');return {colliderExists:FOOTPRINTS.some(x=>x.name==='candle'),test:collisionAt(438,386,{candle:true})}});
 assert(!oldCandle.colliderExists);assert.equal(oldCandle.test,null);
 assert.equal(errors.length,0,errors.join('\n'));assert.equal(external.length,0);
 const result={verdict:'PASS actual Chromium mobile visual/geometry and controls',objective,eyepiece,rayHitsWindow:{x:wallX,y:wallY},fireFrames:[first.fireMotion.frame,second.fireMotion.frame],visibleChannelChange:{fire:delta(p1.fire,p2.fire),steam:delta(p1.steam,p2.steam),extinguishedFire:delta(p2.fire,offROI.fire),telescopeToggle:delta(offROI.telescope,telescopeOff.telescope)},candle:{legacySettingRemoved:true,decoratorAbsent:true,drawAbsent:true,requests:0,collider:oldCandle.colliderExists},errors,external};
 fs.writeFileSync('captures/r8-environment/qa.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
