const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:await require('@sparticuz/chromium').default.executablePath(),headless:true,args:['--no-sandbox']});
 const p=await browser.newPage({viewport:{width:412,height:915},deviceScaleFactor:1,isMobile:true,hasTouch:true});
 const errors=[],external=[];p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:8781/'))external.push(r.url());});
 await p.goto('http://127.0.0.1:8781/prototype/');await p.waitForFunction(()=>window.bookhavenQA?.ready);
 const snap=()=>p.evaluate(()=>window.bookhavenQA.snapshot());
 const tap=async(x,y)=>{const r=await p.locator('#scene').boundingBox();await p.touchscreen.tap(r.x+x*r.width/480,r.y+y*r.height/570)};
 const menu=p.locator('#sceneContextMenu');
 assert.equal(await p.locator('.quick').count(),0);assert.equal(await p.locator('#pet,#tea,#look').count(),0);assert.equal(await menu.isVisible(),false);
 await p.locator('#settings').tap();await p.getByLabel('Movimiento ambiental').uncheck();await p.locator('#close').tap();
 // Real character canvas tap, not private runtime method.
 await tap(365,377);await menu.waitFor({state:'visible'});assert.equal((await snap()).contextTarget,'mushu');
 assert.equal((await snap()).mode,'read');await p.waitForTimeout(250);await p.screenshot({path:'captures/r11-mushu-context.png'});
 await menu.locator('[data-context-action=pet]').tap();await p.waitForFunction(()=>window.bookhavenQA.snapshot().massielMotion?.clip==='pair/pet',{},{timeout:20000});
 let pet=await snap();assert.equal(pet.action.paired,true);assert.equal(await menu.isVisible(),false);await p.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='read');
 // Real coffee prop tap: pending action cannot misrepresent Massiel animation.
 await tap(65,385);await menu.waitFor({state:'visible'});assert.equal((await snap()).contextTarget,'coffee');const drink=menu.locator('[data-context-action=drink]');let coffee=null;
 await p.waitForTimeout(250);await p.screenshot({path:'captures/r11-coffee-context.png'});
 if(!(await drink.isDisabled())){
  await drink.tap();await p.waitForFunction(()=>{const s=window.bookhavenQA.snapshot();return s.mode==='drink'&&s.massielMotion?.clip==='massiel/drink'&&s.cupVisible===false},{},{timeout:20000});
  const first=await snap();await p.waitForTimeout(450);const later=await snap();assert.equal(later.cupVisible,false);assert.equal(later.steamMotion.enabled,false);assert.notEqual(later.massielMotion.frame,first.massielMotion.frame);assert.equal(later.massielMotion.mesh,false);
  await p.waitForTimeout(2050);const sip=await snap();assert.equal(sip.mode,'drink');assert.equal(sip.cupVisible,false);await p.screenshot({path:'captures/r11-coffee-drink.png'});await tap(65,385);assert.notEqual((await snap()).contextTarget,'coffee');
  await p.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='read'&&window.bookhavenQA.snapshot().cupVisible===true,{},{timeout:20000});coffee={first,later,sip,after:await snap()};await tap(65,385);await menu.waitFor({state:'visible'});
 }else assert.equal(await drink.isDisabled(),true);
 await menu.locator('[data-context-action=steam]').tap();
 await p.waitForFunction(()=>window.bookhavenQA.snapshot().steamBoostActive);let steam=await snap();assert.equal(steam.mode,'read');
 // Telescope actual mirror body. Opens local view; no phantom telescope action after removal.
 await tap(407,240);await menu.waitFor({state:'visible'});assert.equal((await snap()).contextTarget,'telescope');await p.waitForTimeout(250);await p.screenshot({path:'captures/r11-telescope-context.png'});
 await menu.locator('[data-context-action=observe]').tap();assert.equal(await p.locator('#sheetTitle').textContent(),'Observatorio');
 await p.locator('#close').tap();await p.locator('#decorate').tap();await p.getByText('Telescopio · Visible').tap();await p.locator('#close').tap();
 await tap(407,240);await p.waitForTimeout(120);assert.equal((await snap()).config.telescope,false);assert.notEqual((await snap()).contextTarget,'telescope');assert.equal(await menu.locator('[data-context-action=observe]').count(),0);
 // Chair only while installed; actual unavailable depth movement stays disabled.
 await tap(80,280);await menu.waitFor({state:'visible'});assert.equal((await snap()).contextTarget,'chair');assert.equal(await menu.locator('[data-context-action=chair-cat]').isDisabled(),true);
 await p.keyboard.press('Escape');assert.equal(await menu.isVisible(),false);
 await p.locator('#decorate').tap();await p.getByText('Sillón · Visible').tap();await p.locator('#close').tap();
 await tap(80,280);await p.waitForTimeout(120);assert.notEqual((await snap()).contextTarget,'chair');
 // Fireplace fixture stays present when fire off, and switches real effect.
 await tap(42,180);await menu.waitFor({state:'visible'});assert.equal((await snap()).contextTarget,'fireplace');await menu.locator('[data-context-action=fire-toggle]').tap();
 assert.equal((await snap()).config.fire,false);await tap(42,180);await menu.locator('[data-context-action=fire-toggle]').tap();assert.equal((await snap()).config.fire,true);
 await tap(190,350);await menu.waitFor({state:'visible'});assert.equal((await snap()).contextTarget,'book');
 await menu.locator('[data-context-action=read]').tap();assert.equal(await p.locator('#sheetTitle').textContent(),'Lectura');await p.locator('#close').tap();
 // Empty floor closes menu, never triggers object/actor action.
 await tap(365,377);await menu.waitFor({state:'visible'});await tap(473,540);assert.equal(await menu.isVisible(),false);
 assert.equal(errors.length,0,errors.join('\n'));assert.equal(external.length,0,external.join('\n'));
 fs.writeFileSync('captures/r11-context-menu-qa.json',JSON.stringify({verdict:coffee?'PASS actual authored drink, cup ownership and contextual actions':'PASS actual room contextual interaction; coffee character animation absent, no fake motion',pet,coffee,steam,end:await snap(),errors,external},null,2));await browser.close();console.log('PASS R11 contextual menu: real cat tap/pair, real cup/steam, telescope presence, fire toggle, no permanent buttons or external requests');
})().catch(e=>{console.error(e);process.exit(1)});
