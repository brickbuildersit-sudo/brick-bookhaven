const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({executablePath:await require('@sparticuz/chromium').default.executablePath(),headless:true,args:require('@sparticuz/chromium').default.args});try{
const page=await b.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:1});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>errors.push(r.url()+' '+r.failure()?.errorText));
await page.goto('http://127.0.0.1:4178/prototype/?panel=vestuario');await page.waitForFunction(()=>window.bookhavenQA?.ready);
await page.waitForTimeout(700);await page.screenshot({path:'captures/r17/wardrobe.png'});
assert.equal(await page.locator('.wardrobe-choice').count(),5);
for(const [name,id] of [['Ravenclaw','ravenclaw'],['Hufflepuff','hufflepuff'],['Slytherin','slytherin'],['Gryffindor','gryffindor-base']]){
 await page.getByRole('button',{name,exact:true}).click();
 await page.locator('.wardrobe-equip').click();await page.waitForFunction(id=>window.bookhavenQA.snapshot().wardrobeId===id,id);
 await page.waitForTimeout(750);assert.match(await page.locator('.wardrobe-status').innerText(),/equipado/);
 await page.locator('#room').click();await page.waitForTimeout(700);
 await page.screenshot({path:'captures/r17/room-'+id+'.png'});
 assert.equal(await page.evaluate(()=>window.bookhavenQA.snapshot().massielMotion.ready),true);
 await page.locator('#character').click();
}
await page.getByRole('button',{name:'Ropa de descanso',exact:true}).click();assert(await page.locator('.wardrobe-equip').isDisabled());
await page.getByRole('button',{name:'Slytherin',exact:true}).click();await page.locator('.wardrobe-equip').click();await page.reload();await page.waitForFunction(()=>window.bookhavenQA?.ready);
assert.equal(await page.evaluate(()=>window.bookhavenQA.snapshot().wardrobeId),'slytherin');
await page.locator('#room').click();await page.evaluate(()=>window.bookhavenQA.interact.tea());await page.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='drink',{},{timeout:15000});await page.waitForTimeout(1800);await page.screenshot({path:'captures/r17/drink-slytherin.png'});
await page.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='read',{},{timeout:15000});assert.equal(await page.evaluate(()=>window.bookhavenQA.snapshot().wardrobeId),'slytherin');
assert.deepEqual(errors,[]);console.log(JSON.stringify({status:'PASS',outfits:4,preview:1,persistence:true,drink:true,errors},null,2));
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
