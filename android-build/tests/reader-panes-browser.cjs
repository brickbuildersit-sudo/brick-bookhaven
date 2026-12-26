// Real reader component, synthetic document/voice/IO, no private APK required.
const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const {readFileSync}=require('node:fs'),{resolve}=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process'),origin='https://reader-panes-lab.invalid';
const baseline=process.env.BOOKHAVEN_READER_BASELINE;
const storedSource=baseline?execFileSync('git',['show',baseline+':prototype/reader-v2.mjs']):null;
(async()=>{
 const browser=await chromium.launch({executablePath:await portable.executablePath(),args:portable.args});
 try{
  const page=await browser.newPage({viewport:{width:393,height:852},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/prototype/reader-v2.css"><main id="root" style="position:fixed;inset:0"></main>'});
   if(!/^\/prototype\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:css|mjs)$/.test(u.pathname))return r.abort();
   try{return r.fulfill({contentType:u.pathname.endsWith('.css')?'text/css':'text/javascript',body:u.pathname==='/prototype/reader-v2.mjs'&&storedSource?storedSource:readFileSync(resolve('.'+u.pathname))});}
   catch{return r.abort();}
  });
  await page.goto(origin);
  await page.evaluate(async()=>{
   const {mountReaderV2}=await import('/prototype/reader-v2.mjs'),{documentFromBlocks}=await import('/prototype/reader-document.mjs');
   const doc=documentFromBlocks([{kind:'heading',text:'Capítulo de prueba'},{kind:'paragraph',text:'El bosque guarda silencio. Una luz ilumina el camino.'},{kind:'paragraph',text:'La segunda historia empieza aquí.'}]);
   window.results=[];window.pending={};
   window.reader=mountReaderV2(document.getElementById('root'),{title:'QA panes',id:'qa-panes'},doc,{audio:true,onSearch:(query,{signal})=>new Promise(resolve=>{pending[query]=()=>resolve([{block:'b1',start:0,snippet:query}]);signal.addEventListener('abort',()=>results.push(['aborted',query]));})});
  });
  const reader=page.locator('.rv2');
  await reader.getByRole('button',{name:'Buscar texto'}).click();
  const query=reader.getByRole('searchbox',{name:'Buscar en el libro'});
  await query.fill('old');await query.fill('new');
  await page.evaluate(()=>{pending.old();pending.new();});
  await reader.getByRole('button',{name:'new'}).waitFor();
  assert.equal(await reader.getByRole('button',{name:'old'}).count(),0);
  assert.deepEqual(await page.evaluate(()=>results),[['aborted','old']]);
  await reader.getByRole('button',{name:'new'}).click();
  await reader.getByRole('button',{name:'Mis marcadores'}).click();
  await reader.getByRole('button',{name:'Guardar marcador aquí'}).click();
  assert.equal(await reader.locator('.rv2-overlay .rv2-row').count(),1);
  await reader.getByRole('button',{name:'Guardar marcador aquí'}).click();
  assert.equal(await reader.locator('.rv2-overlay .rv2-row').count(),1);
  await reader.getByRole('button',{name:'Ocultar panel'}).click();
  await reader.getByRole('button',{name:'Índice'}).click();
  await reader.getByRole('button',{name:'Capítulo de prueba'}).click();
  await reader.getByRole('button',{name:'Ajustes de lectura'}).click();
  await reader.getByRole('button',{name:'Oscuro',exact:true}).click();
  assert.equal(await reader.getAttribute('data-theme'),'dark');
  await reader.getByRole('button',{name:'Ocultar panel'}).click();
  await reader.getByRole('button',{name:'Buscar texto'}).click();
  await query.fill('closing');await reader.getByRole('button',{name:'Ocultar panel'}).click();
  await page.evaluate(()=>pending.closing());
  assert.ok((await page.evaluate(()=>results)).some(e=>e[1]==='closing'));
  await page.evaluate(()=>reader?.destroy?.()); // DOM teardown is observed below.
  assert.equal(await page.locator('.rv2').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS actual reader: search cancellation, stale result suppressed, single marker, chapter jump, theme, closing abort, teardown.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
