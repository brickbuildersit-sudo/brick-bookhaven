// Actual reader entry point with synthetic fixed PDF transcript, native speech events
// and reflow document. No real OCR, TTS engine, user book or network access.
const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const {readFileSync}=require('node:fs'),{resolve}=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:await portable.executablePath(),args:portable.args});
 try{
  const origin='https://reader-session-lab.invalid',page=await browser.newPage({viewport:{width:393,height:852},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/prototype/reader-v2.css"><main id="root" style="position:fixed;inset:0"></main>'});
   if(!/^\/prototype\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:css|mjs)$/.test(u.pathname))return r.abort();
   return r.fulfill({contentType:u.pathname.endsWith('.css')?'text/css':'text/javascript',body:readFileSync(resolve('.'+u.pathname))});
  });
  await page.goto(origin);
  await page.evaluate(async()=>{
   const {mountReaderV2}=await import('/prototype/reader-v2.mjs'),{documentFromBlocks}=await import('/prototype/reader-document.mjs');
   const doc=documentFromBlocks([{kind:'heading',text:'Capítulo de prueba',sourcePage:7},{kind:'paragraph',text:'El bosque guarda silencio. Una luz ilumina el camino.',sourcePage:7},{kind:'note',text:'Nota de prueba.',sourcePage:7},{kind:'page-number',text:'7',sourcePage:7}],'pdf');
   doc.language='es';window.doc=doc;
   window.jobs=[];window.events=[];window.book={title:'QA fixed source',format:'pdf',entryId:'d2e60d82-26b7-4be2-8bd1-3857eeb594cc'};
   window.BookhavenAndroid={availableVoices:()=>JSON.stringify([{name:'QA local',voiceURI:'qa-es',lang:'es-CL',localService:true}]),speechReady:()=>true,
    speak(text,id,voice){jobs.push({text,id,voice});queueMicrotask(()=>dispatchEvent(new CustomEvent('bh-native-tts',{detail:{type:'start',id}})));},
    cancel(){},silence(ms,id){queueMicrotask(()=>dispatchEvent(new CustomEvent('bh-native-tts',{detail:{type:'end',id}})));},mediaState(){},endMedia(){}};
   window.mount=()=>mountReaderV2(document.getElementById('root'),book,doc,{audio:true,sourceMeta:{page:7,total:9,hasText:true},onAnchor:a=>events.push(a),onBoundary:(dir,opts)=>{events.push({dir,opts});return true;}});
   window.reader=mount();
   window.record=()=>JSON.parse(localStorage.getItem('bookhaven.reader.v2'))['entry:'+book.entryId];
   window.tts=(type,id,offset)=>dispatchEvent(new CustomEvent('bh-native-tts',{detail:{type,id,offset}}));
  });
  const reader=page.locator('.rv2');
  await reader.locator('.rv2-block').first().waitFor();
  assert.match(await reader.locator('.rv2-foot').innerText(),/7 \/ 9/);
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
  console.log('PASS fixed source exact page, speech range/resume, stale events ignored, marker persistence and teardown (synthetic speech only).');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
