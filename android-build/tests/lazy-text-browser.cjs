const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.env.BOOKHAVEN_APK_ASSETS),origin='https://appassets.androidplatform.net',legacy=process.env.EXPECT_EAGER==='1';
const mime={'.mjs':'application/javascript','.js':'application/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ttf':'font/ttf','.woff2':'font/woff2','.wasm':'application/wasm','.ogg':'audio/ogg'};
(async()=>{
 const browser=await chromium.launch({executablePath:await portable.executablePath(),args:portable.args});
 try{
  const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true}),errors=[],external=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>{
    window.qaTextReads=[];
    const original=IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get=function(key){if(this.name==='book-text')window.qaTextReads.push(key);return original.call(this,key);};
  });
  await page.route('**/*',async r=>{
    const u=new URL(r.request().url());if(u.origin!==origin){if(!['blob:','data:'].includes(u.protocol))external.push(u.href);return r.abort();}
    if(u.pathname==='/qa-setup')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Synthetic QA setup</title>'});
    const rel=decodeURIComponent(u.pathname.slice(1));if(rel.includes('..')||rel.includes('\\'))return r.fulfill({status:403});
    const file=path.join(root,rel);if(!fs.existsSync(file)||!fs.statSync(file).isFile())return r.fulfill({status:404});
    return r.fulfill({body:fs.readFileSync(file),headers:{'content-type':mime[path.extname(file)]||'application/octet-stream'}});
  });
  await page.goto(origin+'/qa-setup');
  await page.evaluate(async()=>{
    const {storeBookText}=await import('/prototype/book-content.mjs');
    const books=[];
    for(let i=0;i<30;i++){
      const title='Synthetic Text '+String(i).padStart(2,'0');
      const content=title+'\n\n'+('Original synthetic test body. ').repeat(1800);
      books.push({title,format:'txt',textKey:await storeBookText(content)});
    }
    localStorage.setItem('bookhaven-lab-state',JSON.stringify({books,bookIndex:0,page:0,motion:false,positions:{}}));
  });
  await page.goto(origin+'/prototype/index.html');await page.waitForFunction(()=>window.bookhavenQA?.ready===true,null,{timeout:90000});
  const initial=await page.evaluate(()=>window.qaTextReads.length);assert.equal(initial,legacy?30:1);
  await page.locator('#library').tap();await page.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready');
  if(await page.locator('.physical-shelf').getAttribute('data-doors')!=='open'){
    await page.getByRole('button',{name:'Luna del librero'}).tap();await page.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open');
  }
  await page.getByRole('button',{name:'Buscar en la biblioteca'}).tap();
  await page.getByRole('searchbox',{name:'Buscar un libro'}).fill('Synthetic Text 15');
  await page.getByRole('button',{name:'Abrir ficha de Synthetic Text 15',exact:true}).tap();
  await page.getByRole('button',{name:'Leer',exact:true}).tap();
  await page.locator('.rv2-block').first().waitFor();
  assert.match(await page.locator('.rv2-text').innerText(),/Synthetic Text 15|Original synthetic test body/);
  const after=await page.evaluate(()=>window.qaTextReads.length);
  // loadBookStructure may make one further read of the selected text record.
  assert.ok(after>=initial&&after<=initial+2,JSON.stringify({initial,after}));
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log(JSON.stringify({status:'PASS',mode:legacy?'eager baseline':'lazy selected record',initialReads:initial,afterSelection:after,errors,external}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
