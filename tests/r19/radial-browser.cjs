const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({executablePath:await require('@sparticuz/chromium').default.executablePath(),headless:true,args:require('@sparticuz/chromium').default.args});try{
const page=await b.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:1});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>errors.push(r.url()+' '+r.failure()?.errorText));
await page.goto('http://127.0.0.1:4179/prototype/');await page.waitForFunction(()=>window.bookhavenQA?.ready&&document.querySelectorAll('.scene-hotspot').length===7);
await page.locator('#settings').tap();await page.getByLabel('Movimiento ambiental').uncheck();await page.locator('#close').tap();
const menu=page.locator('#sceneContextMenu'),open=async id=>{await page.locator('[data-scene-object="'+id+'"]').tap();await menu.waitFor({state:'visible'});assert.equal(await menu.getAttribute('data-target'),id);};
const close=async()=>{await menu.locator('.scene-radial-center').tap();assert(await menu.isHidden());};
const records=[];
await page.screenshot({path:'captures/r19/room-markers.png'});
for(const [id,actions] of [['massiel',['read','page','audio','wardrobe']],['mushu',['pet','cat-info']],['fireplace',['fire-toggle']],['coffee',['drink','steam']],['window',['landscape']],['telescope',['observe']],['chair',['chair-cat']]]){
 await open(id);await page.waitForTimeout(650);
 assert.deepEqual(await menu.locator('[data-context-action]').evaluateAll(els=>els.map(el=>el.dataset.contextAction)),actions);
 assert.equal(await menu.locator('[data-context-action] .scene-medallion > svg').count(),actions.length);
 const visible=await menu.locator('[data-context-action]').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {id:el.dataset.contextAction,x:r.x,y:r.y,w:r.width,h:r.height,label:el.getAttribute('aria-label')}}));
 assert(visible.every(r=>r.w>=43.8&&r.h>=43.8&&r.label),JSON.stringify({id,visible}));records.push({id,visible});
 if(['massiel','mushu','fireplace'].includes(id))await page.screenshot({path:'captures/r19/'+id+'-red.png'});
 await close();
}
await open('fireplace');await menu.locator('[data-context-action=fire-toggle]').tap();assert.equal(await page.evaluate(()=>window.bookhavenQA.snapshot().config.fire),false);await open('fireplace');assert.equal(await menu.locator('[data-context-action=fire-toggle]').getAttribute('aria-label'),'Encender fuego');await menu.locator('[data-context-action=fire-toggle]').tap();assert.equal(await page.evaluate(()=>window.bookhavenQA.snapshot().config.fire),true);
await open('massiel');await menu.locator('[data-context-action=read]').tap();assert.equal(await page.locator('#sheetTitle').textContent(),'Lectura');await page.locator('#close').tap();
await open('massiel');await menu.locator('[data-context-action=wardrobe]').tap();assert.equal(await page.locator('#sheetTitle').textContent(),'Vestuario de Massiel');
for(const [name,id] of [['Ravenclaw','ravenclaw'],['Hufflepuff','hufflepuff'],['Slytherin','slytherin']]){
 await page.getByRole('button',{name,exact:true}).tap();await page.waitForFunction(id=>document.querySelector('.wardrobe-vfx').dataset.outfit===id,id);await page.locator('.wardrobe-equip').tap();await page.waitForFunction(id=>window.bookhavenQA.snapshot().wardrobeId===id,id);
 await page.locator('#room').tap();await page.waitForFunction(id=>document.querySelector('#sceneContextMenu').dataset.theme===id,id);
 await open('massiel');await page.waitForTimeout(400);assert.equal(await menu.getAttribute('data-theme'),id);await page.screenshot({path:'captures/r19/massiel-'+id+'.png'});await close();await page.locator('#character').tap();
}
await page.locator('#room').tap();await page.locator('#decorate').tap();const tel=page.getByRole('button',{name:'Telescopio · Visible'});await tel.tap();await page.locator('#room').tap();await page.waitForFunction(()=>!document.querySelector('[data-scene-object=telescope]'));assert.equal(await page.locator('[data-scene-object=telescope]').count(),0);
await open('mushu');await menu.locator('[data-context-action=pet]').tap();await page.waitForFunction(()=>window.bookhavenQA.snapshot().mushuMotion?.clip==='mushu/pet',{},{timeout:20000});await page.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='read',{},{timeout:20000});
await open('coffee');await menu.locator('[data-context-action=drink]').tap();await page.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='drink',{},{timeout:15000});await page.waitForFunction(()=>!document.querySelector('[data-scene-object=coffee]'));assert.equal(await page.locator('[data-scene-object=coffee]').count(),0);await page.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='read',{},{timeout:15000});
assert.deepEqual(errors,[]);console.log(JSON.stringify({status:'PASS',records,housePalette:true,fireToggle:true,reading:true,wardrobe:true,catPet:true,coffee:true,hiddenProp:true,errors},null,2));
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
