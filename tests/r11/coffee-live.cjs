const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
const b=await chromium.launch({executablePath:await require('@sparticuz/chromium').default.executablePath(),headless:true,args:['--no-sandbox']});
const p=await b.newPage({viewport:{width:412,height:915},deviceScaleFactor:1,isMobile:true,hasTouch:true});
let errors=[],external=[];p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:8781/'))external.push(r.url())});
await p.goto('http://127.0.0.1:8781/prototype/');await p.waitForFunction(()=>window.bookhavenQA?.ready);await p.locator('#settings').tap();await p.getByLabel('Movimiento ambiental').uncheck();await p.locator('#close').tap();
const snap=()=>p.evaluate(()=>window.bookhavenQA.snapshot()),evidence={};
evidence.idleBefore=await snap();assert(evidence.idleBefore.cupVisible);await p.screenshot({path:'captures/r11-coffee-idle-before.png'});
const r=await p.locator('#scene').boundingBox();await p.touchscreen.tap(r.x+65*r.width/480,r.y+385*r.height/570);await p.locator('[data-context-action=drink]').tap();
for(const [label,frame] of [['start',0],['reach',28],['sip',62],['return',106],['last',113]]){
 await p.waitForFunction(f=>{let s=window.bookhavenQA.snapshot();return s.mode==='drink'&&s.massielMotion?.frame>=f&&s.massielMotion?.clip==='massiel/drink';},frame,{timeout:10000});
 let q=await snap();assert.equal(q.cupVisible,false);assert.equal(q.steamMotion.enabled,false);assert.equal(q.massielMotion.mesh,false);evidence[label]=q;await p.screenshot({path:'captures/r11-coffee-'+label+'.png'});
}
await p.waitForFunction(()=>window.bookhavenQA.snapshot().mode==='read'&&window.bookhavenQA.snapshot().cupVisible===true,{},{timeout:10000});evidence.idleAfter=await snap();await p.screenshot({path:'captures/r11-coffee-idle-after.png'});
assert.equal(errors.length,0);assert.equal(external.length,0);fs.writeFileSync('captures/r11-coffee-live-qa.json',JSON.stringify({evidence,errors,external},null,2));await b.close();console.log('PASS real live canvas drink; exact ownership and restored static mug, sampled start/reach/sip/return/end');
})().catch(e=>{console.error(e);process.exit(1)});
