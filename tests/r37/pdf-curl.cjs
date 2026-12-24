const {chromium}=require('playwright'),sp=require('@sparticuz/chromium').default,assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const base=path.resolve(process.argv[2]||'.'),fixtures=path.resolve(process.argv[3]||'/tmp/bh-r35-fixtures'),origin='https://appassets.androidplatform.net';
const mime={'.html':'text/html','.css':'text/css','.mjs':'application/javascript','.js':'application/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.ttf':'font/ttf','.mp4':'video/mp4','.webm':'video/webm','.wasm':'application/wasm','.pdf':'application/pdf','.otf':'font/otf','.svg':'image/svg+xml'};
const csp="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";
(async()=>{const browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});try{
 const ctx=await browser.newContext({viewport:{width:Number(process.argv[4]||393),height:Number(process.argv[5]||852)},isMobile:true,hasTouch:true,reducedMotion:'no-preference'});const errors=[],external=[];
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
 await p.evaluate(key=>{const s=JSON.parse(localStorage.getItem('bookhaven-lab-state'));s.bookIndex=s.books.findIndex(q=>q.pdfKey===key);localStorage.setItem('bookhaven-lab-state',JSON.stringify(s));},b.pdfKey);
 await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready);await p.locator('#openbook').tap();await p.locator('.cr2-page canvas').waitFor();
 await p.getByRole('button',{name:'Preparar audiolibro',exact:true}).tap();
 await waitMeta(b.pdfKey,m=>m?.status==='ready');await p.getByRole('button',{name:'Audiolibro preparado'}).tap();
 const body=p.locator('.rv2 > .rv2-page > .rv2-text'),foot=p.locator('.rv2 > .rv2-page > .rv2-foot'),audio=p.getByRole('button',{name:'Audiolibro',exact:true});
 const at=async n=>p.waitForFunction(n=>document.querySelector('.rv2-foot')?.textContent===('Pág. '+n+' / 4 (original)'),n);
 const exact=async n=>{
  await at(n);await p.waitForFunction(()=>document.querySelector('.rv2-text')?.childElementCount>0);
  const cmp=await p.evaluate(async({key,n})=>{const d=await(await import('/prototype/pdf-audio.mjs')).getPreparedPdfPage(key,n);const {sentenceSegments}=await import('/prototype/reader-document.mjs');const queue=sentenceSegments(d,{notes:true});return {pageNums:d.blocks.filter(x=>x.kind==='page-number').map(x=>x.id),headerIds:d.blocks.filter(x=>x.kind==='running-header').map(x=>x.id),narratedIds:queue.map(x=>x.block),numericBody:queue.some(x=>x.text.includes('2026')),expected:d.blocks.filter(x=>x.text).map(x=>({id:x.id,text:x.text})),observed:[...document.querySelectorAll('.rv2-text [data-block]')].map(x=>({id:x.dataset.block,text:x.textContent})),height:document.querySelector('.rv2-text').clientHeight,scrollHeight:document.querySelector('.rv2-text').scrollHeight}}, {key:b.pdfKey,n});
  assert.deepEqual(cmp.observed,cmp.expected);assert.ok(cmp.pageNums.length>0);assert.ok(cmp.headerIds.length>0);assert.ok(cmp.pageNums.concat(cmp.headerIds).every(id=>!cmp.narratedIds.includes(id)));assert.equal(await p.locator('.rv2-page-number[hidden]').count(),1);if(n!==3)assert.ok(cmp.numericBody);return cmp;
 };
 const touch=await ctx.newCDPSession(p);const swipe=async(dir,vertical=false,short=false)=>{
  const box=await body.boundingBox(),x=box.x+box.width*(vertical?.5:dir>0?.8:.2),y=box.y+box.height*(vertical?.78:.5),dx=vertical?0:(dir>0?-1:1)*box.width*(short?.15:.60),dy=vertical?-box.height*.62:0;
  const before=await foot.textContent(),top=await body.evaluate(n=>n.scrollTop);
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let i=1;i<=8;i++){await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/8,y:y+dy*i/8}]});await p.waitForTimeout(30);if(!vertical&&i===5){await p.locator('.rv2-curl').waitFor({timeout:10000});assert.equal(await foot.first().textContent(),before);assert.equal(await p.locator('.rv2-curl').getAttribute('aria-hidden'),'true');assert.ok(await p.locator('.rv2-curl .rv2-curl-content').count()>=2);if(!short&&dir>0){await p.screenshot({path:path.join(fixtures,'r37-curl-'+(process.argv[4]||393)+'.png')});}}}
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});if(!vertical){await p.locator('.rv2-curl').waitFor({state:'detached',timeout:12000});if(short){assert.equal(await foot.textContent(),before);assert.ok(Math.abs((await body.evaluate(n=>n.scrollTop))-top)<2);}}await p.waitForTimeout(120);
 };
 const geometry=async()=>{const boxes=await p.evaluate(()=>{let g=s=>{let q=document.querySelector(s).getBoundingClientRect();return {top:q.top,bottom:q.bottom,left:q.left,right:q.right}};return {top:g('.rv2-top'),bottom:g('.rv2-bottom'),text:g('.rv2-text'),foot:g('.rv2-foot')}});assert.ok(boxes.top.bottom<=boxes.text.top);assert.ok(boxes.text.bottom<=boxes.foot.top);assert.ok(boxes.foot.bottom<=boxes.bottom.top);return boxes;};
 let first=await exact(1);assert.ok(first.scrollHeight>first.height*2);assert.ok(first.observed.some(x=>x.text.includes('Ultima marca exclusiva 1')));assert.equal(await audio.getAttribute('aria-pressed'),'true');await geometry();
 await p.screenshot({path:path.join(fixtures,'r37-controls-visible.png')});
 await swipe(1,true);await at(1);assert.ok(await body.evaluate(n=>n.scrollTop>20));
 await body.evaluate(n=>n.scrollTop=n.scrollHeight);await p.waitForTimeout(200);await p.screenshot({path:path.join(fixtures,'r37-page1-bottom.png')});await at(1);
 // Horizontal swipe navigates exactly one original page even from bottom of dense text.
 await swipe(1,false,true);await exact(1);await swipe(1);const second=await exact(2);assert.ok(second.observed.some(x=>x.text.includes('Ultima marca exclusiva 2')));assert.ok(!second.observed.some(x=>x.text.includes('Ultima marca exclusiva 1')));assert.equal(await body.evaluate(n=>n.scrollTop),0);
 await p.getByRole('button',{name:'Reproducir narración'}).tap();await p.waitForFunction(()=>calls.some(c=>c.kind==='speak'));assert.equal(await p.locator('.rv2').getAttribute('data-chrome'),'false');assert.equal(await p.locator('.rv2-top').isVisible(),false);assert.equal(await p.locator('.rv2-bottom').isVisible(),false);
 await p.screenshot({path:path.join(fixtures,'r37-playing-hidden.png')});
 // Drive the mock native audio events only; no speech generation. Compete with scroll and verify source remains 2.
 await p.evaluate(()=>window.doneCalls=0);for(let i=0;i<160;i++){await p.evaluate(()=>{const c=calls[window.doneCalls];if(c){window.doneCalls++;window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id:c.id,type:'end'}}));}});await p.waitForTimeout(16);if(await body.evaluate(n=>n.scrollTop>150))break;}
 assert.ok(await body.evaluate(n=>n.scrollTop>150));await at(2);
 let bb=await body.boundingBox();await p.touchscreen.tap(bb.x+bb.width*.5,bb.y+bb.height*.45);assert.equal(await p.locator('.rv2').getAttribute('data-chrome'),'true');assert.equal(await audio.getAttribute('aria-pressed'),'true');await geometry();await p.getByRole('button',{name:'Pausar narración'}).tap();assert.equal(await p.getByRole('button',{name:'Reproducir narración'}).count(),1);
 await p.screenshot({path:path.join(fixtures,'r37-paused-visible.png')});await exact(2);
 await p.getByRole('button',{name:'Ver página original del PDF'}).tap();await p.waitForFunction(()=>document.querySelector('.cr2-status')?.textContent.includes('Página 2 / 4'));await p.getByRole('button',{name:'Audiolibro preparado'}).tap();await exact(2);
 await swipe(1);await exact(3);assert.equal(await p.getByRole('button',{name:'Página sin texto narrable'}).isDisabled(),true);assert.ok((await body.innerText()).includes('no tiene texto narrable'));await swipe(1);await exact(4);await swipe(-1);await exact(3);await swipe(-1);await exact(2);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log('PASS R37 real PageFlip live gesture forward/back and cancelled short drag from scrolled page; exact original pages 1–4; complete ordered DOM vs stored blocks; dense scroll; adjacent horizontal swipes; no-speech page 3 retained; real app import→prepare→read; play auto-hide; native mock highlight scroll; tap reveal/active/explicit pause; no toolbar overlap; original round trip; no runtime or external network errors');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
