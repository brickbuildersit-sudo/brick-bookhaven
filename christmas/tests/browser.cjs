const {chromium}=require('playwright'), sp=require('@sparticuz/chromium').default,assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{const browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});try{for(const [w,h,reduced] of [[393,852,'no-preference'],[320,568,'reduce'],[1440,1024,'no-preference']]){
 const context=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,reducedMotion:reduced});let errors=[],external=[];const page=await context.newPage();await page.emulateMedia({reducedMotion:reduced});page.on('pageerror',x=>errors.push(x.message));page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://127.0.0.1:4173/'))external.push(r.url())});
 await page.goto('http://127.0.0.1:4173/');await page.locator('h1').waitFor();await page.waitForTimeout(1000);assert.equal(await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches),reduced==='reduce');
 const box=await page.locator('.stage').boundingBox();const form=await page.locator('.gate-form').boundingBox();assert.ok(box.width<=w+.2&&form.y>=0);assert.ok(form.width>170);assert.ok(await page.locator('input').isVisible());assert.equal(await page.locator('.digits').count(),4);
 // Sample all three independent regions of effect canvas in scene coordinates.
 const regions=()=>page.evaluate(()=>{const c=document.querySelector('canvas.effects'),n=document.querySelector('canvas.snow'),s=c.width/1024;return [[c,80,210,65,135],[c,805,265,110,145],[n,510,0,514,316]].map(([canvas,a,b,w,h])=>{const d=canvas.getContext('2d').getImageData(Math.floor(a*s),Math.floor(b*s),Math.floor(w*s),Math.floor(h*s)).data;let hash=0,alpha=0;for(let i=0;i<d.length;i++){hash=(Math.imul(hash,31)+d[i])|0;if(i%4===3)alpha+=d[i]}return{hash,alpha}})});
 // Verify actual snow canvas pixels, not only CSS or a screenshot: no interior,
 // no frame, no ornaments and no title bounds may contain visible snow.
 const {GLASS_APERTURES}=await import('../window-layers.mjs');
 const audit=()=>page.evaluate(rects=>{
  const c=document.querySelector('canvas.snow'),stage=document.querySelector('.stage'),b=stage.getBoundingClientRect(),s=c.width/1024;
  const dat=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
  const clearance=[...stage.querySelectorAll('.header p,.header h1')].flatMap(el=>{const r=document.createRange();r.selectNodeContents(el);return [...r.getClientRects()].map(t=>[(t.left-b.left)*1024/b.width,(t.top-b.top)*1024/b.width,t.width*1024/b.width,t.height*1024/b.width])});
  const inside=(x,y,[a,b,w,h])=>x>=a&&x<=a+w&&y>=b&&y<=b+h;
  let outside=0,overTitle=0,visible=0;
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){if(!dat[(y*c.width+x)*4+3])continue;visible++;const px=(x+.5)/s,py=(y+.5)/s;if(!rects.some(r=>inside(px,py,[r[0]-2,r[1]-2,r[2]+4,r[3]+4])))outside++;if(clearance.some(r=>inside(px,py,r)))overTitle++}
  const fg=getComputedStyle(document.querySelector('.scene-foreground')),snow=getComputedStyle(c),out=getComputedStyle(document.querySelector('.scene'));
  return {outside,overTitle,visible,mask:fg.maskImage.startsWith('url('),order:Number(out.zIndex)<Number(snow.zIndex)&&Number(snow.zIndex)<Number(fg.zIndex)};
 },GLASS_APERTURES);
 for(let i=0;i<4;i++){const q=await audit();assert.equal(q.outside,0);assert.equal(q.overTitle,0);assert.ok(q.visible>0&&q.mask&&q.order);await page.waitForTimeout(150);}
 console.log('PASS physical depth mask, zero snow pixels on frames or title',w);
 const a=await regions();const stateA=await page.locator('canvas.effects').evaluate(c=>({motion:c.dataset.motion,frames:c.dataset.frames,elapsed:c.dataset.elapsed,w:c.width,h:c.height}));await page.waitForTimeout(650);const b=await regions();const stateB=await page.locator('canvas.effects').evaluate(c=>({motion:c.dataset.motion,frames:c.dataset.frames,elapsed:c.dataset.elapsed,w:c.width,h:c.height}));console.log('motion',w,stateA,stateB);for(let i=0;i<3;i++){assert.ok(a[i].alpha>0&&b[i].alpha>0,'region rendered');if(reduced!=='reduce')assert.notEqual(a[i].hash,b[i].hash,'region '+i+' changes on active motion');}
 if(reduced==='reduce')assert.deepEqual(stateA,stateB);else assert.ok(Number(stateB.frames)>Number(stateA.frames));await page.getByRole('button',{name:'Pausar animación'}).click();const c=await regions();const f=await page.locator('canvas.effects').getAttribute('data-frames');await page.waitForTimeout(450);assert.equal(await page.locator('canvas.effects').getAttribute('data-frames'),f);
 if(reduced!=='reduce'){await page.getByRole('button',{name:'Reanudar animación'}).click();await page.waitForTimeout(500);const d=await regions();assert.ok(d.every((v,i)=>v.hash!==c[i].hash));}
 await page.screenshot({path:'/tmp/christmas-'+w+'.png'});
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS',w,h,reduced,'3 independent effects, pause, viewport, no network errors');
 if(w===393){await page.locator('#password').fill('fixture-only');const [response]=await Promise.all([page.waitForNavigation(),page.locator('.submit').click()]);assert.equal(response.status(),404);await page.locator('.hat').waitFor();assert.match(await page.locator('h1').innerText(),/Este regalo no es/);assert.equal(await page.locator('input').count(),0);await page.getByRole('link',{name:'Volver a la entrada'}).click();await page.locator('#password').waitFor();}
 await context.close();
 }}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
