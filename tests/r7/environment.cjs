const {chromium}=require('playwright'), assert=require('node:assert/strict'), fs=require('node:fs');
(async()=>{
 const {steamParticles,spriteAttachment,FIREPLACE}=await import('../../prototype/scene-effects.mjs');
 assert.equal(steamParticles(1,{enabled:false}).length,0);
 assert.notDeepEqual(steamParticles(1),steamParticles(1.016),'must evolve at sub-frame timing');
 assert(steamParticles(1).every(p=>Number.isFinite(p.x)&&p.y<0&&p.alpha>=0&&p.alpha<=1));
 assert.deepEqual(spriteAttachment([0,0,100,100],80,90,20,[50,0]),{x:80,y:70});
 assert(FIREPLACE.opening.length>=8);
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const p=await b.newPage({viewport:{width:412,height:915},deviceScaleFactor:1,isMobile:true,hasTouch:true}), errors=[],external=[], requests=[];
 const url=process.env.LAB_URL||'http://127.0.0.1:8769/';
 p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{requests.push(r.url());if(!r.url().startsWith(url))external.push(r.url())});
 await p.goto(url+'prototype/');await p.waitForFunction(()=>window.bookhavenQA?.ready);await p.waitForTimeout(400);
 const snap=()=>p.evaluate(()=>window.bookhavenQA.snapshot());
 const rois=()=>p.evaluate(()=>{const c=document.querySelector('#scene').getContext('2d');const get=(x,y,w,h)=>Array.from(c.getImageData(x,y,w,h).data);return {fire:get(14,155,44,37),candle:get(430,261,17,24),steam:get(54,323,31,45)};});
 const diff=(a,b)=>a.reduce((acc,v,i)=>acc+(Math.abs(v-b[i])>7?1:0),0)/a.length;
 fs.mkdirSync('captures/r7-effects',{recursive:true});
 const samples=[]; for(let i=0;i<8;i++){
  const s=await snap(),r=await rois();samples.push({s,r});await p.locator('#scene').screenshot({path:'captures/r7-effects/after-'+i+'.png'});await p.waitForTimeout(135);
 }
 const initial=samples[0].s, last=samples.at(-1).s;
 assert.equal(initial.steamMotion.source,'procedural advecting vapor');assert(initial.steamMotion.enabled);assert(initial.steamMotion.particles>5);
 assert.equal(initial.fireMotion.source,'Flow');assert.equal(initial.candleMotion.source,'Flow');
 assert.notEqual(initial.fireMotion.frame,last.fireMotion.frame);assert.notEqual(initial.candleMotion.frame,last.candleMotion.frame);
 const changing={};for(const k of Object.keys(samples[0].r)){changing[k]=Math.max(...samples.slice(1).map(q=>diff(samples[0].r[k],q.r[k])));assert(changing[k]>.005,k+' visible ROI not changing');}
 assert(!requests.some(u=>u.includes('flow-effects-steam')||u.includes('/assets/effects/steam.png')),'rejected baked S asset still loaded');
 await p.locator('#settings').tap();await p.getByLabel('Movimiento ambiental').uncheck();await p.getByText('Volver a la sala').tap();await p.waitForTimeout(100);
 const frozen1=await snap(),fr1=await rois();await p.waitForTimeout(350);const frozen2=await snap(),fr2=await rois();
 assert.equal(frozen1.fireMotion.frame,frozen2.fireMotion.frame);assert.equal(frozen1.candleMotion.frame,frozen2.candleMotion.frame);assert.equal(frozen2.steamMotion.particles,0);
 assert.equal(diff(fr1.fire,fr2.fire),0);assert.equal(diff(fr1.steam,fr2.steam),0);assert.equal(diff(fr1.candle,fr2.candle),0);
 await p.locator('#settings').tap();await p.getByLabel('Chimenea').uncheck();await p.getByText('Volver a la sala').tap();await p.waitForTimeout(100);const noFire=await snap(),offRois=await rois();assert.equal(noFire.fireMotion.source,'disabled');assert(diff(fr2.fire,offRois.fire)>.05,'off fireplace still showing baked fire');await p.locator('#scene').screenshot({path:'captures/r7-effects/fire-off.png'});
 await p.locator('#decorate').tap();await p.getByText('Vela · Visible').tap();await p.getByText('Cerrar y aplicar').tap();await p.waitForTimeout(100);assert.equal((await snap()).candleMotion.source,'disabled');await p.locator('#scene').screenshot({path:'captures/r7-effects/candle-off.png'});
 assert.equal(errors.length,0,errors.join('\n'));assert.equal(external.length,0);const result={verdict:'PASS local Chromium visual ROI + controls, not Android device nor artistic acceptance',changingPixelChannelFraction:changing,fireFrames:samples.map(x=>x.s.fireMotion.frame),candleFrames:samples.map(x=>x.s.candleMotion.frame),steamSamples:samples.map(x=>x.s.steamMotion),frozen:{fire:frozen2.fireMotion.frame,candle:frozen2.candleMotion.frame,steamParticles:frozen2.steamMotion.particles},errors,external,rejectedSteamLoaded:false};fs.writeFileSync('captures/r7-effects/qa.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exit(1)});
