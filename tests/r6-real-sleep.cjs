// Actual autonomous transitions, not synthetic. Start with a decorated room
// without chair to avoid forcing a long chair loop first.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage({viewport:{width:412,height:915},deviceScaleFactor:1,hasTouch:true,isMobile:true});
 const errors=[],external=[];p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:8770/'))external.push(r.url())});
 await p.addInitScript(()=>{localStorage.setItem('bookhaven-lab-state',JSON.stringify({motion:true,chair:false}));});
 await p.goto('http://127.0.0.1:8770/prototype/');await p.waitForFunction(()=>window.bookhavenQA?.ready);
 const grab=()=>p.evaluate(()=>window.bookhavenQA.snapshot());const samples=[];
 for(const k of ['rest_to_sleep','sleep','wake']){
  await p.waitForFunction(k=>window.bookhavenQA.snapshot().cat.state===k&&window.bookhavenQA.snapshot().mushuMotion?.clip==='mushu/'+k,k,{timeout:45000});
  let a=await grab();await p.waitForTimeout(300);let c=await grab();assert.equal(a.cat.x,c.cat.x);assert.equal(a.cat.y,c.cat.y);assert.equal(c.collisions.length,0);assert.equal(c.mushuMotion.source,'Flow');samples.push({label:k,...c});await p.screenshot({path:'captures/r6-real-'+k+'.png'});
 }
 assert.equal(errors.length,0,errors.join('\n'));assert.equal(external.length,0);
 fs.writeFileSync('captures/r6-real-sleep-qa.json',JSON.stringify({verdict:'PASS actual stationary autonomous sleep/wake',samples,errors,external},null,2));
 console.log('PASS actual sleep/rest_to_sleep/wake with fixed x/y and no external requests');await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
