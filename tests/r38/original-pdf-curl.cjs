const {chromium}=require('playwright'),sp=require('@sparticuz/chromium').default,assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const base=path.resolve(process.argv[2]||'.'),fixtures=path.resolve(process.argv[3]||'/tmp/bh-r35-fixtures'),origin='https://appassets.androidplatform.net';
const mime={'.html':'text/html','.css':'text/css','.mjs':'application/javascript','.js':'application/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.ttf':'font/ttf','.mp4':'video/mp4','.webm':'video/webm','.wasm':'application/wasm','.pdf':'application/pdf','.otf':'font/otf','.svg':'image/svg+xml'};
const csp="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";
(async()=>{const browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});try{
 const ctx=await browser.newContext({viewport:{width:Number(process.argv[4]||393),height:Number(process.argv[5]||852)},isMobile:true,hasTouch:true,reducedMotion:process.argv[6]==='reduce'?'reduce':'no-preference'});const errors=[],external=[];
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin){if(!['blob:','data:'].includes(u.protocol))external.push(u.href);return r.abort();}const rel=decodeURIComponent(u.pathname.slice(1));try{return r.fulfill({body:await fs.readFile(path.join(base,rel)),headers:{'Content-Type':mime[path.extname(rel)]||'application/octet-stream','Content-Security-Policy':csp}})}catch{return r.fulfill({status:404,body:''});}});
 await ctx.addInitScript(()=>{window.calls=[];window.BookhavenAndroid={availableVoices:()=>JSON.stringify([{localService:true,lang:'en-US',voiceURI:'en-mock'},{localService:true,lang:'es-CL',voiceURI:'es-mock'}]),speak:(text,id,voice)=>{calls.push({kind:'speak',text,id,voice});window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id,type:'start'}}))},cancel(){},silence:(ms,id)=>calls.push({kind:'silence',ms,id}),mediaState(){},endMedia(){}};});
 const p=await ctx.newPage();p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(e.message));
 const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}'));
 const getMeta=key=>p.evaluate(async key=>(await import('/prototype/pdf-audio.mjs')).getPdfPreparation(key),key);
 const waitMeta=async(key,pred,timeout=120000)=>{const deadline=Date.now()+timeout;while(Date.now()<deadline){const m=await getMeta(key);if(pred(m))return m;if(m?.status==='error')throw Error(m.error);await p.waitForTimeout(70);}throw Error('Preparation timeout '+JSON.stringify(await getMeta(key))+' '+await p.locator('.pdf-preparation').innerText().catch(()=>''));};


 await p.goto(origin+'/prototype/index.html');await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#library').tap();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready');await p.getByRole('button',{name:'Luna del librero',exact:true}).tap();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open'&&document.querySelector('.physical-shelf')?.dataset.phase==='ready');
 await p.locator('#local-book-input').setInputFiles(path.join(fixtures,'paginas-exactas.pdf'));
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.filter(b=>b.pdfKey).length===1);
 const b=(await state()).books.find(x=>x.pdfKey);assert.equal(b.metadata.pages,4);assert.ok(!b.textKey&&!b.content);
 await p.evaluate(key=>{const s=JSON.parse(localStorage.getItem('bookhaven-lab-state'));s.bookIndex=s.books.findIndex(q=>q.pdfKey===key);s.pdfPositions ||= {};s.pdfPositions[key]=1;localStorage.setItem('bookhaven-lab-state',JSON.stringify(s));},b.pdfKey);
 await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready);await p.locator('#openbook').tap();
 const live=p.locator('.cr2 > .cr2-body:not(.cr2-curl-buffer)'),status=p.locator('.cr2-status'),curl=p.locator('.cr2 > .rv2-curl'),reduced=process.argv[6]==='reduce';
 const ready=async()=>p.waitForFunction(()=>document.querySelector('.cr2')?.dataset.rendering==='false'&&!document.querySelector('.cr2-curl-buffer')&&document.querySelector('.cr2 > .cr2-body:not(.cr2-curl-buffer) canvas'));
 const at=async n=>{await p.waitForFunction(n=>document.querySelector('.cr2-status')?.textContent.startsWith('Página '+n+' / 4'),n);await ready();assert.equal((await state()).pdfPositions[b.pdfKey],n);};
 const imageHash=()=>live.locator('canvas').first().evaluate(c=>c.toDataURL().length);
 const verifyFold=async(old,shot)=>{
  try{await curl.waitFor({timeout:15000});}catch(e){console.log('FOLD_TIMEOUT',old,await p.locator('.cr2').evaluate(n=>({dataset:{...n.dataset},status:n.querySelector('.cr2-status')?.textContent,curled:n.querySelectorAll('.rv2-curl').length,buffer:n.querySelectorAll('.cr2-curl-buffer').length,canvas:[...n.querySelectorAll('canvas')].map(c=>[c.width,c.height])})));throw e;}assert.ok((await status.textContent()).startsWith('Página '+old+' / 4'));assert.equal((await state()).pdfPositions[b.pdfKey],old);
  const verso=curl.locator('.rv2-curl-leaf[data-bh-verso="true"]');await verso.waitFor({state:'visible',timeout:7000});
  const face=await verso.evaluate(n=>({children:n.childElementCount,text:n.textContent,background:getComputedStyle(n).backgroundColor,clip:getComputedStyle(n).clipPath,z:Number(n.style.zIndex)}));assert.deepEqual([face.children,face.text,face.background],[0,'','rgb(255, 255, 255)']);assert.match(face.clip,/polygon/);assert.ok(face.z>3);
  const bitmap=await p.evaluate(()=>Array.from(document.querySelectorAll('.rv2-curl .cr2-curl-image')).filter(i=>i.complete&&i.naturalWidth>0).slice(0,2).map(i=>{const c=document.createElement('canvas');c.width=128;c.height=160;const x=c.getContext('2d');x.drawImage(i,0,0,128,160);const d=x.getImageData(0,0,128,160).data;let white=0,dark=0;for(let j=0;j<d.length;j+=4){if(d[j]>220&&d[j+1]>220&&d[j+2]>220)white++;if(d[j]<125&&d[j+1]<125&&d[j+2]<125)dark++;}return {white,dark,w:i.naturalWidth,h:i.naturalHeight,src:i.src.startsWith('blob:')}}));
  assert.equal(bitmap.length,2);for(const q of bitmap){assert.ok(q.white>100&&q.dark>10&&q.src);assert.ok(q.w<=1200&&q.h<=1600);}if(shot)await p.screenshot({path:path.join(fixtures,shot)});
 };
 const arrow=async(dir,old,next)=>{
  console.log('arrow',dir,old,next);
  await p.evaluate(()=>{window.foldAudit=null;window.foldObserver?.disconnect();const host=document.querySelector('.cr2');window.foldObserver=new MutationObserver(()=>{const overlay=host.querySelector('.rv2-curl');if(overlay&&!window.foldAudit){window.foldAudit={start:performance.now(),old:host.querySelector('.cr2-status').textContent,images:overlay.querySelectorAll('.cr2-curl-image').length};}else if(!overlay&&window.foldAudit&&!window.foldAudit.end){window.foldAudit.end=performance.now();window.foldObserver.disconnect();}});window.foldObserver.observe(host,{childList:true,subtree:true});});
  await p.getByRole('button',{name:dir>0?'Página siguiente':'Página anterior',exact:true}).tap();
  if(!reduced){try{await p.waitForFunction(()=>window.foldAudit?.end,{},{timeout:15000});}catch(e){console.log('R40 arrow timeout',await p.locator('.cr2').evaluate(n=>({dataset:{...n.dataset},status:n.querySelector('.cr2-status')?.textContent,foldAudit:window.foldAudit,buf:n.querySelectorAll('.cr2-curl-buffer').length,verso:n.querySelectorAll('[data-bh-verso=true]').length})));throw e;}const record=await p.evaluate(()=>window.foldAudit);console.log('arrow fold ms',Math.round(record.end-record.start));assert.ok(record.end-record.start>120);assert.ok(record.old.startsWith('Página '+old+' / 4'));assert.ok(record.images>=2);}else assert.equal(await curl.count(),0);await at(next);
 };
 const touch=await ctx.newCDPSession(p);
 const swipe=async(physical,old,next,{short=false,shot='',fold=true}={})=>{
  const box=await live.boundingBox(),x=box.x+box.width*(physical>0?.78:.22),y=box.y+box.height*.53,dx=(physical>0?-1:1)*box.width*(short?.15:.60);
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
  for(let i=1;i<=8;i++){await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/8,y,id:1}]});await p.waitForTimeout(28);if(fold&&!reduced&&i===5)await verifyFold(old,shot||undefined);}
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  if(fold&&!reduced)await curl.waitFor({state:'detached',timeout:15000});else assert.equal(await curl.count(),0);
  await at(next);
 };
 await at(1);const first=await imageHash();
 await swipe(1,1,1,{short:true});assert.equal(await imageHash(),first);
 await swipe(1,1,2,{shot:'r38-original-curl-'+(process.argv[4]||393)+'.png'});assert.notEqual(await imageHash(),first);await arrow(-1,2,1);await arrow(1,1,2);
 console.log('PASS original PDF single: real bitmap leaves, exact progress on commit, short cancellation, swipe and both arrow directions');
 await p.getByRole('button',{name:'Modo gráfico del PDF'}).tap();await at(2);
 await p.getByRole('button',{name:'Páginas dobles'}).tap();await at(2);assert.equal(await live.locator('canvas').count(),2);
 await arrow(1,2,4);await arrow(-1,4,2);
 await p.getByRole('button',{name:'Páginas dobles'}).tap();await at(2);
 await p.getByRole('button',{name:'Modo de lectura'}).tap();await at(2);assert.equal(await p.locator('.cr2').getAttribute('data-mode'),'rtl');
 await swipe(-1,2,3,{shot:'r38-rtl-curl-'+(process.argv[4]||393)+'.png'});await swipe(1,3,2,{shot:'r40-pdf-rtl-back-'+(process.argv[4]||393)+'.png'});
 console.log('PASS explicit graphic PDF: LTR spread advance/back, RTL physical swipe next/back, original page numbers retained');
 await p.getByRole('button',{name:'Ampliar',exact:true}).tap();await at(2);assert.equal(await live.locator('[data-zoom=true]').count(),1);
 await swipe(-1,2,2,{fold:false});await p.getByRole('button',{name:'Reducir',exact:true}).tap();await at(2);
 await p.getByRole('button',{name:'Modo viñetas (detección o cuadrantes)'}).tap();await at(2);assert.equal(await live.locator('[data-panel=crop]').count(),1);await swipe(-1,2,2,{fold:false});assert.match(await status.textContent(),/Viñeta|Cuadrante/);
 await p.getByRole('button',{name:'Modo viñetas (detección o cuadrantes)'}).tap();await at(2);
 const box=await live.boundingBox(),pt=(dx,id)=>({x:box.x+box.width*.5+dx,y:box.y+box.height*.5,id});
 await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pt(-30,1),pt(30,2)]});await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[pt(-48,1),pt(48,2)]});await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await at(2);assert.equal(await curl.count(),0);assert.equal(await live.locator('[data-zoom=true]').count(),1);
 await p.getByRole('button',{name:'Reducir',exact:true}).tap();await at(2);await p.getByRole('button',{name:'Modo de lectura'}).tap();await at(2);assert.equal(await p.locator('.cr2').getAttribute('data-mode'),'vertical');await p.getByRole('button',{name:'Página siguiente',exact:true}).tap();await at(3);assert.equal(await curl.count(),0);
 await p.getByRole('button',{name:'Modo gráfico del PDF'}).tap();await at(3);await arrow(-1,3,2);
 console.log('PASS no-fold zoom/pinch, guide and vertical navigation; standard restored');
 await p.getByRole('button',{name:'Preparar audiolibro',exact:true}).tap();await waitMeta(b.pdfKey,m=>m?.status==='ready');await p.getByRole('button',{name:'Audiolibro preparado'}).tap();
 await p.waitForFunction(()=>document.querySelector('.rv2-foot')?.textContent==='Pág. 2 / 4 (original)');await p.getByRole('button',{name:'Ver página original del PDF'}).tap();await at(2);
 // R39: deliberately fail ephemeral snapshot export. Committed navigation
 // must still advance exactly one source page, with no stuck fold lock.
 if(!reduced){
  await p.evaluate(()=>{window.bhExportFailures=0;window.bhRealExport=HTMLCanvasElement.prototype.toDataURL;HTMLCanvasElement.prototype.toDataURL=function(){window.bhExportFailures++;throw Error('Synthetic snapshot failure');};});
  await p.getByRole('button',{name:'Página siguiente',exact:true}).tap();await at(3);
  assert.ok(await p.evaluate(()=>window.bhExportFailures>0));assert.equal(await curl.count(),0);assert.equal(await p.locator('.cr2').getAttribute('data-turning'),'false');
  await p.evaluate(()=>{HTMLCanvasElement.prototype.toDataURL=window.bhRealExport;});await arrow(-1,3,2);
  console.log('PASS R39 snapshot error fallback: exact page advance, unlock, subsequent real fold');
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS original↔transcript page 2 synchronized, no external network/runtime errors');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
