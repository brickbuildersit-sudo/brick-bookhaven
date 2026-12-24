// Real browser regression, no external requests and no real library data.
// Usage: node tests/r48/shelf-background.cjs /path/to/extracted/apk/assets
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const origin='https://appassets.androidplatform.net',base=path.resolve(process.argv[2]||'.');
const mime={'.html':'text/html','.css':'text/css','.mjs':'application/javascript','.js':'application/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.ttf':'font/ttf','.mp4':'video/mp4','.webm':'video/webm','.wasm':'application/wasm','.svg':'image/svg+xml','.pdf':'application/pdf','.otf':'font/otf','.ogg':'audio/ogg'};
(async()=>{
 const sp=(await import('@sparticuz/chromium')).default;
 const browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});
 try{
 for(const [name,width,height,isMobile,reducedMotion] of [['phone',393,852,true,'no-preference'],['compact',320,568,true,'no-preference'],['desktop',1280,800,false,'no-preference'],['reduced',393,852,true,'reduce']]){
  const context=await browser.newContext({viewport:{width,height},isMobile,hasTouch:isMobile,reducedMotion,deviceScaleFactor:1});
  const missing=[],errors=[],external=[];
  await context.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin!==origin){external.push(u.origin);return r.abort();}
   const rel=decodeURIComponent(u.pathname.slice(1));if(!/^(prototype|assets|motion-assets)\//.test(rel)||rel.includes('..'))return r.fulfill({status:404,body:''});
   try{return r.fulfill({body:await fs.readFile(path.join(base,rel)),headers:{'Content-Type':mime[path.extname(rel)]||'application/octet-stream'}})}catch{missing.push(rel);return r.fulfill({status:404,body:''})}
  });
  const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(20000);
  await p.addInitScript(()=>localStorage.setItem('bookhaven-lab-state',JSON.stringify({books:Array.from({length:13},(_,i)=>({title:'Prueba sintética '+(i+1)+(i===0?' · Un título muy largo para comprobar el fondo del librero':''),content:'Texto sintético original de prueba.'}))})));
  await p.goto(origin+'/prototype/index.html');await p.waitForFunction(()=>window.bookhavenQA?.ready);
  await p.locator('#library').click();
  const phase=v=>p.waitForFunction(v=>document.querySelector('.physical-shelf')?.dataset.phase===v,v);
  await phase('ready');
  await p.getByRole('button',{name:'Luna del librero',exact:true}).click();
  await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready'&&document.querySelector('.physical-shelf')?.dataset.doors==='open');
  await p.waitForTimeout(450);
  const sample=async()=>{
   await p.evaluate(()=>document.querySelector('#sheet').scrollTop=0);
   await p.waitForTimeout(200);
   const geometry=await p.evaluate(()=>{const s=document.querySelector('#sheet'),b=document.querySelector('#sheetBody'),c=document.querySelector('.physical-shelf-stage');const rect=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};return {sheet:rect(s),body:rect(b),stage:rect(c),scrollHeight:s.scrollHeight,clientHeight:s.clientHeight};});
   // Isolate only the background pixels, without altering actual layout.
   const style=await p.addStyleTag({content:'#sheetBody > * {visibility:hidden!important}'});
   const png=await p.screenshot();await style.evaluate(e=>e.remove());
   return {geometry,png:png.toString('base64')};
  };
  const idle=await sample();
  await p.getByRole('button',{name:'Abrir ficha de Prueba sintética 1 · Un título muy largo para comprobar el fondo del librero',exact:true}).click();
  await phase('inspecting');await p.waitForTimeout(350);
  const selected=await sample();
  await p.getByRole('button',{name:'Devolver al estante',exact:true}).click();await phase('ready');
  assert.equal(await p.locator('[data-location=inspection]').count(),0);
  await p.waitForTimeout(350);const returned=await sample();
  assert.deepEqual(idle.geometry.stage,selected.geometry.stage);
  assert.deepEqual(idle.geometry.stage,returned.geometry.stage);
  assert.ok(selected.geometry.body[3]>idle.geometry.body[3],'fixture must actually change content height');
  const compare=async(a,b)=>p.evaluate(async({a,b,rect})=>{
   const [x,y,w,h]=rect;
   const read=async png=>{const im=new Image();im.src='data:image/png;base64,'+png;await im.decode();const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;const cv=c.getContext('2d');cv.drawImage(im,0,0);return cv.getImageData(x+5,y+66,w-20,h-71).data};
   const [aa,bb]=await Promise.all([read(a),read(b)]);let diff=0;for(let i=0;i<aa.length;i+=4){if(aa[i]!==bb[i]||aa[i+1]!==bb[i+1]||aa[i+2]!==bb[i+2])diff++;}return diff;
  },{a:a.png,b:b.png,rect:idle.geometry.sheet});
  assert.equal(await compare(idle,selected),0);assert.equal(await compare(idle,returned),0);
  assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);assert.deepEqual(external,[]);
  console.log(JSON.stringify({name,width,height,reducedMotion,stage:idle.geometry.stage,bodyHeights:[idle.geometry.body[3],selected.geometry.body[3],returned.geometry.body[3]],pixelChanges:0,errors:0,missing:0,external:0}));
  await context.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
