const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{const b=await chromium.launch({executablePath:await require('@sparticuz/chromium').default.executablePath(),headless:true,args:require('@sparticuz/chromium').default.args});try{
const p=await b.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:1});let errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('requestfailed',r=>errors.push(r.failure()?.errorText+' '+r.url()));
await p.goto('http://127.0.0.1:4180/prototype/');await p.waitForFunction(()=>window.bookhavenQA?.ready&&window.bookhavenQA.snapshot().windowInteraction);
const snap=()=>p.evaluate(()=>bookhavenQA.snapshot());
const scene=p.locator('#scene');const tap=async(x,y)=>{const r=await scene.boundingBox();await p.touchscreen.tap(r.x+x*r.width/480,r.y+y*r.height/570);};
const menu=p.locator('#sceneContextMenu');const shot=name=>p.screenshot({path:'captures/r22/'+name+'.png'});
const toggle=async(label)=>{
 await tap(315,101);await p.waitForFunction(()=>bookhavenQA.snapshot().contextTarget==='window');
 assert.equal(await menu.locator('[data-context-action=window-toggle]').getAttribute('aria-label'),label);
 await p.waitForTimeout(300);await menu.locator('[data-context-action=window-toggle]').tap();
};
await p.locator('#settings').tap();await p.getByLabel('Movimiento ambiental').uncheck();await p.locator('#close').tap();
await shot('window-closed');
await toggle('Abrir ventana');await p.waitForFunction(()=>bookhavenQA.snapshot().windowInteraction.phase==='opening');await p.waitForTimeout(300);await shot('window-opening');
await p.waitForFunction(()=>bookhavenQA.snapshot().windowInteraction.phase==='open');await shot('window-open');
await p.waitForFunction(()=>bookhavenQA.snapshot().windowInteraction.flight==='inside'&&bookhavenQA.snapshot().layers.includes('snitch-flight'));
assert((await snap()).windowInteraction.flightPoint);await p.waitForTimeout(700);await shot('window-snitch');
await toggle('Cerrar ventana');await p.waitForFunction(()=>bookhavenQA.snapshot().windowInteraction.phase==='closed');assert.equal((await snap()).windowInteraction.flight,'inside');await shot('window-trapped');
await toggle('Abrir ventana');await p.waitForFunction(()=>bookhavenQA.snapshot().windowInteraction.phase==='open');await p.waitForTimeout(2500);assert.equal((await snap()).windowInteraction.flight,'inside');await tap(315,101);await p.waitForFunction(()=>bookhavenQA.snapshot().contextTarget==='window');await p.waitForTimeout(350);await menu.locator('[data-context-action=snitch-release]').tap();await p.waitForFunction(()=>bookhavenQA.snapshot().windowInteraction.flight==='exiting');await shot('window-exiting');await p.waitForFunction(()=>bookhavenQA.snapshot().windowInteraction.flight==='outside');await shot('window-released');
await toggle('Cerrar ventana');await p.waitForFunction(()=>bookhavenQA.snapshot().windowInteraction.phase==='closed');
await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready&&bookhavenQA.snapshot().windowInteraction?.phase==='closed');
await tap(407,240);await p.waitForFunction(()=>bookhavenQA.snapshot().contextTarget==='telescope');assert.equal(await menu.locator('[data-context-action=observe]').count(),1);assert.equal(await menu.locator('[data-context-action=window-toggle]').count(),0);await p.waitForTimeout(350);await menu.locator('[data-context-action=observe]').tap();await p.getByRole('heading',{name:'Observatorio'}).waitFor();
assert.deepEqual(errors,[]);
console.log(JSON.stringify({status:'PASS',closedOpen:true,actualTouch:true,flightInside:true,trappedWhenClosed:true,reopeningAloneKeepsSnitch:true,explicitRelease:true,windowStatePersisted:true,telescopeDistinct:true,noErrors:true},null,2));
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
