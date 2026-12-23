const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{const b=await chromium.launch({executablePath:await require('@sparticuz/chromium').default.executablePath(),headless:true,args:require('@sparticuz/chromium').default.args});try{
const page=await b.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:1});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>errors.push(r.url()+' '+r.failure()?.errorText));
await page.goto('http://127.0.0.1:4180/prototype/');await page.waitForFunction(()=>window.bookhavenQA?.ready&&document.querySelectorAll('.scene-hotspot').length===7);
await page.locator('#settings').tap();await page.getByLabel('Movimiento ambiental').uncheck();await page.locator('#close').tap();
const menu=page.locator('#sceneContextMenu'),cv=page.locator('#scene'),snap=()=>page.evaluate(()=>window.bookhavenQA.snapshot());
const touch=async(x,y)=>{const r=await cv.boundingBox();await page.touchscreen.tap(r.x+x*r.width/480,r.y+y*r.height/570);};
const target=async id=>{await page.waitForFunction(id=>window.bookhavenQA.snapshot().contextTarget===id,id);assert.equal(await menu.getAttribute('data-target'),id);};
const noMarkers=async()=>assert.equal(await page.locator('.scene-hotspot').evaluateAll(els=>els.filter(x=>getComputedStyle(x).opacity!=='0'||getComputedStyle(x).pointerEvents!=='none').length),0);
await noMarkers();await page.screenshot({path:'captures/r20/gryffindor-clean.png'});
await touch(190,350);await target('massiel');await page.waitForTimeout(400);await page.screenshot({path:'captures/r20/massiel-direct.png'});
await touch(365,410);await target('mushu');assert.equal(await menu.locator('[data-context-action=read]').count(),0);assert.equal(await menu.locator('[data-context-action=pet]').count(),1);await page.waitForTimeout(350);await page.screenshot({path:'captures/r20/mushu-switch.png'});
await touch(42,180);await target('fireplace');assert.equal(await menu.locator('[data-context-action=pet]').count(),0);
await page.waitForTimeout(350);await menu.locator('[data-context-action=fire-toggle]').tap();assert.equal((await snap()).config.fire,false);await touch(42,180);await target('fireplace');await page.waitForTimeout(350);await menu.locator('[data-context-action=fire-toggle]').tap();assert.equal((await snap()).config.fire,true);
await touch(190,350);await target('massiel');await touch(470,530);await page.waitForFunction(()=>window.bookhavenQA.snapshot().contextTarget===null);await noMarkers();
await touch(190,350);await target('massiel');await touch(190,350);await page.waitForFunction(()=>window.bookhavenQA.snapshot().contextTarget===null);
await page.locator('#character').tap();
for(const [name,id] of [['Ravenclaw','ravenclaw'],['Hufflepuff','hufflepuff'],['Slytherin','slytherin']]){
 await page.getByRole('button',{name,exact:true}).tap();await page.waitForFunction(id=>document.querySelector('.wardrobe-vfx').dataset.outfit===id,id);await page.locator('.wardrobe-equip').tap();await page.waitForFunction(id=>window.bookhavenQA.snapshot().wardrobeId===id&&window.bookhavenQA.snapshot().houseWall===id,id);
 await page.locator('#room').tap();await page.waitForTimeout(300);assert.equal(await page.locator('#realmLabel').textContent(),name.toUpperCase());await noMarkers();
 await page.screenshot({path:'captures/r20/'+id+'-room.png'});await touch(190,350);await target('massiel');assert.equal(await menu.getAttribute('data-theme'),id);await page.waitForTimeout(350);await menu.locator('.scene-radial-center').tap();await noMarkers();await page.locator('#character').tap();
}
await page.locator('#room').tap();await page.reload();await page.waitForFunction(()=>window.bookhavenQA?.ready&&window.bookhavenQA.snapshot().houseWall==='slytherin');
assert.equal(await page.locator('#realmLabel').textContent(),'SLYTHERIN');
await page.locator('#decorate').tap();await page.getByRole('button',{name:'Telescopio · Visible'}).tap();await page.locator('#room').tap();await touch(407,240);assert.notEqual((await snap()).contextTarget,'telescope');
const result=await page.evaluate(async()=>{
 const {createHouseWallRenderer,BANNER_PATCH}=await import('/prototype/house-wall.mjs');
 const get=src=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=src;});
 const [base,clean,atlas]=await Promise.all(['room','room-wall-clean','house-banners'].map(f=>get('/assets/backgrounds/'+f+'.png')));
 const r=createHouseWallRenderer(base,clean,atlas),c=document.createElement('canvas');c.width=1448;c.height=1086;const q=c.getContext('2d',{willReadFrequently:true});q.drawImage(base,0,0);const original=q.getImageData(0,0,c.width,c.height).data;
 const stats=[];
 for(const id of ['gryffindor-base','ravenclaw','hufflepuff','slytherin','casual']){
  q.clearRect(0,0,c.width,c.height);q.drawImage(r.paint(id).image,0,0);const data=q.getImageData(0,0,c.width,c.height).data;let inside=0,outside=0;
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=(y*c.width+x)*4;if(data[i]!==original[i]||data[i+1]!==original[i+1]||data[i+2]!==original[i+2]){if(x>=BANNER_PATCH.x&&x<BANNER_PATCH.x+BANNER_PATCH.w&&y<BANNER_PATCH.h)inside++;else outside++;}}
  stats.push({id,inside,outside});
 }
 q.clearRect(0,0,c.width,c.height);q.drawImage(r.paint('casual').image,0,0);return {stats,casual:c.toDataURL('image/png').split(',')[1]};
});
assert(result.stats.every(s=>s.outside===0));assert.equal(result.stats[0].inside,0);assert(result.stats.slice(1).every(s=>s.inside>10000));fs.writeFileSync('captures/r20/muggle-wall-preview.png',Buffer.from(result.casual,'base64'));
assert.deepEqual(errors,[]);console.log(JSON.stringify({status:'PASS',noPersistentControls:true,tapSwitch:true,tapToggle:true,blankDismiss:true,fire:true,housePersistence:true,hiddenProp:true,bannerPixels:result.stats,casualRenderer:true,casualEquip:false,errors},null,2));
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
