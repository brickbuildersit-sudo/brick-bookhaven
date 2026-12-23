const {chromium}=require('playwright'),sp=require('@sparticuz/chromium').default,assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{const b=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});try{
for(const [width,height] of [[393,852],[320,568]]){
  const p=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await p.route('**/prototype/test-fixture.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel=stylesheet href="style.css"><link rel=stylesheet href="scene-context.css"><link rel=stylesheet href="physical-shelf.css"><style>.app{height:100dvh;overflow:auto}</style><main class=app id=test></main>'}));
  await p.goto('http://127.0.0.1:4191/prototype/test-fixture.html');
  const cover='data:image/png;base64,'+fs.readFileSync('assets/reader/demo-cover-flat-r25.png').toString('base64');
  await p.evaluate(async cover=>{const {mountShelf}=await import('/prototype/physical-shelf.mjs');
  window.read=0;window.audio=0;window.shelf=mountShelf(document.querySelector('#test'),Array.from({length:12},(_,i)=>({id:'b'+i,title:'Libro '+(i+1),coverFront:cover,coverBack:cover,coverBackKind:i===0?'pdf-last-page':'assigned'})),{cabinetActions:[],actions:()=>[{label:'Leer',run:()=>window.read++},{label:'Escuchar',run:()=>window.audio++}]});
  },cover);
  await p.waitForFunction(()=>shelf.getState().phase==='ready'&&shelf.getState().doorsOpen);
  const shapes=await p.locator('.physical-book-object[data-location=slot] .book-face-front').evaluateAll(faces=>faces.map(f=>{const r=f.getBoundingClientRect();return [r.width,r.height]}));
  assert.equal(shapes.length,12);assert.ok(shapes.every(r=>Math.abs(r[0]-shapes[0][0])<.3&&Math.abs(r[1]-shapes[0][1])<.3),'same shape projected across all slots');
  await p.screenshot({path:'captures/r28/consistent-'+width+'.png'});
  await p.getByRole('button',{name:'Abrir ficha de Libro 1',exact:true}).tap();await p.waitForFunction(()=>shelf.getState().phase==='inspecting');
  const model=p.locator('.physical-shelf-front .physical-book-object');assert.equal(await model.locator('.physical-book-face').count(),6);assert.equal(await model.locator('.book-face-back .book-covers').count(),0);
  assert.deepEqual(await p.locator('.shelf-radial .scene-context-action').evaluateAll(els=>els.map(x=>x.getAttribute('aria-label'))),['Leer','Escuchar','Devolver al estante']);
  assert.equal(await p.locator('.shelf-radial .scene-radial-center').count(),0);
  await p.getByRole('button',{name:'Leer',exact:true}).tap();await p.getByRole('button',{name:'Escuchar',exact:true}).tap();assert.equal(await p.evaluate(()=>read+audio),2);assert.equal(await p.evaluate(()=>shelf.getState().hinge),0);
  await p.screenshot({path:'captures/r28/front-'+width+'.png'});
  const r=await model.boundingBox();await p.mouse.move(r.x+r.width/2,r.y+r.height/2);await p.mouse.down();await p.mouse.move(r.x+r.width/2-45,r.y+r.height/2,{steps:8});await p.mouse.up();
  assert.ok(await p.evaluate(()=>shelf.getState().yaw)<-40,'actual swipe rotates volume');
  await p.screenshot({path:'captures/r28/edge-'+width+'.png'});
  const front=p.locator('.physical-shelf-front');await front.focus();await p.keyboard.press('ArrowLeft');await p.waitForFunction(()=>shelf.getState().phase==='inspecting');await p.keyboard.press('ArrowLeft');await p.waitForTimeout(100);
  await p.screenshot({path:'captures/r28/back-'+width+'.png'});
  assert.equal(await model.locator('.book-face-back .book-covers').count(),0);
  await p.getByRole('button',{name:'Devolver al estante'}).tap();await p.waitForFunction(()=>shelf.getState().selectedId===null);
  await p.getByRole('button',{name:'Abrir ficha de Libro 2',exact:true}).tap();await p.waitForFunction(()=>shelf.getState().phase==='inspecting');
  assert.equal(await model.locator('.book-face-back .book-covers img').count(),1);
  await p.close();
}
console.log('PASS: identical 12 projections; rigid six-face book; three actions; rotation gesture and keyboard; no fake last page, assigned rear preserved; 393x852, 320x568');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
