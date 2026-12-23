const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch({executablePath:await require('@sparticuz/chromium').default.executablePath(),headless:true,args:require('@sparticuz/chromium').default.args});const p=await b.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:1});try{
await p.goto('http://127.0.0.1:4180/prototype/');await p.waitForFunction(()=>window.bookhavenQA?.ready);await p.locator('#settings').tap();await p.getByLabel('Movimiento ambiental').uncheck();await p.locator('#close').tap();
await p.evaluate(()=>{window.debugEvents=[];document.addEventListener('pointerup',e=>debugEvents.push({event:'up',tag:e.target.tagName,id:e.target.id,x:e.clientX,y:e.clientY}),true);document.addEventListener('pointerdown',e=>debugEvents.push({event:'down',tag:e.target.tagName,id:e.target.id,x:e.clientX,y:e.clientY}),true);});
for(const [x,y] of [[190,350],[365,410],[42,180]]){
 const r=await p.locator('#scene').boundingBox();const pt={x:r.x+x*r.width/480,y:r.y+y*r.height/570};
 console.log('tap',pt,await p.evaluate(pt=>[document.elementFromPoint(pt.x,pt.y)?.outerHTML.slice(0,250),getComputedStyle(document.elementFromPoint(pt.x,pt.y)).pointerEvents],pt));
 await p.touchscreen.tap(pt.x,pt.y);await p.waitForTimeout(400);
 console.log(await p.evaluate(()=>({target:window.bookhavenQA.snapshot().contextTarget,events:window.debugEvents.slice(-4),gameEvents:window.bookhavenQA.snapshot().events.slice(-5)})));
}
await p.screenshot({path:'captures/r20/debug-switch.png'});
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
