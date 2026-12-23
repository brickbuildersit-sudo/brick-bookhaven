// Smoke test against actual manifest, without replacing any assets.
// Optional actions only run when corresponding real atlas is ready.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage({viewport:{width:412,height:915},deviceScaleFactor:1,isMobile:true,hasTouch:true});
const errors=[],external=[],requests=[];p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{requests.push(r.url());if(!r.url().startsWith('http://127.0.0.1:8769/'))external.push(r.url())});
await p.goto('http://127.0.0.1:8769/prototype/');await p.waitForFunction(()=>window.bookhavenQA?.ready);await p.waitForTimeout(250);
const grab=()=>p.evaluate(()=>window.bookhavenQA.snapshot());
const initial=await grab();assert(initial.loaded>25);assert.equal(initial.collisions.length,0);assert.equal(initial.massielMotion.mesh,false);assert.equal(initial.mushuMotion.mesh,false);
assert.equal(Object.keys(initial.motion.errors).length,0,JSON.stringify(initial.motion.errors));
fs.mkdirSync('captures',{recursive:true});await p.screenshot({path:'captures/r6-real-room.png',fullPage:true});
const samples=[{label:'initial',...initial}];
await p.locator('#settings').tap();await p.getByLabel('Movimiento ambiental').uncheck();await p.locator('#close').tap();
const rect=await p.locator('#scene').boundingBox();
await p.locator('#scene').tap({position:{x:rect.width*95/480,y:rect.height*245/570}});
if(initial.motion.available.includes('mushu/rise')){
 await p.waitForFunction(()=>window.bookhavenQA.snapshot().cat.state==='rise'&&window.bookhavenQA.snapshot().mushuMotion?.clip==='mushu/rise',{},{timeout:15000});
 let before=await grab();await p.waitForTimeout(350);let after=await grab();assert.equal(before.cat.x,after.cat.x);assert.equal(before.cat.y,after.cat.y);samples.push({label:'rise',...after});await p.screenshot({path:'captures/r6-real-rise.png'});
}
await p.waitForFunction(()=>window.bookhavenQA.snapshot().cat.state==='jump',{},{timeout:20000});await p.waitForTimeout(1300);
samples.push({label:'jump',...await grab()});await p.screenshot({path:'captures/r6-real-jump.png'});
if(initial.motion.available.includes('mushu/sit')){
 await p.waitForFunction(()=>window.bookhavenQA.snapshot().cat.state==='sit'&&window.bookhavenQA.snapshot().mushuMotion?.clip==='mushu/sit',{},{timeout:15000});
 let before=await grab();await p.waitForTimeout(350);let after=await grab();assert.equal(before.cat.x,after.cat.x);assert.equal(before.cat.y,after.cat.y);samples.push({label:'sit',...after});await p.screenshot({path:'captures/r6-real-sit.png'});
}
await p.waitForFunction(()=>{const q=window.bookhavenQA.snapshot();return q.cat.onChair&&q.cat.state==='chair'&&!q.cat.route},{},{timeout:30000});await p.waitForTimeout(100);samples.push({label:'chair',...await grab()});await p.screenshot({path:'captures/r6-real-chair.png'});
// Direct interaction is permitted with static pose fallback if clip unavailable;
// evidence identifies actual source rather than mislabeling as generated art.
await p.locator('#pet').tap();await p.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='pet'&&window.bookhavenQA.snapshot().massielMotion?.clip==='pair/pet',{},{timeout:30000});await p.waitForTimeout(200);samples.push({label:'pet',...await grab()});assert.equal(samples.at(-1).collisions.length,0);await p.screenshot({path:'captures/r6-real-pet.png'});
await p.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='read',{},{timeout:20000});
await p.locator('#tea').tap();await p.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='drink',{},{timeout:20000});await p.waitForTimeout(100);samples.push({label:'tea',...await grab()});await p.screenshot({path:'captures/r6-real-tea.png'});
await p.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='read',{},{timeout:20000});
await p.locator('#look').tap();await p.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='look',{},{timeout:10000});let windowA=await grab();await p.waitForTimeout(250);let windowB=await grab();
assert(windowA.windowMotion.frame!==windowB.windowMotion.frame,'cloud clip stationary despite user gesture');samples.push({label:'look',...windowB});await p.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='read',{},{timeout:10000});
// Verify real user entry to reader/import/mark and decoration persistence.
await p.locator('#openbook').tap();await p.getByText('Siguiente ›').tap();await p.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='page'&&window.bookhavenQA.snapshot().massielMotion?.clip==='massiel/page',{},{timeout:20000});
samples.push({label:'page',...await grab()});await p.getByText('Marcar página').tap();await p.locator('#close').tap();await p.screenshot({path:'captures/r6-real-page.png'});
await p.locator('#decorate').tap();await p.getByText('Telescopio · Visible').tap();await p.getByText('Cerrar y aplicar').tap();
await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready);await p.waitForTimeout(250);const end=await grab();assert.equal(end.page,1);assert.equal(end.config.telescope,false);
assert.equal(end.collisions.length,0);assert.equal(errors.length,0,errors.join('\n'));assert.equal(external.length,0);assert.equal(requests.some(u=>/rigby|walk_rig|caress_rig|motion-assets\/manifest.json/.test(u)),false);
fs.writeFileSync('captures/r6-real-runtime-qa.json',JSON.stringify({verdict:'PASS local runtime entry points (actual generated assets separately assessed); not Android or artistic approval',samples,end,errors,external},null,2));
console.log(JSON.stringify({status:'PASS local',clips:initial.motion.available,missing:initial.requiredMissing,errors,external,pet:samples.find(s=>s.label==='pet').massielMotion.source,page:samples.find(s=>s.label==='page').massielMotion.source},null,2));
await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
