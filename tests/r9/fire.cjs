const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{const mod=await import('../../prototype/flame-field.mjs'),{width:w,height:h}=mod.FIRE_FIELD_SIZE;
 const fieldA=new Uint8ClampedArray(w*h*4),fieldB=new Uint8ClampedArray(w*h*4),fieldA2=new Uint8ClampedArray(w*h*4);
 const avg=(x,y)=>x.reduce((n,v,i)=>n+(Math.abs(v-y[i])>8?1:0),0)/x.length;
 mod.shadeField(fieldA,1.25);mod.shadeField(fieldB,1.48);mod.shadeField(fieldA2,1.25);
 assert.deepEqual(fieldA,fieldA2);assert(avg(fieldA,fieldB)>.07);assert(fieldA.some((v,i)=>i%4===3&&v>100));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:412,height:915},isMobile:true,hasTouch:true,deviceScaleFactor:1}),errors=[],external=[],requests=[];
 const url=process.env.LAB_URL||'http://127.0.0.1:8791/';
 page.on('pageerror',e=>errors.push(String(e)));page.on('request',r=>{requests.push(r.url());if(!r.url().startsWith(url))external.push(r.url())});
 await page.goto(url+'prototype/');await page.waitForFunction(()=>window.bookhavenQA?.ready);await page.waitForTimeout(300);
 const snapshot=()=>page.evaluate(()=>window.bookhavenQA.snapshot());
 const read=()=>page.evaluate(()=>Array.from(document.querySelector('#scene').getContext('2d').getImageData(7,153,58,70).data));
 const fireShot=async(name)=>{const result=await page.evaluate(()=>{const c=document.querySelector('#scene'),out=document.createElement('canvas');out.width=210;out.height=225;const ctx=out.getContext('2d');ctx.drawImage(c,0,107,82,125,0,0,210,225);return out.toDataURL('image/png').split(',')[1];});fs.writeFileSync('captures/r9-flame/'+name+'.png',Buffer.from(result,'base64'));};
 const initial=await snapshot(),a=await read();await fireShot('on-a');await page.locator('#scene').screenshot({path:'captures/r9-flame/room-on.png'});
 await page.waitForTimeout(400);const later=await snapshot(),b=await read();await fireShot('on-b');
 assert.equal(initial.fireMotion.source,'procedural thermal field');assert(initial.fireMotion.active);assert(later.fireMotion.time>initial.fireMotion.time);assert(avg(a,b)>.025);
 // Record actual game canvas in one continuous capture, with a crop of the
 // real fire region, not a synthetic flame-only render.
 const recording=page.evaluate(async()=>{const c=document.querySelector('#scene'),out=document.createElement('canvas');out.width=400;out.height=500;
  const ctx=out.getContext('2d'),stream=out.captureStream(30),rec=new MediaRecorder(stream,{mimeType:'video/webm'}),parts=[];
  rec.ondataavailable=e=>parts.push(e.data); let frameId;
  function draw(){ctx.drawImage(c,0,106,84,125,0,0,400,500);frameId=requestAnimationFrame(draw);}draw();rec.start();
  await new Promise(resolve=>setTimeout(resolve,6200));rec.stop();await new Promise(resolve=>rec.onstop=resolve);cancelAnimationFrame(frameId);stream.getTracks().forEach(x=>x.stop());
  const blob=new Blob(parts,{type:'video/webm'}),buf=new Uint8Array(await blob.arrayBuffer());let binary='';for(let i=0;i<buf.length;i+=32768)binary+=String.fromCharCode(...buf.subarray(i,i+32768));return btoa(binary);
 });
 await page.waitForTimeout(1450);
 await page.locator('#settings').tap();await page.getByLabel('Chimenea').uncheck();await page.getByText('Volver a la sala').tap();await page.waitForTimeout(650);
 await page.locator('#settings').tap();await page.getByLabel('Chimenea').check();await page.getByText('Volver a la sala').tap();
 const video=await recording;fs.writeFileSync('captures/r9-flame/real-fire-closeup.webm',Buffer.from(video,'base64'));
 await page.locator('#settings').tap();await page.getByLabel('Movimiento ambiental').uncheck();await page.getByText('Volver a la sala').tap();
 await page.waitForTimeout(150);const paused=await snapshot(),p1=await read();await page.waitForTimeout(240);const p2=await read();await fireShot('motion-paused');
 assert.equal(paused.fireMotion.active,false);assert.equal(paused.fireMotion.time,null);assert.equal(avg(p1,p2),0);assert(avg(a,p1)>.05);
 await page.locator('#settings').tap();await page.getByLabel('Chimenea').uncheck();await page.getByText('Volver a la sala').tap();await page.waitForTimeout(150);
 const off=await snapshot(),o=await read();assert.equal(off.fireMotion.source,'disabled');assert(avg(a,o)>.05);await fireShot('fire-off');await page.locator('#scene').screenshot({path:'captures/r9-flame/room-off.png'});
 const oldFireRequests=requests.filter(u=>/flow-effects-fire|\/assets\/effects\/fire_/.test(u));assert(!oldFireRequests.length,oldFireRequests.join('\n'));assert(!errors.length,errors.join('\n'));assert(!external.length,external.join('\n'));
 const result={verdict:'PASS real Chromium mobile runtime procedural flame',fieldDelta:avg(fieldA,fieldB),visibleDelta:avg(a,b),unlitDelta:avg(a,o),pausedStable:avg(p1,p2)===0,time:[initial.fireMotion.time,later.fireMotion.time],oldFireRequests,errors,external,videoBytes:fs.statSync('captures/r9-flame/real-fire-closeup.webm').size};
 fs.writeFileSync('captures/r9-flame/qa.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
