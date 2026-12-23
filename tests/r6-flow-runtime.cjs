// Synthetic transparent atlases used only to test actual R6 runtime/state logic.
// Not art or actual generated video evidence.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await browser.newPage({viewport:{width:412,height:915},deviceScaleFactor:1,hasTouch:true,isMobile:true});
 const {collisionAt}=await import('../prototype/scene-world.mjs');
 const errors=[],external=[],requests=[];p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{requests.push(r.url());if(!r.url().startsWith('http://127.0.0.1:8768/'))external.push(r.url())});
 const keys=['massiel/read','massiel/page','massiel/drink','massiel/look','massiel/adjust','mushu/idle','mushu/walk','mushu/jump','mushu/land','mushu/ask','mushu/sleep','mushu/rise','mushu/sit','mushu/rest_to_sleep','mushu/wake','pair/pet','effects/fire','effects/candle','effects/steam','effects/window'];
 const clips=Object.fromEntries(keys.map(key=>[key,{file:'fixture-alpha.webp',count:4,cols:4,w:32,h:32,anchor:[16,25],displayHeight:key.startsWith('mushu/')?140:key.startsWith('effects/')?40:293,contentHeight:20,duration:key==='mushu/jump'?.75:key==='pair/pet'?1.1:key==='mushu/ask'?.35:.6,loop:/\/(read|idle|walk|sleep|fire|candle|steam|window)$/.test(key),stride:30,facing:'left',mirrorSafe:true}]));
 await p.route('**/motion-assets/flow-manifest.json',r=>r.fulfill({json:{schema:1,clips}}));
 await p.route('**/motion-assets/fixture-alpha.webp',r=>r.fulfill({path:'tests/fixtures/flow-alpha.webp',contentType:'image/webp'}));
 await p.goto('http://127.0.0.1:8768/prototype/');await p.waitForFunction(()=>window.bookhavenQA?.ready);await p.waitForTimeout(200);
 const grab=()=>p.evaluate(()=>window.bookhavenQA.snapshot());
 let initial=await grab();assert.equal(initial.massielMotion.source,'Flow');assert.equal(initial.mushuMotion.source,'Flow');assert.equal(initial.fireMotion.source,'Flow');assert.equal(initial.requiredMissing.length,0,JSON.stringify(initial.requiredMissing));assert.equal(initial.motion.errors&&Object.keys(initial.motion.errors).length,0);
 // Disable only autonomous environmental motion, not user-directed gestures.
 await p.locator('#settings').tap();await p.getByLabel('Movimiento ambiental').uncheck();await p.locator('#close').tap();
 const rect=await p.locator('#scene').boundingBox();
 await p.locator('#scene').tap({position:{x:rect.width*95/480,y:rect.height*245/570}});
 const samples=[],chairs=[];
 const deadline=Date.now()+18000;
 while(Date.now()<deadline){
   let s=await grab();samples.push({t:s.t,cat:s.cat,layers:s.layers,mode:s.mode,mushuMotion:s.mushuMotion});
   if(s.cat.state==='walk')assert.equal(collisionAt(s.cat.x,s.cat.y,s.config),null);
   if(s.cat.state==='jump'){
    assert(s.layers.indexOf('chair-back')<s.layers.indexOf('mushu-rear'));
    assert(s.layers.indexOf('mushu-rear')<s.layers.indexOf('chair-front-occlusion'));
    assert(s.layers.indexOf('chair-front-occlusion')<s.layers.indexOf('massiel'));
    assert.equal(s.cat.depth,'behind');chairs.push(s);
   }
   if(s.cat.onChair&&s.cat.state==='chair'&&!s.cat.route)break;
   await p.waitForTimeout(45);
 }
 let chair=await grab();assert(chair.cat.onChair&&chair.cat.state==='chair',JSON.stringify(chair.cat));assert(chairs.length>1);assert.equal(chair.collisions.length,0);
 const rising=samples.filter(s=>s.cat.state==='rise'),sitting=samples.filter(s=>s.cat.state==='sit');assert(rising.length>2);assert(sitting.length>2);assert(rising.every(s=>s.cat.x===rising[0].cat.x&&s.cat.y===rising[0].cat.y));assert(sitting.every(s=>s.cat.x===sitting[0].cat.x&&s.cat.y===sitting[0].cat.y));
 // User tap pet while on the chair: descent, east aisle, reserved contact zone.
 await p.locator('#pet').tap();await p.locator('#pet').tap();
 const limit=Date.now()+18000;let sawAsk=false,contact=null,exitRoute=[];
 while(Date.now()<limit){
  let s=await grab();exitRoute.push({t:s.t,cat:s.cat,layers:s.layers,mode:s.mode});
  if(s.cat.state==='walk')assert.equal(collisionAt(s.cat.x,s.cat.y,s.config),null);
  if(s.cat.state==='ask')sawAsk=true;
  if(s.mode==='pet'&&s.massielMotion?.clip==='pair/pet'){contact=s;break;}await p.waitForTimeout(40);
 }
 assert(contact,'no contact');assert(sawAsk,'no ask phase');assert.equal(contact.cat.onChair,false);assert.equal(contact.cat.x,386);assert.equal(contact.cat.y,456);assert.equal(contact.action.paired,true);assert.equal(contact.massielMotion.clip,'pair/pet');assert.deepEqual(contact.layers.filter(x=>/mushu|massiel|pair/.test(x)),['pair-contact']);
 await p.locator('#pet').tap();await p.locator('#tea').tap();await p.locator('#tea').tap();
 await p.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='drink'&&window.bookhavenQA.snapshot().massielMotion?.clip==='massiel/drink',{},{timeout:5000});let tea=await grab();
 assert.equal(tea.massielMotion.clip,'massiel/drink');assert.equal(tea.events.filter(e=>e.name==='contact:begin').length,1);
 await p.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='read');
 let end=await grab();assert.equal(end.events.filter(e=>e.name==='massiel:drink').length,1);assert.equal(end.collisions.length,0);
 // Reader entry point still works, and page changes drive separate authored action.
 await p.locator('#openbook').tap();await p.getByText('Siguiente ›').tap();await p.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='page'&&window.bookhavenQA.snapshot().massielMotion?.clip==='massiel/page');
 let page=await grab();assert.equal(page.page,1);assert.equal(page.massielMotion.clip,'massiel/page');await p.getByText('Marcar página').tap();await p.locator('#close').tap();
 await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready);let persisted=await grab();assert.equal(persisted.page,1);assert.equal(persisted.config.motion,false);
 // A decoration cannot disappear while the actor occupies its seat.
 await p.locator('#scene').tap({position:{x:rect.width*95/480,y:rect.height*245/570}});
 await p.waitForFunction(()=>{const q=window.bookhavenQA.snapshot();return q.cat.onChair&&q.cat.state==='chair'&&!q.cat.route},{},{timeout:18000});
 await p.locator('#decorate').tap();await p.getByText('Sillón · Visible').tap();
 let deferred=await grab();assert.equal(deferred.config.chair,true);assert.equal(deferred.pendingChairRemoval,true);
 await p.getByText('Cerrar y aplicar').tap();
 await p.waitForFunction(()=>{const s=window.bookhavenQA.snapshot();return !s.config.chair&&!s.cat.onChair&&!s.cat.transfer&&!s.cat.route},{},{timeout:18000});
 let removed=await grab();assert.equal(removed.collisions.length,0);
 assert.equal(errors.length,0,errors.join('\n'));assert.equal(external.length,0,external.join('\n'));assert.equal(requests.some(u=>/rigby|walk_rig|caress_rig|motion-assets\/manifest.json/.test(u)),false);
 fs.mkdirSync('captures',{recursive:true});fs.writeFileSync('captures/r6-runtime-fixture-qa.json',JSON.stringify({verdict:'PASS synthetic runtime fixture only; not art, not Android',initial,samples,chair,exitRoute,contact,tea,end,persisted,deferred,removed,errors,external},null,2));
 console.log('PASS fixture: validated clip loader, collision-free east aisle, rear chair layering, descent, ask, pair contact, de-duplicated gestures, reader persistence, no external requests');await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
