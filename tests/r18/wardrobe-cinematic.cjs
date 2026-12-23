const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:await require('@sparticuz/chromium').default.executablePath(),args:require('@sparticuz/chromium').default.args,headless:true});
 const page=await browser.newPage({viewport:{width:393,height:852},deviceScaleFactor:1,isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('requestfailed',r=>errors.push(r.url()+' '+r.failure()?.errorText));
 try{
  await page.goto('http://127.0.0.1:4178/prototype/?panel=vestuario');await page.waitForFunction(()=>window.bookhavenQA?.ready&&document.querySelector('.wardrobe-vfx')?.dataset.garmentBounds);
  const canvas=page.locator('.wardrobe-vfx');
  const get=()=>canvas.evaluate(el=>({outfit:el.dataset.outfit,phase:el.dataset.phase,crest:el.dataset.crest,bounds:JSON.parse(el.dataset.garmentBounds),width:el.getBoundingClientRect().width,frame:Number(el.dataset.frame)}));
  await page.waitForTimeout(250);await page.screenshot({path:'captures/r18/gryffindor.png'});
  for(const [name,id] of [['Ravenclaw','ravenclaw'],['Hufflepuff','hufflepuff'],['Slytherin','slytherin'],['Ropa de descanso','casual']]){
   await page.getByRole('button',{name,exact:true}).click();
   await page.waitForFunction(id=>document.querySelector('.wardrobe-vfx').dataset.outfit===id,id);
   assert.equal((await get()).crest,id==='casual'?'none':id);
   await page.waitForTimeout(420);
   await page.screenshot({path:'captures/r18/spell-'+id+'.png'});
   await page.waitForFunction(()=>document.querySelector('.wardrobe-vfx').dataset.phase==='idle');
   const s=await get(),[left,top,width,height]=s.bounds;
   assert(Math.abs(left+width/2-s.width/2)<.1,'Equal horizontal alpha-bound margins');
   const a=await canvas.evaluate(el=>el.toDataURL());
   await page.waitForTimeout(420);assert.notEqual(await canvas.evaluate(el=>el.toDataURL()),a,'Idle animation changes pixels');
   await page.screenshot({path:'captures/r18/'+id+'.png'});
   if(id==='casual'){assert(await page.locator('.wardrobe-equip').isDisabled());continue;}
   await page.locator('.wardrobe-equip').click();
   await page.waitForFunction(id=>window.bookhavenQA.snapshot().wardrobeId===id,id);
   await page.waitForTimeout(450);await page.locator('#room').click();await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>window.bookhavenQA.snapshot().massielMotion.ready),true);await page.locator('#character').click();await page.waitForFunction(()=>document.querySelector('.wardrobe-vfx')?.dataset.garmentBounds);
  }
  await page.emulateMedia({reducedMotion:'reduce'});await page.getByRole('button',{name:'Gryffindor',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.wardrobe-vfx').dataset.outfit==='gryffindor-base'&&document.querySelector('.wardrobe-vfx').dataset.phase==='idle');
  await page.waitForTimeout(150);const staticFrame=await canvas.evaluate(el=>el.toDataURL());await page.waitForTimeout(160);assert.equal(await canvas.evaluate(el=>el.toDataURL()),staticFrame);
  assert.deepEqual(errors,[]);console.log(JSON.stringify({status:'PASS',houses:4,casualPreviewAnimated:true,centeredByAlpha:true,particleTransition:true,equip:true,reducedMotion:true,errors}));
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
