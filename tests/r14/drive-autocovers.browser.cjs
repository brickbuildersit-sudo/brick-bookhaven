const {spawn}=require('node:child_process');
const {readFileSync}=require('node:fs');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:4396/';
const server=spawn(process.execPath,['server.cjs','--port','4396'],{stdio:['ignore','pipe','inherit']});
let browser;
(async()=>{
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('exit',code=>reject(Error(String(code))));});
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),args:['--no-sandbox','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:393,height:852}}),external=[];
 page.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url());});
 const scanned=readFileSync('tests/fixtures/synthetic-scanned-cover.pdf');
 const small=readFileSync('tests/fixtures/synthetic-illustrated-covers.pdf');
 // Whitespace/comment before the EOF marker, without modifying xref object offsets.
 const tail=small.lastIndexOf('%%EOF');
 assert.ok(tail>0);
 const large=Buffer.concat([Buffer.from('%'+('p'.repeat(510)+'\n%').repeat(1027)+'\n'),small]);
 assert.ok(large.length>512*1024);
 // A valid PDF bigger than 512 KiB: pad an existing comment region with line
 // breaks after final EOF (PDF.js reads startxref within the final data window,
 // so append whitespace before startxref, preserving xref object offsets).
 const where=small.lastIndexOf('startxref');
 const big=Buffer.concat([small.subarray(0,where),large.subarray(0,large.length-small.length),small.subarray(where)]);
 let pdfRequests=0;
 await page.route('**/__native_drive/**',r=>{
   pdfRequests++;const path=new URL(r.request().url()).pathname;
   return r.fulfill({body:path.endsWith('1')?big:path.endsWith('3')?scanned:small,contentType:'application/pdf'});
 });
 await page.addInitScript(()=>{
    window.__ids=[];
    const event=detail=>window.dispatchEvent(new CustomEvent('bh-original-library',{detail}));
    window.BookhavenAndroid={
      connectOriginalLibrary(){event({state:'connected'});this.refreshOriginalLibrary();},
      refreshOriginalLibrary(){event({state:'catalog',books:Array.from({length:25},(_,i)=>({id:'book-'+(i+1),title:'Sintético '+(i+1),theme:''}))});},
      disconnectOriginalLibrary(){event({state:'disconnected'});},
      importOriginalPdf(){throw Error('No se debe importar');},
      previewOriginalPdf(id){
        window.__ids.push(id);
        const suffix=id.split('-').at(-1);
        setTimeout(()=>event(suffix==='2'?{state:'previewError',id}:{state:'previewReady',id,url:'/__native_drive/'+suffix.padStart(32,'0')}),10);
      },
      cancelOriginalPreview(){}
    };
 });
 await page.goto(base+'prototype/');
 await page.waitForFunction(()=>window.bookhavenQA?.ready);
 await page.locator('#library').click();
 assert.deepEqual(await page.evaluate(()=>window.__ids),[]);
 await page.getByRole('button',{name:'Conectar biblioteca de Drive'}).click();
 const shelf=page.getByRole('region',{name:'Librero de Drive'});
 const tiles=shelf.locator('.shelf-book');
 const decode=async i=>{const cover=tiles.nth(i).locator('img.book-cover-front');await cover.waitFor({timeout:12000});await cover.evaluate(img=>img.decode());};
 await decode(0);
 await decode(2);
 await page.screenshot({path:"captures/r14/auto-cubiertas-inicial-393.png"});
 assert.equal(await tiles.count(),12);
 assert.equal(await tiles.nth(1).locator('img').count(),0);
 assert.equal((await page.evaluate(()=>window.__ids)).includes('book-25'),false,'offscreen book should not begin automatically');
 for(const i of [3,6,11]){
   await tiles.nth(i).scrollIntoViewIfNeeded();
   await decode(i);
 }
 await tiles.nth(2).scrollIntoViewIfNeeded();
 await decode(2);
 const scannedPixel=await tiles.nth(2).locator('img.book-cover-front').evaluate(img=>{
   const c=document.createElement('canvas'),ctx=c.getContext('2d');c.width=c.height=1;
   ctx.drawImage(img,0,0,1,1);return [...ctx.getImageData(0,0,1,1).data];
 });
 assert.ok(scannedPixel[0]>150&&scannedPixel[1]<70&&scannedPixel[2]<100,'2.24MP embedded red scan omitted: '+scannedPixel);
 assert.ok(new Set(await page.evaluate(()=>window.__ids)).size>=6);
 await page.getByRole('button',{name:'Página siguiente del librero'}).click();
 await decode(0);
 assert.ok((await page.evaluate(()=>window.__ids)).includes('book-13'));
 await tiles.nth(8).scrollIntoViewIfNeeded();
 await decode(8);
 await page.screenshot({path:"captures/r14/auto-cubiertas-scroll-393.png"});
 await page.getByRole('button',{name:'Página siguiente del librero'}).click();
 await decode(0);
 assert.ok((await page.evaluate(()=>window.__ids)).includes('book-25'));
 await page.getByRole('button',{name:'Actualizar catálogo'}).click();
 await decode(0);
 assert.equal((await page.evaluate(()=>window.__ids)).filter(id=>id==='book-1').length,1);
 assert.equal(new Set(await page.evaluate(()=>window.__ids)).size,(await page.evaluate(()=>window.__ids)).length);
 assert.ok(pdfRequests>=5);
 assert.deepEqual(external,[]);
 console.log('PASS: flujo móvil 393×852: Biblioteca → Drive, más de cinco precargas (una fallida, una >512KiB y una imagen escaneada de 2,24 MP), otras tras scroll, sin tocar libros ni descarga duplicada ni red externa.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();server.kill();});
