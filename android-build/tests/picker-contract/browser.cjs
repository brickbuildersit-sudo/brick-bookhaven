const {chromium}=require('playwright');
const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
const base=path.resolve(process.env.BOOKHAVEN_APK_ASSETS||'web'),fixture=path.resolve(process.env.BOOKHAVEN_TEST_FIXTURES||'fixtures'),origin='https://appassets.androidplatform.net';
const mime={'.mjs':'application/javascript','.js':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.wasm':'application/wasm','.ogg':'audio/ogg','.txt':'text/plain','.mp3':'audio/mpeg','.wav':'audio/wav'};
const csp="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true}), errors=[],external=[],requests=[];
  page.on('pageerror',e=>errors.push(String(e)));await page.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin!==origin){if(!['data:','blob:'].includes(u.protocol))external.push(u.href);return r.abort();}
   const rel=decodeURIComponent(u.pathname).replace(/^\//,'');if(rel.includes('..')||rel.includes('\\'))return r.fulfill({status:403});
   const f=path.join(base,rel);if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:'Not found'});
   requests.push(rel);return r.fulfill({body:fs.readFileSync(f),headers:{'content-type':mime[path.extname(f)]||'application/octet-stream','content-security-policy':csp,'cache-control':'no-store','x-content-type-options':'nosniff'}});
  });
  await page.goto(origin+'/prototype/index.html');await page.waitForFunction(()=>window.bookhavenQA?.ready===true,null,{timeout:60000});
  await page.locator('#library').click();const input=page.locator('#local-book-input');
  assert.equal(await input.getAttribute('accept'),null);assert.equal(await input.getAttribute('multiple'),'');
  const all=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books||[]);
  const payload=name=>({name,mimeType:'application/octet-stream',buffer:fs.readFileSync(path.join(fixture,name))});
  const names=['Generic Test RAR.cbr','Generic Test ZIP.cbz','Generic Test Text.txt','Generic Test EPUB.epub','Generic Test PDF.pdf'];
  await input.setInputFiles(names.map(payload));
  await page.waitForFunction(()=>{const books=JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books||[];return ['cbr','cbz','txt','epub','pdf'].every(f=>books.some(b=>b.format===f&&b.title?.includes('Generic Test')))},null,{timeout:120000});
  const records=(await all()).filter(b=>b.title?.includes('Generic Test')).map(({format,title,metadata,comicKey,pdfKey,textKey})=>({format,title,pages:metadata?.pages,comicKey:!!comicKey,pdfKey:!!pdfKey,textKey:!!textKey}));
  assert.equal(records.length,5);assert.ok(records.find(b=>b.format==='cbr').comicKey);assert.ok(records.find(b=>b.format==='cbz').comicKey);
  const before=(await all()).length;
  await input.setInputFiles(['Unsupported Test.apk','Unknown Test.bin','Spoofed Test.cbr'].map(payload));
  await page.waitForFunction(()=>{const x=document.querySelector('.library-sync-title');return x&&/3|error|fall|rechaz|termin|complet/i.test(x.textContent)},null,{timeout:30000});
  await page.waitForTimeout(1500);
  assert.equal((await all()).length,before,'invalid and spoofed formats must not create books');
  const realRecords=[];
  // Optional explicitly authorized files; none are bundled or uploaded.
  if(process.env.AUTHORIZED_CBR_FIXTURE&&process.env.AUTHORIZED_CBZ_FIXTURE){
   const cbr=Number(process.env.AUTHORIZED_CBR_PAGES),cbz=Number(process.env.AUTHORIZED_CBZ_PAGES);
   assert.ok(Number.isInteger(cbr)&&cbr>0&&Number.isInteger(cbz)&&cbz>0);
   const userInputs=[[process.env.AUTHORIZED_CBR_FIXTURE,'authorized.cbr'],[process.env.AUTHORIZED_CBZ_FIXTURE,'authorized.cbz']].map(([p,name])=>({name,mimeType:'application/octet-stream',buffer:fs.readFileSync(p)}));
   await input.setInputFiles(userInputs);
   await page.waitForFunction(({cbr,cbz})=>{const books=JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books||[];return books.some(b=>b.format==='cbr'&&b.metadata?.pages===cbr&&b.coverFront)&&books.some(b=>b.format==='cbz'&&b.metadata?.pages===cbz&&b.coverFront)},{cbr,cbz},{timeout:120000});
   realRecords.push(...(await all()).filter(b=>b.metadata?.pages===cbr&&b.format==='cbr'||b.metadata?.pages===cbz&&b.format==='cbz').map(b=>({format:b.format,pages:b.metadata.pages,cover:!!b.coverFront,stored:!!b.comicKey})));
   assert.equal(realRecords.length,2);assert.ok(realRecords.every(b=>b.cover&&b.stored));
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log(JSON.stringify({status:'PASS signed APK extracted assets – actual UI input onchange and import pipeline; OS picker intentionally bypassed by setInputFiles',records,realRecords,negative:['.apk generic MIME rejected','.bin generic MIME rejected','ZIP named CBR rejected'],requests:requests.length,errors,external,androidPhysical:'NOT_RUN'},null,2));
  // Deliberately no screenshots of user books.
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
