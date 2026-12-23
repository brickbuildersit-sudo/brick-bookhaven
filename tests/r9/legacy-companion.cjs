const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const root = path.resolve(__dirname,'../..');
const port = process.env.LEGACY_TEST_PORT || '4213';
const base = 'http://127.0.0.1:'+port+'/';
const server = spawn(process.execPath,[path.join(root,'server.cjs'),'--port',port],{stdio:['ignore','pipe','inherit']});
const requestOK = url => url.startsWith(base)||url.startsWith('data:')||url.startsWith('blob:');
let browser;
(async()=>{
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',c=>reject(Error('server exit '+c)));});
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),args:['--no-sandbox','--enable-unsafe-swiftshader']});
 const p=await browser.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true});
 const external=[],errors=[],bad=[];
 const captures=path.join(root,'captures');
 const fit=()=>p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1 && [...document.querySelectorAll('#legacy-bar a')].every(a=>{const r=a.getBoundingClientRect();return r.left>=0&&r.right<=window.innerWidth+1;}));
 p.on('request',r=>{if(!requestOK(r.url())) external.push(r.url());});
 p.on('pageerror',e=>errors.push(e.message));
 p.on('response',r=>{if(r.status()>=400)bad.push([r.status(),r.url()]);});
 await p.route('**/*',r=>requestOK(r.request().url())?r.continue():r.abort());
 await p.goto(base+'prototype/');
 await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#library').click();
 await p.getByRole('link',{name:/Abrir biblioteca clásica/}).click();
 await p.waitForURL(/\/legacy\/?$/);
 await p.getByRole('link',{name:'Añadir PDF / TXT'}).click();
 await p.getByRole('heading',{name:'Añadir un libro propio'}).waitFor();
 const pdf=path.join(root,'legacy/art/kids/synthetic-demo.pdf');
 await p.locator('input[type=file]').first().setInputFiles(pdf);
 await p.getByRole('button',{name:'Ponerlo en la estantería'}).click();
 await p.waitForURL(/\/legacy\/?$/);
 const book=await p.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven.v1')).books.find(b=>b.kind==='pdf'));
 assert.equal(book.pageCount,2);assert.equal(book.hasText,true);assert.ok(book.fileKey);
 assert.match(JSON.stringify(book.pages),/La luna de papel/);
 const idb=async()=>p.evaluate(key=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('bookhaven-files',1);
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{const db=open.result;const r=db.transaction('pdfs','readonly').objectStore('pdfs').get(key);r.onerror=()=>reject(r.error);r.onsuccess=()=>{resolve(r.result&&{size:r.result.size,type:r.result.type});db.close();};};
 }),book.fileKey);
 assert.deepEqual(await idb(),{size:fs.statSync(pdf).size,type:'application/pdf'});
 await p.reload();assert.deepEqual(await idb(),{size:fs.statSync(pdf).size,type:'application/pdf'});
 await p.getByRole('link',{name:'Mercado local'}).click();
 const store=p.locator('article').filter({has:p.getByRole('heading',{name:'Torre de los Magos'})});
 await store.getByRole('heading',{name:'Torre de los Magos'}).waitFor();
 await p.waitForFunction(()=>[...document.querySelectorAll('#root article img')].filter(i=>i.complete&&i.naturalWidth>0).length===2);
 assert.equal(await fit(),true,'market at 393px');
 await p.screenshot({path:path.join(captures,'r9-legacy-market-393.png'),fullPage:true});
 await store.getByRole('button',{name:'Adquirir gratis'}).click();
 await store.getByRole('link',{name:'Abrir sala en Mi rincón'}).waitFor();
 await p.reload();await store.getByRole('link',{name:'Abrir sala en Mi rincón'}).click();
 await p.waitForURL(/\/legacy\/?$/);
 await p.getByText('Torre de los Magos',{exact:true}).first().waitFor();
 await p.getByRole('link',{name:/Sala de la Luna/}).click();
 await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#shop').click();
 await p.waitForURL(/\/legacy\/mercado$/);
 await p.getByRole('heading',{name:'Mercado de objetos'}).waitFor();
 await p.getByRole('link',{name:/Sala de la Luna/}).click();
 await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#listen').click();
 await p.waitForURL(/\/legacy\/\?vista=audio$/);
 await p.getByText('Bookhaven Lab 0.3.4',{exact:true}).waitFor();
 assert.equal(await fit(),true,'reader at 393px');
 await p.screenshot({path:path.join(captures,'r9-legacy-reader-393.png')});
 // Controlled only: inject two browser voices and require the original player
 // to speak exactly with the local Spanish voice, then cancel on pause.
 await p.addInitScript(()=>{
  window.__legacyVoiceCalls=[];
  const fake=new EventTarget();
  fake.getVoices=()=>[
   {voiceURI:'synthetic-remote-es',name:'Synthetic remote',lang:'es-CL',localService:false},
   {voiceURI:'synthetic-local-es',name:'Synthetic local',lang:'es-CL',localService:true}
  ];
  fake.speak=(utterance)=>{window.__legacyVoiceCalls.push({kind:'speak',voice:utterance.voice?.voiceURI,text:utterance.text});utterance.onstart?.({});};
  fake.cancel=()=>{window.__legacyVoiceCalls.push({kind:'cancel'});};
  Object.defineProperty(window,'speechSynthesis',{value:fake,configurable:true});
  Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class{constructor(text){this.text=text;}},configurable:true});
 });
 await p.reload();
 const play=p.getByRole('button',{name:'Escuchar',exact:true});
 await play.first().waitFor();
 await p.waitForFunction(()=>Array.from(document.querySelectorAll('button[aria-label="Escuchar"]')).some(b=>!b.disabled));
 await play.first().click();
 const spoken=await p.evaluate(()=>window.__legacyVoiceCalls.filter(x=>x.kind==='speak'));
 assert.equal(spoken.length,1);assert.equal(spoken[0].voice,'synthetic-local-es');assert.ok(spoken[0].text.length>1);
 const beforePause=await p.evaluate(()=>window.__legacyVoiceCalls.filter(x=>x.kind==='cancel').length);
 await p.getByRole('button',{name:'Pausar',exact:true}).first().click();
 assert.ok(await p.evaluate(()=>window.__legacyVoiceCalls.filter(x=>x.kind==='cancel').length)>beforePause);

 const blocked=await p.request.get(base+'legacy/invalid.js');assert.equal(blocked.status(),404);
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
 console.log(JSON.stringify({result:'PASS 0.3.7 APK companion shell, PDF extraction and IndexedDB persistence after reload, local free unlock and real scene, room round trip, original audio UI with deterministic synthetic local-voice selection/play/pause, 393px route layout, and zero external page requests',knownLimits:['physical Android native speech NOT_RUN by this browser test','original private PDF excluded','legacy store exposes local free entitlements only'],requestErrors:bad,pageErrors:errors,external},null,2));
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(browser)await browser.close();server.kill();});
