const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..'), port=process.env.R16_ENV_PORT||'4399',base='http://127.0.0.1:'+port+'/';
const server=spawn(process.execPath,[path.join(root,'server.cjs'),'--port',port],{stdio:['ignore','pipe','inherit']});
const captures=path.join(root,'captures/r16');
let browser;
(async()=>{
 await new Promise((r,j)=>{server.stdout.once('data',r);server.once('exit',j);server.once('error',j);});
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),args:['--no-sandbox','--enable-unsafe-swiftshader']});
 const p=await browser.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true});
 const errs=[],remote=[];
 p.on('pageerror',e=>errs.push(e.message));
 await p.route('**/*',route=>{
  const u=route.request().url();
  if(u.startsWith(base)||/^(data|blob):/.test(u))return route.continue();
  remote.push(u);return route.abort();
 });
 await p.goto(base+'prototype/');
 await p.waitForFunction(()=>window.bookhavenQA?.snapshot().windowMotion?.source==='procedural layered cloud field');
 const scene=p.locator('#scene'),shot=name=>scene.screenshot({path:path.join(captures,name+'.png')});
 const get=()=>p.evaluate(()=>{const {t,windowMotion,fireMotion}=window.bookhavenQA.snapshot();return {t,windowMotion,fireMotion};});
 async function patch(x,y,w,h,name){
   return p.evaluate(({x,y,w,h})=>{
     const canvas=document.querySelector('#scene'),ctx=canvas.getContext('2d');
     return Array.from(ctx.getImageData(x,y,w,h).data);
   },{x,y,w,h});
 }
 const checksum=data=>data.reduce((a,v,i)=>((a+Math.imul(v,i+1))>>>0),0);
 const waitFire=predicate=>p.waitForFunction(predicate,undefined,{timeout:15000});
 const tapFire=async text=>{
  const b=await scene.boundingBox();await p.touchscreen.tap(b.x+36*b.width/480,b.y+170*b.height/570);
  await p.getByRole('button',{name:text,exact:true}).tap();
 };
 await waitFire(()=>window.bookhavenQA?.snapshot().fireMotion?.phase==='lit');
 const first=await get(),sky1=await patch(253,39,150,41),castle1=await patch(355,106,39,26);
 await shot('hearth-lit');
 await tapFire('Apagar fuego');
 await waitFire(()=>{
  const e=window.bookhavenQA?.snapshot().fireMotion;return e?.phase==='extinguishing'&&e.flame<.8&&e.flame>.15;
 });
 const falling=await get();
 await waitFire(()=>{
  const e=window.bookhavenQA?.snapshot().fireMotion;return e?.phase==='embers'&&e.flame===0&&e.embers>.2&&e.smokePuffs>=4;
 });
 const smoke=await get();await shot('hearth-smoke-and-embers');
 await waitFire(()=>{
  const e=window.bookhavenQA?.snapshot().fireMotion;return e?.phase==='cold'&&e.embers===0&&e.smokePuffs===0;
 });
 const cold=await get();await shot('hearth-cold-logs');
 const sky2=await patch(253,39,150,41),castle2=await patch(355,106,39,26);
 assert.notEqual(checksum(sky1),checksum(sky2),'visible sky pixels change');
 assert.equal(checksum(castle1),checksum(castle2),'castle reference patch remains fixed');
 assert.ok(cold.windowMotion.layers[1].offset>first.windowMotion.layers[1].offset);
 assert.equal(cold.windowMotion.loop,false);assert.equal(cold.fireMotion.logs,true);
 assert.equal(smoke.fireMotion.flame,0);assert.ok(falling.fireMotion.light<first.fireMotion.light);
 await tapFire('Encender fuego');
 await waitFire(()=>{
  const e=window.bookhavenQA?.snapshot().fireMotion;return e?.phase==='lit'&&e.flame>.99;
 });
 const relit=await get();assert.ok(relit.fireMotion.active);
 await p.locator('#settings').tap();
 await p.getByRole('checkbox',{name:/Movimiento ambiental/}).uncheck();
 await p.getByRole('button',{name:'Cerrar',exact:true}).tap();
 const frozen1=await get();await p.waitForTimeout(400);const frozen2=await get();
 assert.equal(frozen2.windowMotion.time,frozen1.windowMotion.time);assert.equal(frozen2.fireMotion.active,false);
 assert.deepEqual(errs,[]);assert.deepEqual(remote,[]);
 const outcome={status:'PASS',viewport:'393x852 mobile Chromium',first,falling,smoke,cold,relit,
  pixels:{skyMoved:true,castlePatchFixed:true},reducedMotionFrozen:true,loggedErrors:errs,remote,physicalAndroid:'NOT_RUN'};
 fs.writeFileSync(path.join(captures,'environment-browser-qa.json'),JSON.stringify(outcome,null,2)+'\n');
 console.log(JSON.stringify({status:outcome.status,phases:[first,falling,smoke,cold,relit].map(x=>x.fireMotion.phase),pixels:outcome.pixels,reducedMotionFrozen:true}));
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(browser)await browser.close();server.kill();});
