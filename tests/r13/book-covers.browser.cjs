const {spawn}=require('node:child_process');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const port=4393,base='http://127.0.0.1:'+port+'/';
const server=spawn(process.execPath,['server.cjs','--port',String(port)],{stdio:['ignore','pipe','inherit']});
let b;
(async()=>{
 await new Promise((ok,no)=>{server.stdout.once('data',ok);server.once('exit',x=>no(Error(String(x))));});
 b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),args:['--no-sandbox','--enable-unsafe-swiftshader']});
 const page=await b.newPage();const external=[];
 page.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url());});
 await page.route('**/cover-fixture.pdf',r=>r.fulfill({path:'tests/fixtures/synthetic.pdf',contentType:'application/pdf'}));
 await page.goto(base+'prototype/');
 await page.evaluate(async()=>{
   const {storePdf}=await import('/prototype/pdf-library.mjs'),{mountBookCovers}=await import('/prototype/book-covers.mjs');
   const data=await (await fetch('/cover-fixture.pdf')).blob();
   const pdfKey=await storePdf(data);
   const box=document.createElement('section');box.id='r13-cover-fixture';box.style.cssText='position:fixed;top:0;left:0;width:170px;height:80px;z-index:10000';document.body.append(box);
   mountBookCovers(box,{pdfKey});mountBookCovers(box,{pdfKey},{rear:true});
 });
 await page.waitForFunction(()=>[...document.querySelectorAll('#r13-cover-fixture img')].filter(n=>n.naturalWidth>0&&!n.parentElement.hidden).length===2);
 const titles=await page.locator('#r13-cover-fixture img').evaluateAll(x=>x.map(i=>i.alt).sort());
 assert.deepEqual(titles,['Primera página del PDF','Última página del PDF']);
 const driveFixture='/__native_drive/'+'a'.repeat(32);
 await page.route('**'+driveFixture,r=>r.fulfill({path:'tests/fixtures/synthetic-illustrated-covers.pdf',contentType:'application/pdf'}));
 await page.evaluate(async url=>{
   const {createDriveCoverPreview}=await import('/prototype/drive-cover-preview.mjs');
   window.__previewIds=[];
   window.BookhavenAndroid={previewOriginalPdf(id){
      window.__previewIds.push(id);
      queueMicrotask(()=>fake.dispatchEvent(new CustomEvent('bh-original-library',{detail:{state:'previewReady',id,url}})));
   }};
   const fake=new EventTarget();
   fake.BookhavenAndroid=window.BookhavenAndroid;fake.fetch=window.fetch.bind(window);
   window.BackendSyntheticPreview=createDriveCoverPreview({host:fake});
   const shelf=document.createElement('section');shelf.id='r13-drive-fixture';shelf.style.cssText='position:fixed;top:90px;left:0;width:170px;height:80px;z-index:10000';document.body.append(shelf);
   window.BackendSyntheticPreview.mount(shelf,'book-1');
   window.BackendSyntheticPreview.mount(shelf,'book-1',{rear:true});
   fake.dispatchEvent(new CustomEvent('bh-original-library',{detail:{state:'connected'}}));
 },driveFixture);
 await page.waitForFunction(()=>[...document.querySelectorAll('#r13-drive-fixture img')].filter(n=>n.naturalWidth>0&&!n.parentElement.hidden).length===2);
 assert.deepEqual(await page.evaluate(()=>window.__previewIds),['book-1']);
 assert.deepEqual(external,[]);console.log('PASS: local and synthetic native Drive first/last PDF thumbnails; zero external requests');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(b)await b.close();server.kill();});
