const {spawn}=require('node:child_process'),{readFileSync}=require('node:fs');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base='http://127.0.0.1:4397/',server=spawn(process.execPath,['server.cjs','--port','4397'],{stdio:['ignore','pipe','inherit']});
let browser;
(async()=>{
 await new Promise((res,rej)=>{server.stdout.once('data',res);server.once('exit',c=>rej(Error(String(c))))});
 browser=await chromium.launch({headless:true,executablePath:await require('@sparticuz/chromium').default.executablePath(),args:['--no-sandbox','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:393,height:852}}),external=[],errors=[];
 page.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url())});
 page.on('pageerror',e=>errors.push(String(e)));
 const bytes=readFileSync(process.env.LARGE_PDF_FIXTURE||'/tmp/bookhaven-large-scan.pdf');
 assert(bytes.length>34_133_566);
 const token='a'.repeat(32),full='b'.repeat(32);let rangeBytes=0,rangeCalls=0,fullCalls=0;
 await page.route('**/__native_drive_range/**',r=>{
   const path=new URL(r.request().url()).pathname,parts=path.split('/');
   assert.equal(parts[2],token);
   const start=Number(parts[3]),end=Number(parts[4]);assert(end>start&&end<=bytes.length&&end-start<=1024*1024);
   rangeBytes+=end-start;rangeCalls++;
   return r.fulfill({body:bytes.subarray(start,end),contentType:'application/octet-stream'});
 });
 await page.route('**/__native_drive/**',r=>{
   assert.equal(new URL(r.request().url()).pathname,'/__native_drive/'+full);fullCalls++;
   return r.fulfill({body:bytes,contentType:'application/pdf',headers:{'content-length':String(bytes.length)}});
 });
 await page.addInitScript(({length,token,full})=>{
   const event=detail=>window.dispatchEvent(new CustomEvent('bh-original-library',{detail}));
   window.BookhavenAndroid={
     connectOriginalLibrary(){event({state:'connected'});this.refreshOriginalLibrary();},
     refreshOriginalLibrary(){event({state:'catalog',books:[{id:'large-scan',title:'Libro sintético grande',theme:'Prueba'}]});},
     disconnectOriginalLibrary(){event({state:'disconnected'});},
     previewOriginalPdf(id){setTimeout(()=>event({state:'rangeReady',id,size:length,url:'/__native_drive_range/'+token}),10)},
     cancelOriginalPreview(){},
     importOriginalPdf(id){setTimeout(()=>event({state:'importReady',id,title:'Libro sintético grande',url:'/__native_drive/'+full}),20)}
   };
 },{length:bytes.length,token,full});
 await page.goto(base+'prototype/');await page.waitForFunction(()=>window.bookhavenQA?.ready);
 await page.locator('#library').click();
 await page.getByRole('button',{name:'Conectar biblioteca de Drive'}).click();
 const shelf=page.getByRole('region',{name:'Librero de Drive'}),cover=shelf.locator('img.book-cover-front');
 await cover.first().waitFor({timeout:110000});await cover.first().evaluate(img=>img.decode());
 const pixel=await cover.first().evaluate(img=>{const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d');ctx.drawImage(img,0,0,1,1);return [...ctx.getImageData(0,0,1,1).data]});
 assert(pixel[0]>150&&pixel[1]<70,'Expected actual red scanned cover '+pixel);
 assert(rangeCalls>0&&rangeBytes<bytes.length/4,'Range optimization failed: '+rangeBytes);
 assert.equal(fullCalls,0);
 await shelf.locator('.shelf-book').first().click();
 await page.getByRole('button',{name:'Última página',exact:true}).click();
 const rear=shelf.locator('img.book-cover-rear').first();await rear.waitFor();await rear.evaluate(img=>img.decode());
 const rearPixel=await rear.evaluate(img=>{const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d');ctx.drawImage(img,0,0,1,1);return [...ctx.getImageData(0,0,1,1).data]});
 assert(rearPixel[2]>140&&rearPixel[0]<60,'Expected actual blue last page '+rearPixel);
 await page.screenshot({path:'captures/r15/large-pdf-covers.png'});
 await page.getByRole('button',{name:'Importar PDF'}).click();
 await page.getByText('Copia guardada',{exact:false}).waitFor({timeout:120000});
 assert.equal(fullCalls,1);
 await page.getByRole('button',{name:'Leer copia local'}).click();
 await page.locator('canvas[data-pdf-page="1"]').waitFor({timeout:30000});
 await page.screenshot({path:'captures/r15/large-pdf-reader.png'});
 await page.reload();await page.waitForFunction(()=>window.bookhavenQA?.ready);
 await page.locator('#library').click();await page.getByText('Libro sintético grande',{exact:true}).first().waitFor();
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:'PASS',size:bytes.length,rangeCalls,rangeBytes,fullCalls,pixel,rearPixel,retainedAfterReload:true}));
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(browser)await browser.close();server.kill()});
