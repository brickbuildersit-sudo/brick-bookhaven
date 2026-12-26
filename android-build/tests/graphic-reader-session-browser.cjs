// Real graphical reader, locally generated raster pages in actual IndexedDB.
// No user comic, no real PDF renderer or OCR required.
const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const {readFileSync}=require('node:fs'),{resolve}=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:await portable.executablePath(),args:portable.args});
 try{
  const origin='https://graphic-session-lab.invalid',page=await browser.newPage({viewport:{width:393,height:852},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
   if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/prototype/reader-v2.css"><main id="root" style="position:fixed;inset:0"></main>'});
   if(!/^\/prototype\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:css|mjs)$/.test(u.pathname))return r.abort();
   return r.fulfill({contentType:u.pathname.endsWith('.css')?'text/css':'text/javascript',body:readFileSync(resolve('.'+u.pathname))});
  });
  await page.goto(origin);
  await page.evaluate(async()=>{
   const {mountComicReader}=await import('/prototype/comic-reader.mjs'),{storeComicPages}=await import('/prototype/comic-library.mjs');
   const pages=[];for(let i=0;i<5;i++){
    const canvas=document.createElement('canvas');canvas.width=i===3?600:320;canvas.height=480;
    const ctx=canvas.getContext('2d');ctx.fillStyle=['#163566','#325a37','#784236','#443d66','#aa6c32'][i];ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#fff';ctx.fillText('Original QA '+i,25,50);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));pages.push({name:'page'+i+'.png',blob,width:canvas.width,height:canvas.height});
   }
   const comicKey=await storeComicPages(pages);
   window.book={title:'QA original graphical',format:'cbz',entryId:'34a6231e-78c1-4fa6-8af3-e3bbbf654be3',comicKey};
   window.mount=()=>mountComicReader(document.getElementById('root'),book);
   window.reader=mount();
  });
  const reader=page.locator('.cr2');
  async function ready(){await page.waitForFunction(()=>document.querySelector('.cr2')?.dataset.rendering==='false');}
  async function pageText(text){await ready();assert.equal(await reader.locator('.cr2-status').innerText(),text);}
  await pageText('Página 1 / 5');
  await reader.getByRole('button',{name:'Página siguiente'}).click();await pageText('Página 2 / 5');
  await reader.getByRole('button',{name:'Páginas dobles'}).click();await ready();
  assert.deepEqual(await reader.locator('[data-index]').evaluateAll(nodes=>nodes.map(n=>n.dataset.index)),['1','2']);
  await reader.getByRole('button',{name:'Modo de lectura'}).click();await ready();
  assert.deepEqual(await reader.locator('[data-index]').evaluateAll(nodes=>nodes.map(n=>n.dataset.index)),['2','1']);
  await reader.getByRole('button',{name:'Página siguiente'}).click();await pageText('Página 4 / 5');
  assert.equal(await reader.locator('[data-index]').count(),1); // panoramic page
  await reader.getByRole('button',{name:'Página siguiente'}).click();await pageText('Página 5 / 5');
  await reader.getByRole('button',{name:'Página siguiente'}).click();await pageText('Página 5 / 5');
  await page.evaluate(()=>{reader.destroy();window.reader=mount();});await pageText('Página 5 / 5');
  await page.evaluate(()=>reader.destroy());assert.equal(await reader.count(),0);assert.deepEqual(errors,[]);
  console.log('PASS actual graphic reader: local IDB pages, forward/back bounds, double/RTL order, panorama and persistent reopen.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
