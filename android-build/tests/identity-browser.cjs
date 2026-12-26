const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.env.BOOKHAVEN_APK_ASSETS),fixtures=path.resolve(process.env.BOOKHAVEN_IDENTITY_FIXTURES);
const legacy=process.env.EXPECT_LEGACY==='1',origin='https://appassets.androidplatform.net';
const mime={'.mjs':'application/javascript','.js':'application/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ttf':'font/ttf','.woff2':'font/woff2','.wasm':'application/wasm','.ogg':'audio/ogg'};
(async()=>{
 const browser=await chromium.launch({executablePath:await portable.executablePath(),args:portable.args});
 try{
  const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
  const errors=[],external=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',async r=>{
    const u=new URL(r.request().url());if(u.origin!==origin){if(!['blob:','data:'].includes(u.protocol))external.push(u.href);return r.abort();}
    const rel=decodeURIComponent(u.pathname.slice(1));if(rel.includes('..')||rel.includes('\\'))return r.fulfill({status:403});
    const file=path.join(root,rel);if(!fs.existsSync(file)||!fs.statSync(file).isFile())return r.fulfill({status:404});
    return r.fulfill({body:fs.readFileSync(file),headers:{'content-type':mime[path.extname(file)]||'application/octet-stream'}});
  });
  const shelf=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books.filter(b=>b.format==='cbr'));
  const waitCount=async n=>{
    for(let i=0;i<180;i++){
      const data=await page.evaluate(()=>({count:JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.filter(b=>b.format==='cbr').length||0,
        status:document.querySelector('.library-sync-title')?.textContent,detail:document.querySelector('.library-sync-detail')?.textContent}));
      if(i%10===0)console.log('Import progress',data);
      if(data.count===n)return;
      if(data.status?.includes('con error')&&!data.status?.includes('Importando'))throw Error(JSON.stringify(data));
      await page.waitForTimeout(1000);
    }throw Error('Import count timeout');
  };
  const importFiles=async ns=>{await page.locator('#local-book-input').setInputFiles(ns.map(n=>path.join(fixtures,String(n),'Same title.cbr')));};
  const openLibrary=async()=>{
    await page.locator('#library').tap();await page.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready');
    if(await page.locator('.physical-shelf').getAttribute('data-doors')!=='open'){
      await page.getByRole('button',{name:'Luna del librero'}).tap();
      await page.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.doors==='open');
    }
  };
  await page.goto(origin+'/prototype/index.html');await page.waitForFunction(()=>window.bookhavenQA?.ready===true,null,{timeout:90000});
  await openLibrary();await importFiles([1,2]);await waitCount(2);
  await page.waitForFunction(()=>!document.querySelector('.library-sync-controls button'),null,{timeout:180000});
  const first=await shelf();assert.equal(first[0].title,first[1].title);assert.notEqual(first[0].comicKey,first[1].comicKey);
  console.log('Imported two distinct RAR4 archives',first.map(b=>({title:b.title,hash:!!b.contentHash,entry:!!b.entryId})));
  const find=()=>page.getByRole('button',{name:'Abrir ficha de Same title',exact:true});
  // Two same-title books appear as independent hits.
  const search=page.getByRole('button',{name:'Buscar en la biblioteca'});
  await search.tap();await page.getByRole('searchbox',{name:'Buscar un libro'}).fill('Same title');await find().first().waitFor();
  assert.equal(await find().count(),2);
  const close=async()=>{await page.getByRole('button',{name:'Cerrar cómic',exact:true}).tap();await page.waitForTimeout(1000);};
  const open=async i=>{const b=find().nth(i);if(await b.getAttribute('aria-expanded')!=='true')await b.tap();await page.getByRole('button',{name:'Leer',exact:true}).tap();await page.getByText(/Página [1-3] \/ 3/).waitFor();};
  await open(0);console.log('first open');
  await page.getByRole('button',{name:'Página siguiente',exact:true}).tap();
  await page.getByText('Página 2 / 3',{exact:true}).waitFor();await close();
  await open(1);console.log('second open');
  const expected=legacy?'Página 2 / 3':'Página 1 / 3';
  await page.getByText(expected,{exact:true}).waitFor();
  await close();console.log('separate page before restart');
  await page.reload();await page.waitForFunction(()=>window.bookhavenQA?.ready===true,null,{timeout:90000});
  await openLibrary();await search.tap();await page.getByRole('searchbox',{name:'Buscar un libro'}).fill('Same title');await find().first().waitFor();
  console.log('after restart visible');const restarted=await shelf();assert.deepEqual(restarted.map(b=>b.comicKey),first.map(b=>b.comicKey));
  if(!legacy){
    assert.deepEqual(restarted.map(b=>b.entryId),first.map(b=>b.entryId));
    assert.equal(new Set(first.map(b=>b.entryId)).size,2);
    assert.equal(new Set(first.map(b=>b.contentHash)).size,2);
    await open(0);await page.getByText('Página 2 / 3',{exact:true}).waitFor();await close();
    await open(1);await page.getByText('Página 1 / 3',{exact:true}).waitFor();await close();
    // Remove only the first local copy and import the same bytes again. The
    // stable entry identity and comic page, not the display title, restore it.
    const firstHit=find().first();if(await firstHit.getAttribute('aria-expanded')!=='true')await firstHit.tap();
    await page.getByRole('button',{name:'Quitar del librero',exact:true}).tap();
    const dialog=page.getByRole('dialog',{name:'Quitar del librero'});
    await dialog.getByRole('button',{name:'Quitar copia local'}).tap();await waitCount(1);
    await dialog.waitFor({state:'hidden'});
    await importFiles([1]);await waitCount(2);
    await page.waitForFunction(()=>!document.querySelector('.library-sync-controls button'),null,{timeout:180000});
    const restored=await shelf(),copy=restored.find(b=>b.contentHash===first[0].contentHash);
    assert.equal(copy.entryId,first[0].entryId);assert.notEqual(copy.comicKey,first[0].comicKey);
    const index=restored.findIndex(b=>b.entryId===copy.entryId);
    if(!await page.getByRole('searchbox',{name:'Buscar un libro'}).isVisible())await search.tap();
    await page.getByRole('searchbox',{name:'Buscar un libro'}).fill('Same title');
    await find().nth(index).waitFor();
    await open(index);await page.getByText('Página 2 / 3',{exact:true}).waitFor();await close();
    console.log('same bytes reimported, identity and page restored');
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log(JSON.stringify({status:'PASS',mode:legacy?'reproduced legacy shared page':'independent current pages after reload',errors,external}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
