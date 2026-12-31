// Actual shelf UI using synthetic art, no private assets or libraries.
const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const {readFileSync}=require('node:fs'),{resolve}=require('node:path'),assert=require('node:assert/strict');
const origin='https://shelf-presentation-lab.invalid';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6V0AAAAASUVORK5CYII=','base64');
(async()=>{
 const browser=await chromium.launch({executablePath:await portable.executablePath(),args:portable.args});
 try{
  const page=await browser.newPage({viewport:{width:393,height:852},reducedMotion:'reduce'}),errors=[],external=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());if(u.origin!==origin){if(!['blob:','data:'].includes(u.protocol))external.push(u.href);return r.abort();}
   if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/prototype/physical-shelf.css"><main id="host"></main>'});
   if(/^\/assets\/.+\.png$/.test(u.pathname))return r.fulfill({contentType:'image/png',body:png});
   if(!/^\/prototype\/[a-z0-9-]+\.(?:mjs|css)$/.test(u.pathname))return r.abort();
   return r.fulfill({contentType:u.pathname.endsWith('.css')?'text/css':'text/javascript',body:readFileSync(resolve('.'+u.pathname))});
  });
  await page.goto(origin);
  await page.evaluate(async()=>{
   const {mountShelf,validateShelfManifest}=await import('/prototype/physical-shelf.mjs');
   const manifest={width:904,height:1482,carcass:'assets/cabinet/frame.png',shelfOpenings:[{rect:[100,200,704,300],baseY:500},{rect:[100,550,704,300],baseY:850},{rect:[100,900,704,300],baseY:1200}],doorLeft:{file:'assets/cabinet/left.png',closedRect:[50,100,400,1250],pivotInDoorNormalized:[0,.5],swingDeg:-110},doorRight:{file:'assets/cabinet/right.png',closedRect:[450,100,400,1250],pivotInDoorNormalized:[1,.5],swingDeg:110}};
   const original=[{id:'a',title:'Original A',availability:'local'},{id:'b',title:'Original B',availability:'local'}];
   window.events=[];window.original=original;
   window.invalidRejected=false;try{validateShelfManifest({...manifest,doorLeft:{...manifest.doorLeft,swingDeg:80}});}catch{invalidRejected=true;}
   window.shelf=mountShelf(document.getElementById('host'),original,{shelfManifest:manifest,pageSize:3,onSelect:id=>events.push(id),cabinetActions:()=>[{id:'search',label:'Buscar',icon:'search',run:()=>events.push('search')}],actions:()=>[{label:'Leer',icon:'read',run:()=>events.push('read')}]});
  });
  await page.waitForFunction(()=>shelf.getState().phase==='ready');
  assert.equal(await page.evaluate(()=>invalidRejected),true);
  await page.getByRole('button',{name:'Luna del librero'}).click();
  await page.waitForFunction(()=>shelf.getState().doorsOpen&&shelf.getState().phase==='ready');
  await page.getByRole('button',{name:'Abrir ficha de Original A'}).click({force:true});
  await page.waitForFunction(()=>shelf.getState().phase==='inspecting');
  assert.equal(await page.evaluate(()=>shelf.getState().selectedId),'a');
  await page.evaluate(()=>{window.volume=document.querySelector('.physical-shelf-front .physical-book-object');shelf.updateBooks([...original,{id:'c',title:'New C',availability:'local'}]);});
  assert.equal(await page.evaluate(()=>volume===document.querySelector('.physical-shelf-front .physical-book-object')),true);
  assert.equal(await page.evaluate(()=>shelf.getState().bookCount),3);
  assert.equal(await page.evaluate(()=>shelf.getState().selectedId),'a');
  await page.evaluate(()=>shelf.returnBook({focus:false}));
  assert.equal(await page.evaluate(()=>shelf.getState().selectedId),null);
  assert.equal(await page.evaluate(()=>shelf.getState().phase),'ready');
  // A selected book may change slot or disappear after a confirmed catalog mutation.
  await page.getByRole('button',{name:'Abrir ficha de Original B'}).click({force:true});
  await page.waitForFunction(()=>shelf.getState().phase==='inspecting');
  await page.evaluate(()=>shelf.updateBooks([original[1],original[0],{id:'c',title:'New C',availability:'local'}]));
  assert.equal(await page.evaluate(()=>shelf.getState().selectedId),null);
  assert.equal(await page.evaluate(()=>shelf.getState().phase),'ready');
  assert.equal(await page.locator('.physical-shelf-front .physical-book-object').count(),0);
  await page.getByRole('button',{name:'Abrir ficha de Original B'}).click({force:true});
  await page.waitForFunction(()=>shelf.getState().phase==='inspecting');
  await page.evaluate(()=>shelf.updateBooks([original[0],{id:'c',title:'New C',availability:'local'}]));
  assert.equal(await page.evaluate(()=>shelf.getState().selectedId),null);
  assert.equal(await page.evaluate(()=>shelf.getState().phase),'ready');
  assert.equal(await page.evaluate(()=>shelf.getState().bookCount),2);
  assert.equal(await page.evaluate(()=>events.at(-1)),null);
  assert.equal(await page.locator('.physical-shelf-front .physical-book-object').count(),0);
  await page.getByRole('button',{name:'Abrir ficha de Original A'}).click({force:true});
  await page.waitForFunction(()=>shelf.getState().phase==='inspecting');
  await page.evaluate(()=>shelf.returnBook({focus:false}));
  // Click the moon again: opened cabinet menu is dismissed before door close.
  await page.getByRole('button',{name:'Luna del librero'}).click();
  await page.waitForFunction(()=>!shelf.getState().doorsOpen&&shelf.getState().phase==='ready');
  await page.evaluate(()=>shelf());
  assert.equal(await page.locator('.physical-shelf').count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS actual shelf UI: invalid manifest rejected, moon open, selection, appended title preserves selected DOM identity, return, moon close, teardown; synthetic art only.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
