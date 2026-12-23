const {chromium}=require('playwright'),sp=require('@sparticuz/chromium').default,assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});try{
 for(const [width,height] of [[393,852],[320,568]]){
 const p=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 await p.route('**/prototype/test-fixture.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel=stylesheet href="style.css"><link rel=stylesheet href="scene-context.css"><link rel=stylesheet href="physical-shelf.css"><style>.app{height:100dvh;overflow:auto}</style><main class=app id=test></main>'}));
 await p.goto('http://127.0.0.1:4189/prototype/test-fixture.html');
 await p.evaluate(async()=>{const {mountShelf}=await import('/prototype/physical-shelf.mjs');window.make=n=>Array.from({length:n},(_,i)=>({id:'b'+i,title:'Libro '+(i+1)}));window.notices=[];new MutationObserver(()=>document.querySelectorAll('button:not([data-bh-control])').forEach(b=>b.dataset.bhControl='true')).observe(document.body,{childList:true,subtree:true});window.shelf=mountShelf(document.querySelector('#test'),make(0),{cabinetActions:()=>[{label:'Importar local',icon:'local',run:()=>{}}],onSelect:id=>notices.push(id),actions:()=>[{label:'Leer',icon:'read',run:()=>{}}]});});
 await p.waitForFunction(()=>shelf.getState().phase==='ready'&&shelf.getState().doorsOpen);
 const count=async(n,holes)=>{assert.equal(await p.locator('.physical-shelf-hit').count(),n);assert.equal(await p.locator('.physical-empty-slot').count(),holes);assert.equal(await p.locator('.physical-empty-slot[aria-hidden=true]').count(),holes);assert.equal(await p.locator('.physical-empty-slot button, .physical-empty-slot [tabindex]').count(),0);};
 const update=async(n,active=false,pending=0)=>p.evaluate(({n,active,pending})=>shelf.updateBooks(make(n),{importing:active,pendingCount:pending}),{n,active,pending});
 await count(0,12);await p.screenshot({path:'captures/r27/empty-'+width+'.png'});
 await update(1);await count(1,11);await p.getByRole('button',{name:'Abrir ficha de Libro 1',exact:true}).tap();await p.waitForFunction(()=>shelf.getState().selectedId==='b0'&&shelf.getState().phase==='inspecting');
 const old=await p.locator('.physical-book-object[data-location=inspection]').elementHandle();
 await update(11,true,8);await count(11,1);assert.equal(await p.locator('.physical-empty-slot[data-pending=true]').getAttribute('data-slot'),'11');assert.equal(await p.evaluate(()=>shelf.getState().selectedId),'b0');assert.ok(await old.evaluate(e=>e.isConnected));assert.deepEqual(await p.evaluate(()=>notices),['b0']);assert.equal(await p.getByRole('button',{name:'Leer',exact:true}).count(),1);
 await p.getByRole('button',{name:'Devolver al estante'}).tap();await p.waitForFunction(()=>shelf.getState().phase==='ready');await p.screenshot({path:'captures/r27/importing-'+width+'.png'});
 await update(12,true,7);await count(12,0);assert.equal(await p.locator('.physical-empty-slot[data-pending=true]').count(),0);await p.getByRole('button',{name:'Página siguiente del librero'}).tap();await count(0,12);assert.equal(await p.locator('.physical-empty-slot[data-pending=true]').getAttribute('data-slot'),'12');
 await update(19);await count(7,5);assert.equal(await p.evaluate(()=>shelf.getState().page),1);assert.equal(await p.locator('.physical-empty-slot[data-pending=true]').count(),0);
 await p.getByRole('button',{name:'Abrir ficha de Libro 19',exact:true}).tap();await p.waitForFunction(()=>shelf.getState().selectedId==='b18'&&shelf.getState().phase==='inspecting');await p.getByRole('button',{name:'Devolver al estante'}).tap();await p.waitForFunction(()=>shelf.getState().phase==='ready');await p.screenshot({path:'captures/r27/second-page-'+width+'.png'});await p.close();
 }
 console.log('PASS: 0,1,11,12,19; placeholders and next pending only; 2 pages; stable append while selected; 393x852 and 320x568');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
