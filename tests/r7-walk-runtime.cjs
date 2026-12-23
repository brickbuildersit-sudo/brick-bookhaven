const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 let b=await chromium.launch({executablePath:await require('@sparticuz/chromium').default.executablePath(),headless:true,args:['--no-sandbox']});
 let p=await b.newPage({viewport:{width:412,height:915},deviceScaleFactor:1,isMobile:true,hasTouch:true});
 const errors=[],external=[];p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:8771/'))external.push(r.url());});
 await p.goto('http://127.0.0.1:8771/prototype/');await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#settings').tap();await p.getByLabel('Movimiento ambiental').uncheck();await p.locator('#close').tap();
 const grab=()=>p.evaluate(()=>window.bookhavenQA.snapshot());let before=await grab();
 let r=await p.locator('#scene').boundingBox();await p.locator('#scene').tap({position:{x:r.width*95/480,y:r.height*245/570}});
 await p.waitForFunction(()=>!!window.bookhavenQA.snapshot().locomotionBlocked);
 await p.waitForTimeout(1500);let after=await grab();
 assert.equal(after.cat.x,before.cat.x);assert.equal(after.cat.y,before.cat.y);assert.equal(after.cat.state,'rest');assert.equal(after.cat.route,null);assert.equal(after.collisions.length,0);
 assert(after.events.some(e=>e.name==='route:blocked'));assert(!after.events.some(e=>e.name==='mushu:walk'||e.name==='mushu:jump'));
 await p.screenshot({path:'captures/r7-chair-blocked-honestly.png'});
 // Direct contact remains a real animation at the already aligned pair anchor.
 await p.locator('#pet').tap();await p.waitForFunction(()=>window.bookhavenQA.snapshot().massielMotion?.clip==='pair/pet',{},{timeout:15000});
 let pet=await grab();assert(pet.action.paired);assert.equal(pet.cat.x,before.cat.x);assert.equal(pet.cat.y,before.cat.y);
 assert.equal(errors.length,0,errors.join('\n'));assert.equal(external.length,0);
 fs.writeFileSync('captures/r7-walk-runtime-qa.json',JSON.stringify({verdict:'PASS gate: no fake depth movement; not proof of real directional gait',before,after,pet,errors,external},null,2));await b.close();console.log('PASS real app: unsupported chair/depth movement does not execute; real pair stays available');
})().catch(e=>{console.error(e);process.exit(1)});
