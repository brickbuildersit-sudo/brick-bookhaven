// Actual reader entry point with synthetic fixed PDF transcript, native speech events
// and reflow document. No real OCR, TTS engine, user book or network access.
const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const {readFileSync}=require('node:fs'),{resolve}=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:await portable.executablePath(),args:portable.args});
 try{
  const origin='https://appassets.androidplatform.net',page=await browser.newPage({viewport:{width:393,height:852},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/prototype/reader-v2.css"><main id="root" style="position:fixed;inset:0"></main>'});
   if(!/^\/prototype\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:css|mjs)$/.test(u.pathname))return r.abort();
   return r.fulfill({contentType:u.pathname.endsWith('.css')?'text/css':'text/javascript',body:readFileSync(resolve('.'+u.pathname))});
  });
  await page.goto(origin+'/?updateNav=12345678-1234-abcd-1234-123456789abc');
  await page.evaluate(async()=>{
   const {mountReaderV2}=await import('/prototype/reader-v2.mjs'),{documentFromBlocks}=await import('/prototype/reader-document.mjs');
   const doc=documentFromBlocks([{kind:'heading',text:'Capítulo de prueba',sourcePage:7},{kind:'paragraph',text:'El bosque guarda silencio. Una luz ilumina el camino.',sourcePage:7},{kind:'note',text:'Nota de prueba.',sourcePage:7},{kind:'page-number',text:'7',sourcePage:7}],'pdf');
   doc.language='es';window.doc=doc;
   window.jobs=[];window.events=[];window.book={title:'QA fixed source',format:'pdf',entryId:'d2e60d82-26b7-4be2-8bd1-3857eeb594cc'};
   const nav='12345678-1234-abcd-1234-123456789abc';let sequence=0;const admitted=new Map();
   const channel={postMessage(raw){const r=JSON.parse(raw);queueMicrotask(()=>{if(r.op==='installVoice'){channel.onmessage({data:JSON.stringify({nav,id:r.id,ok:false,error:'READER_MEDIA_DENIED'})});return;}if(r.op==='exportWav'){channel.onmessage({data:JSON.stringify({nav,sequence:++sequence,owner:r.args[0],request:r.id,wavState:'error',message:'Error WAV nativo QA antes de ACK'})});setTimeout(()=>{channel.onmessage({data:JSON.stringify({nav,id:r.id,ok:true,value:null})});window.exportAck=true;},50);return;}const status={ready:true,voices:[{name:'qa-es',voiceURI:'qa-es',lang:'es-CL',localService:true}]};channel.onmessage({data:JSON.stringify({nav,id:r.id,ok:true,value:r.op==='status'?status:null})});if(r.op==='speak'){const decode=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0)));jobs.push({text:decode(r.args[1]),id:r.id,voice:decode(r.args[2]),owner:r.args[0]});admitted.set(r.id,r.args[0]);emit('start',r.id,0);}if(r.op==='silence'){admitted.set(r.id,r.args[0]);emit('end',r.id,0);}});}};
   function emit(type,id,offset){channel.onmessage({data:JSON.stringify({nav,sequence:++sequence,owner:admitted.get(id)||999,utterance:id,type,offset:offset||0})});}
   window.BookhavenSecureReaderSpeech=channel;Object.defineProperty(window,'BookhavenAndroid',{get(){throw Error('legacy global accessed');}});
   window.mount=()=>mountReaderV2(document.getElementById('root'),book,doc,{audio:true,sourceMeta:{page:7,total:9,hasText:true},onAnchor:a=>events.push(a),onBoundary:(dir,opts)=>{events.push({dir,opts});return true;}});
   window.reader=mount();
   window.record=()=>JSON.parse(localStorage.getItem('bookhaven.reader.v2'))['entry:'+book.entryId];
   window.tts=emit;
  });
  const reader=page.locator('.rv2');
  await reader.locator('.rv2-block').first().waitFor();
  assert.match(await reader.locator('.rv2-foot').innerText(),/7 \/ 9/);
  await reader.getByRole('button',{name:'Ajustes de lectura'}).click();
  await reader.getByRole('button',{name:'Exportar fragmento WAV'}).click();
  await page.waitForFunction(()=>window.exportAck===true);assert.equal(await reader.locator('.rv2-status').innerText(),'Error WAV nativo QA antes de ACK');
  await reader.getByRole('button',{name:'Instalar voces sin conexión'}).click();await page.waitForFunction(()=>document.querySelector('.rv2-status')?.textContent==='No se pudo abrir la configuración de voces de Android.');
  await reader.getByRole('button',{name:'Ocultar panel'}).click();
  await reader.getByRole('button',{name:'Reproducir narración'}).click();
  await page.waitForFunction(()=>jobs.length===1 && document.querySelector('.rv2').dataset.audioInk==='true');
  const job=await page.evaluate(()=>jobs[0]);assert.equal(job.voice,'qa-es');
  await page.evaluate(({id})=>{tts('range','wrong-id',9);tts('range',id,3);},job);
  assert.deepEqual(await page.evaluate(()=>record().audio),{block:'b0',offset:3});
  await page.evaluate(({id})=>tts('end',id),job);
  await page.waitForFunction(()=>jobs.length===2);
  assert.match((await page.evaluate(()=>jobs[1])).text,/bosque/);
  await reader.locator('.rv2-text').click({position:{x:150,y:150}});
  await reader.getByRole('button',{name:'Pausar narración'}).click();
  await page.evaluate(()=>{const before=record().audio;tts('range',jobs[1].id,99);window.afterCancelled=JSON.stringify(record().audio)===JSON.stringify(before);});
  assert.equal(await page.evaluate(()=>afterCancelled),true);
  await reader.getByRole('button',{name:'Mis marcadores'}).click();
  await reader.getByRole('button',{name:'Guardar marcador aquí'}).click();
  assert.equal((await page.evaluate(()=>record().marks)).length,1);
  await page.evaluate(()=>{reader.destroy();window.reader=mount();});
  await reader.locator('.rv2-block').first().waitFor();
  assert.match(await reader.locator('.rv2-foot').innerText(),/7 \/ 9/);
  assert.equal((await page.evaluate(()=>record().marks)).length,1);
  await page.evaluate(()=>reader.destroy());
  assert.equal(await reader.count(),0);assert.deepEqual(errors,[]);
  // Actual prepared reader composition, real IDB source pages; no native voice.
  await page.evaluate(async()=>{
   const key='a07d4fa7-0f9f-4fea-9236-b64178e1cabc';
   const {getPdfPreparation}=await import('/prototype/pdf-audio.mjs');
   const {mountPreparedPdfReader}=await import('/prototype/pdf-prepared-reader.mjs');
   const {documentFromBlocks}=await import('/prototype/reader-document.mjs');
   await getPdfPreparation(key);
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('bookhaven-pdf-audio-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=reject;});
   const meta={status:'ready',total:2,textPages:[1,2],emptyPages:0,language:'es'};
   await new Promise((resolve,reject)=>{
    const tx=db.transaction(['pages','preparations'],'readwrite');
    for(let i=1;i<=2;i++){
     const doc=documentFromBlocks([{kind:'paragraph',text:'Independent original QA page '+i,sourcePage:i}],'pdf');
     tx.objectStore('pages').put(doc,[key,i]);
    }
    tx.objectStore('preparations').put(meta,key);tx.oncomplete=resolve;tx.onerror=reject;
   });db.close();
   window.prepared=mountPreparedPdfReader(document.getElementById('root'),{title:'Synthetic prepared',format:'pdf',pdfKey:key,entryId:'fe8d3823-99cc-4a20-a74b-868eb1e50c5f'},meta,{page:1,audio:true,onOriginal:p=>window.original=p});
  });
  await reader.locator('.rv2-block').first().waitFor();
  assert.match(await reader.locator('.rv2-foot').innerText(),/1 \/ 2/);
  assert.match(await reader.locator('.rv2-text').innerText(),/Independent original QA page 1/);
  // Desktop selection and mobile swipe are different gestures: fonts vary by host.
  const textRect=await reader.locator('.rv2-block').first().evaluate(block=>{
   const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
   let node;while((node=walker.nextNode())&&!node.textContent.trim()){}
   const range=document.createRange();range.setStart(node,0);range.setEnd(node,node.length);
   const rect=range.getClientRects()[0];return {from:rect.left+1,to:rect.right-1,y:rect.y+rect.height/2};
  });
  assert.ok(textRect.to-textRect.from>20);
  await page.mouse.move(textRect.from,textRect.y);await page.mouse.down();
  await page.mouse.move(textRect.to,textRect.y,{steps:12});await page.mouse.up();
  await page.waitForFunction(()=>getSelection().toString().trim().length>0);
  const selected=await page.evaluate(()=>({text:getSelection().toString(),chrome:document.querySelector('.rv2').dataset.chrome}));
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(()=>({text:getSelection().toString(),chrome:document.querySelector('.rv2').dataset.chrome})),selected,'Selection must not toggle reader chrome');
  await page.keyboard.press('ArrowRight');assert.match(await reader.locator('.rv2-foot').innerText(),/1 \/ 2/,'Selection arrow must not turn page');
  assert.match(await reader.locator('.rv2-foot').innerText(),/1 \/ 2/);
  await page.evaluate(()=>getSelection().removeAllRanges());
  const closeNote=reader.getByRole('button',{name:'Ocultar panel'});
  if(await closeNote.isVisible())await closeNote.click();
  // Real Chromium touch input on blank paper, not dispatched DOM events.
  const area=await reader.locator('.rv2-text').boundingBox(),lastBlock=await reader.locator('.rv2-block').last().boundingBox();
  const blankTop=lastBlock.y+lastBlock.height+12,blankBottom=area.y+area.height-12;
  assert.ok(blankBottom-blankTop>20,'Fixture requires a genuine blank-paper swipe region');
  const gestureY=(blankTop+blankBottom)/2,from=area.x+area.width*.85,to=area.x+area.width*.12;
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:from,y:gestureY}]});
  for(let i=1;i<=10;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:from+(to-from)*i/10,y:gestureY}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await cdp.detach();
  await page.waitForFunction(()=>document.querySelector('.rv2-foot')?.textContent.includes('2 / 2'));
  assert.match(await reader.locator('.rv2-text').innerText(),/Independent original QA page 2/);
  await reader.getByRole('button',{name:'Ver página original del PDF'}).click();assert.equal(await page.evaluate(()=>original),2);
  await page.evaluate(()=>prepared.destroy());assert.equal(await reader.count(),0);assert.deepEqual(errors,[]);
  // Real fixed-source vertical scrolling remains independent of keyboard and
  // horizontal page turns when rendered blocks may receive click focus.
  await page.evaluate(async()=>{
   const {mountReaderV2}=await import('/prototype/reader-v2.mjs'),{documentFromBlocks}=await import('/prototype/reader-document.mjs');
   const doc=documentFromBlocks(Array.from({length:40},(_,i)=>({kind:'paragraph',text:'Synthetic scrolling paragraph '+i+'. The original page continues with readable text.',sourcePage:1})),'pdf');
   window.scrollTurns=0;
   window.scrolling=mountReaderV2(document.getElementById('root'),{title:'QA long fixed source',format:'pdf',entryId:'cc9ef615-9427-4ca8-b0cd-2286cbe8a243'},doc,{sourceMeta:{page:1,total:2,hasText:true},onBoundary:()=>{scrollTurns++;}});
  });
  await reader.locator('.rv2-block').first().waitFor();
  const scroll=reader.locator('.rv2-text'),area2=await scroll.boundingBox();
  assert.ok(await scroll.evaluate(n=>n.scrollHeight>n.clientHeight*2));
  await page.mouse.move(area2.x+area2.width/2,area2.y+area2.height/2);
  await page.mouse.wheel(0,280);await page.waitForFunction(()=>document.querySelector('.rv2-text').scrollTop>0);
  const oldScroll=await scroll.evaluate(n=>n.scrollTop);
  const touch=await page.context().newCDPSession(page);
  await touch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const x=area2.x+area2.width/2,start=area2.y+area2.height*.75,end=area2.y+area2.height*.25;
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:start}]});
  for(let i=1;i<=10;i++)await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:start+(end-start)*i/10}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await touch.detach();
  await page.waitForFunction(prior=>document.querySelector('.rv2-text').scrollTop>prior+30,oldScroll);
  assert.equal(await page.evaluate(()=>scrollTurns),0);assert.match(await reader.locator('.rv2-foot').innerText(),/1 \/ 2/);
  await page.evaluate(()=>scrolling.destroy());assert.equal(await reader.count(),0);assert.deepEqual(errors,[]);
  console.log('PASS fixed source exact page, selection guard, scroll/touch, speech range/resume, stale events ignored, marker persistence and teardown (synthetic speech only).');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
