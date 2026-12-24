const {chromium}=require('playwright'),sp=require('@sparticuz/chromium').default,assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const base=path.resolve(process.argv[2]||'.'),fixtures=path.resolve(process.argv[3]||'/tmp/bh-r35-fixtures'),origin='https://appassets.androidplatform.net';
const mime={'.html':'text/html','.css':'text/css','.mjs':'application/javascript','.js':'application/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.ttf':'font/ttf','.mp4':'video/mp4','.webm':'video/webm','.wasm':'application/wasm','.pdf':'application/pdf','.otf':'font/otf','.svg':'image/svg+xml'};
const csp="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";
(async()=>{const browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});try{
 const ctx=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,reducedMotion:'reduce'});const errors=[],external=[];
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin){if(!['blob:','data:'].includes(u.protocol))external.push(u.href);return r.abort();}const rel=decodeURIComponent(u.pathname.slice(1));try{return r.fulfill({body:await fs.readFile(path.join(base,rel)),headers:{'Content-Type':mime[path.extname(rel)]||'application/octet-stream','Content-Security-Policy':csp}})}catch{return r.fulfill({status:404,body:''});}});
 await ctx.addInitScript(()=>{window.calls=[];window.BookhavenAndroid={availableVoices:()=>JSON.stringify([{localService:true,lang:'en-US',voiceURI:'en-mock'},{localService:true,lang:'es-CL',voiceURI:'es-mock'}]),speak:(text,id,voice)=>{calls.push({kind:'speak',text,id,voice});window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id,type:'start'}}))},cancel(){},silence:(ms,id)=>calls.push({kind:'silence',ms,id}),mediaState(){},endMedia(){}};});
 const p=await ctx.newPage();p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(e.message));
 const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}'));
 const getMeta=key=>p.evaluate(async key=>(await import('/prototype/pdf-audio.mjs')).getPdfPreparation(key),key);
 const waitMeta=async(key,pred,timeout=120000)=>{const deadline=Date.now()+timeout;while(Date.now()<deadline){const m=await getMeta(key);if(pred(m))return m;if(m?.status==='error')throw Error(m.error);await p.waitForTimeout(70);}throw Error('Preparation timeout '+JSON.stringify(await getMeta(key))+' '+await p.locator('.pdf-preparation').innerText().catch(()=>''));};
 await p.goto(origin+'/prototype/index.html');await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#library').tap();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready');await p.getByRole('button',{name:'Luna del librero',exact:true}).tap();await p.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open'&&document.querySelector('.physical-shelf')?.dataset.phase==='ready');
 await p.locator('#local-book-input').setInputFiles(['novela-larga.pdf','novela-corta.pdf','pagina-sin-texto.pdf'].map(n=>path.join(fixtures,n)));
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.filter(b=>b.pdfKey).length===3,{},{timeout:120000});
 const books=(await state()).books.filter(b=>b.pdfKey),long=books.find(b=>b.metadata.pages===845),short=books.find(b=>b.metadata.pages===3),blank=books.find(b=>b.metadata.pages===1);
 assert.ok(long&&short&&blank);assert.ok(books.every(b=>!b.textKey&&!b.content));assert.equal(await getMeta(long.pdfKey),null);assert.equal(await getMeta(short.pdfKey),null);
 console.log('PASS import 1→N PDF metadata only, no transcription or textKey');
 // Simulate a pre-existing R34 visual-only record: same original PDF key,
 // old warnings and saved source page, no textKey and no structure.
 await p.evaluate(key=>{const s=JSON.parse(localStorage.getItem('bookhaven-lab-state'));const b=s.books.find(x=>x.pdfKey===key);b.warnings=['PDF guardado para lectura visual; el texto completo supera el límite de narración local.'];delete b.structure;delete b.content;s.bookIndex=s.books.indexOf(b);s.pdfPositions[key]=2;localStorage.setItem('bookhaven-lab-state',JSON.stringify(s));},long.pdfKey);
 await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready);await p.locator('#openbook').tap();await p.locator('.cr2-page canvas').waitFor();await p.waitForFunction(()=>document.querySelector('.cr2-status')?.textContent.includes('Página 2 / 845'));
 const grey=p.getByRole('button',{name:'Preparar audiolibro',exact:true});await grey.waitFor();assert.equal(await grey.getAttribute('data-audio-state'),'unprepared');assert.equal(await p.getByRole('button',{name:'Modo de lectura',exact:true}).count(),0);
 await grey.tap();await waitMeta(long.pdfKey,x=>x?.done>=5&&x.done<845);
 await p.getByRole('button',{name:'Pausar preparación',exact:true}).tap();
 await waitMeta(long.pdfKey,x=>x?.status==='paused');
 let paused=await getMeta(long.pdfKey);assert.ok(paused.done>=5&&paused.done<845);console.log('PASS pause checkpoint',paused.done,'/845');
 await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready);await p.locator('#openbook').tap();await p.locator('.cr2-page canvas').waitFor();await p.getByRole('button',{name:'Continuar preparación del audiolibro'}).tap();
 await waitMeta(long.pdfKey,x=>x?.status==='ready',240000);
 const meta=await getMeta(long.pdfKey);assert.equal(meta.done,845);assert.equal(meta.textPages.length,845);assert.ok(meta.charCount>900000);assert.equal(meta.language,'es');
 assert.ok(await p.evaluate(async key=>{const m=await import('/prototype/pdf-audio.mjs'),doc=await m.getPreparedPdfPage(key,845);return doc.blocks.some(b=>b.kind==='heading')&&doc.blocks.some(b=>b.kind==='page-number')&&doc.blocks.some(b=>b.kind==='running-header')&&doc.blocks.every(b=>b.id.startsWith('p845-b'));},long.pdfKey));
 const green=p.getByRole('button',{name:'Audiolibro preparado'});await green.waitFor();await p.waitForFunction(()=>!document.querySelector('[data-audio-state=ready]').disabled);assert.equal(await green.getAttribute('data-audio-state'),'ready');await p.screenshot({path:path.join(fixtures,'pdf-ready.png')});await green.tap();
 await p.locator('.rv2-block').first().waitFor();const audio=p.getByRole('button',{name:'Audiolibro',exact:true});assert.equal(await audio.getAttribute('aria-pressed'),'true');assert.equal(await p.locator('.rv2-bottom').isVisible(),true);
 await p.getByRole('button',{name:'Reproducir narración',exact:true}).tap();await p.waitForFunction(()=>calls.some(c=>c.kind==='speak'));assert.ok((await p.evaluate(()=>calls.find(c=>c.kind==='speak'))).voice==='es-mock');
 if(await p.locator('.rv2').getAttribute('data-chrome')==='false'){const b=await p.locator('.rv2-text').boundingBox();await p.touchscreen.tap(b.x+b.width*.5,b.y+b.height*.5);}await p.getByRole('button',{name:'Pausar narración',exact:true}).tap();await p.screenshot({path:path.join(fixtures,'pdf-audio-active.png')});
 await audio.tap();assert.equal(await audio.getAttribute('aria-pressed'),'false');assert.equal(await p.locator('.rv2-bottom').isVisible(),false);
 await p.getByRole('button',{name:'Índice',exact:true}).tap();await p.getByRole('spinbutton',{name:'Ir a página original'}).fill('844');await p.getByRole('button',{name:'Ir a página original',exact:true}).tap();
 await p.waitForFunction(()=>document.querySelector('.rv2-foot')?.textContent.includes('Pág. 844 / 845'));
 for(let i=0;i<30;i++){const foot=await p.locator('.rv2-foot').textContent();if(foot.includes('Pág. 845 / 845'))break;await p.locator('.rv2-text').focus();await p.keyboard.press('ArrowRight');await p.waitForTimeout(70);}
 await p.waitForFunction(()=>document.querySelector('.rv2-foot')?.textContent.includes('Pág. 845 / 845'));console.log('PASS bounded page 844→845, 845 pages and '+meta.charCount+' extracted chars, audio selected and voice es');
 // Explicitly restore toolbar if hidden, then original PDF must preserve page.
 if(await p.locator('.rv2').getAttribute('data-chrome')==='false'){const b=await p.locator('.rv2-text').boundingBox();await p.touchscreen.tap(b.x+b.width*.5,b.y+b.height*.5);}
 await p.getByRole('button',{name:'Ver página original del PDF'}).tap();await p.waitForFunction(()=>document.querySelector('.cr2-status')?.textContent.includes('Página 845 / 845'));
 assert.equal(await p.getByRole('button',{name:'Audiolibro preparado'}).getAttribute('data-audio-state'),'ready');
 await p.getByRole('button',{name:'Cerrar PDF'}).tap();
 // Short legacy fixture with original PDF and no textKey. Validate English
 // and scanned PDF status independently via actual reader.
 const select=async key=>{await p.evaluate(key=>{const s=JSON.parse(localStorage.getItem('bookhaven-lab-state'));s.bookIndex=s.books.findIndex(x=>x.pdfKey===key);localStorage.setItem('bookhaven-lab-state',JSON.stringify(s));},key);await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready);await p.locator('#openbook').tap();await p.locator('.cr2-page canvas').waitFor();};
 await select(short.pdfKey);await p.getByRole('button',{name:'Preparar audiolibro',exact:true}).tap();
 await p.getByRole('button',{name:'Audiolibro preparado'}).waitFor({timeout:120000});assert.equal((await getMeta(short.pdfKey)).language,'en');await p.getByRole('button',{name:'Audiolibro preparado'}).tap();await p.locator('.rv2-block').first().waitFor();await p.getByRole('button',{name:'Reproducir narración',exact:true}).tap();await p.waitForFunction(()=>calls.some(c=>c.kind==='speak'));assert.equal((await p.evaluate(()=>calls.find(c=>c.kind==='speak'))).voice,'en-mock');
 // Finish the current bounded sentence queue via the mock native events;
 // the next source page must open and continue automatically.
 await p.evaluate(()=>{window.doneCalls=0;});for(let i=0;i<340;i++){await p.evaluate(()=>{const c=calls[window.doneCalls];if(c){window.doneCalls++;window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id:c.id,type:'end'}}));}});if((await p.locator('.rv2-foot').textContent().catch(()=>''))?.includes('Pág. 2 / 3'))break;await p.waitForTimeout(12);}
 await p.waitForFunction(()=>document.querySelector('.rv2-foot')?.textContent.includes('Pág. 2 / 3'),{},{timeout:30000});
 console.log('PASS automatic narration spans source pages with bounded queue');if(await p.locator('.rv2').getAttribute('data-chrome')==='false'){const b=await p.locator('.rv2-text').boundingBox();await p.touchscreen.tap(b.x+b.width*.5,b.y+b.height*.5);}await p.getByRole('button',{name:'Cerrar libro'}).tap();
 await select(blank.pdfKey);await p.getByRole('button',{name:'Preparar audiolibro',exact:true}).tap();await p.getByRole('button',{name:/Audiolibro no disponible/}).waitFor({timeout:120000});assert.equal((await getMeta(blank.pdfKey)).status,'needs-ocr');assert.ok((await p.locator('.pdf-preparation').innerText()).includes('OCR'));
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS original→prepared→original, English voice, no false OCR, no external network, no runtime errors');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
