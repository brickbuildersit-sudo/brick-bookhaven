const portable=require('@sparticuz/chromium').default;
const os=require('node:os');
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('assert/strict');
const root=path.resolve(process.env.BOOKHAVEN_APK_ASSETS),origin='https://appassets.androidplatform.net';
const mime={'.mjs':'application/javascript','.js':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ttf':'font/ttf','.wasm':'application/wasm','.ogg':'audio/ogg','.txt':'text/plain'};
const evidence=process.env.BOOKHAVEN_EVIDENCE_DIR||fs.mkdtempSync(path.join(os.tmpdir(),'bookhaven-qa-'));
fs.mkdirSync(evidence,{recursive:true});
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||await portable.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--enable-unsafe-swiftshader']});
try{
const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true}),errors=[],external=[];
page.on('pageerror',e=>errors.push(String(e)));
await page.addInitScript(()=>{
 window.speechJobs=[];window.BookhavenAndroid={
  availableVoices:()=>JSON.stringify([{name:'QA es-CL',voiceURI:'qa-es',lang:'es-CL',localService:true},{name:'QA en-US',voiceURI:'qa-en',lang:'en-US',localService:true}]),
  speechReady:()=>true,speak(text,id,voice,rate){window.speechJobs.push({text,id,voice});queueMicrotask(()=>dispatchEvent(new CustomEvent('bh-native-tts',{detail:{type:'start',id}})))},
  cancel(){},silence(ms,id){queueMicrotask(()=>dispatchEvent(new CustomEvent('bh-native-tts',{detail:{type:'end',id}})))},mediaState(){},endMedia(){},setRoomMusic(){}
 };
 window.qaEnd=()=>{const id=window.speechJobs.at(-1).id;dispatchEvent(new CustomEvent('bh-native-tts',{detail:{type:'end',id}}));};
});
await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin){if(!['data:','blob:'].includes(u.protocol))external.push(u.href);return r.abort();}
 const rel=decodeURIComponent(u.pathname).replace(/^\//,'');if(rel.includes('..')||rel.includes('\\'))return r.fulfill({status:403});const file=path.join(root,rel);
 if(!fs.existsSync(file)||!fs.statSync(file).isFile())return r.fulfill({status:404});
 await r.fulfill({body:fs.readFileSync(file),headers:{'content-type':mime[path.extname(file)]||(path.basename(file).startsWith('LICENSE')?'text/plain':'application/octet-stream'),'cache-control':'no-store'}});
});
await page.goto(origin+'/prototype/index.html');await page.waitForFunction(()=>window.bookhavenQA?.ready,true,{timeout:90000});
await page.locator('#settings').tap();await page.getByRole('button',{name:'Acerca de BookHaven'}).tap();
assert.match(await page.locator('.bh-about-card').innerText(),/0\.50\.5/);assert.match(await page.locator('.bh-about-card').innerText(),/No está a la venta/);
await page.getByText('Componentes y licencias',{exact:true}).tap();await page.getByRole('button',{name:'fflate · MIT'}).tap();await page.waitForFunction(()=>[...document.querySelectorAll('.bh-about-license pre')].some(x=>!x.hidden&&/MIT License/i.test(x.textContent)));
await page.screenshot({path:path.join(evidence,'r496-about.png'),animations:'disabled'});
await page.getByRole('button',{name:'Volver a Ajustes'}).tap();await page.getByRole('button',{name:'Acerca de BookHaven'}).waitFor();await page.locator('#close').tap();
await page.locator('#listen').tap();await page.getByRole('button',{name:'Reproducir narración'}).tap();
await page.waitForFunction(()=>document.querySelector('.rv2')?.dataset.audioInk==='true');assert.ok(await page.locator('[data-ink="future"]').count());await page.evaluate(()=>window.qaEnd());await page.waitForTimeout(650);
assert.ok(await page.locator('[data-ink="past"]').count());assert.equal(await page.locator('.rv2').getAttribute('data-chrome'),'false');await page.locator('.rv2-text').tap({position:{x:150,y:150}});await page.getByRole('button',{name:'Cerrar libro'}).tap();
// The same real reader component receives one original source page for PDF/OCR
// and text blocks for reflow. Drive auth and TTS use no private material here.
for(const format of ['pdf','ocr','epub','txt']){
 await page.evaluate(async format=>{
  window.current?.destroy();document.querySelector('#qa-ink')?.remove();
  const root=document.createElement('div');root.id='qa-ink';root.style.cssText='position:fixed;inset:0;z-index:999;width:100%;height:100%;background:#25211e';document.body.append(root);
  const {mountReaderV2}=await import('/prototype/reader-v2.mjs');const {documentFromBlocks}=await import('/prototype/reader-document.mjs');
  const doc=documentFromBlocks([{kind:'paragraph',text:'El bosque guarda silencio. Una luz ilumina el camino.',sourcePage:7},{kind:'paragraph',text:'La segunda historia empieza aquí. Termina con calma.',sourcePage:7},{kind:'page-number',text:'7',sourcePage:7}],format);
  doc.language='es';
  window.current=mountReaderV2(root,{title:'QA '+format,metadata:{language:'es'}},doc,{audio:true,sourceMeta:['pdf','ocr'].includes(format)?{page:7,total:9,hasText:true}:null});
 },format);
 const reader=page.locator('#qa-ink .rv2');await reader.locator('.rv2-block').first().waitFor();
 const play=reader.getByRole('button',{name:'Reproducir narración'});await play.tap();await page.waitForFunction(()=>document.querySelector('#qa-ink .rv2')?.dataset.audioInk==='true');
 await page.waitForTimeout(650);
 assert.ok(await reader.locator('[data-ink="current"]').count());assert.ok(await reader.locator('[data-ink="future"]').count());
 const data=await reader.locator('[data-ink="future"]').first().evaluate(n=>({opacity:getComputedStyle(n).opacity,rect:n.getBoundingClientRect().width}));assert.equal(Number(data.opacity),0);assert.ok(data.rect>0,'future retains layout');
 await page.evaluate(()=>window.qaEnd());await page.waitForTimeout(650);assert.ok(await reader.locator('[data-ink="past"]').count());
 await page.evaluate(()=>window.qaEnd());await page.waitForTimeout(650);assert.ok(await reader.locator('.rv2-block:nth-child(2) [data-ink="current"]').count());
 if(['pdf','ocr'].includes(format))assert.match(await reader.locator('.rv2-foot').innerText(),/7 \/ 9/);
 await page.screenshot({path:path.join(evidence,'r496-'+format+'.png'),animations:'disabled'});
 await reader.locator('.rv2-text').tap({position:{x:150,y:150}});await reader.getByRole('button',{name:'Pausar narración'}).tap();assert.equal(await reader.getAttribute('data-audio-ink'),'true');await reader.getByRole('button',{name:'Ajustes de lectura'}).tap();await reader.getByRole('button',{name:'Lectura encantada del audiolibro'}).tap();assert.equal(await reader.getAttribute('data-audio-ink'),'false');assert.equal(await reader.locator('[data-ink]').count(),0);await reader.getByRole('button',{name:'Lectura encantada del audiolibro'}).tap();await reader.getByRole('button',{name:'Oscuro',exact:true}).tap();await reader.getByRole('button',{name:'Ocultar panel'}).tap();await reader.getByRole('button',{name:'Reproducir narración'}).tap();await page.waitForFunction(()=>document.querySelector('#qa-ink .rv2')?.dataset.audioInk==='true');assert.equal(await reader.getAttribute('data-theme'),'dark');
 await page.evaluate(()=>window.current.destroy());
}
assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log(JSON.stringify({status:'PASS',views:['about','demo','pdf','ocr','epub','txt'],speechEvents:'synthetic native bridge',errors,external}));
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
