// Exercises the actual catalog dialog and command with synthetic Drive metadata.
const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const {readFileSync}=require('node:fs'),{resolve}=require('node:path'),assert=require('node:assert/strict');
const origin='https://library-download-lab.invalid';
(async()=>{
 const browser=await chromium.launch({executablePath:await portable.executablePath(),args:portable.args});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<main id="sheet"></main>'});
   if(!/^\/prototype\/[a-z0-9-]+\.mjs$/.test(u.pathname))return r.abort();
   return r.fulfill({contentType:'text/javascript',body:readFileSync(resolve('.'+u.pathname))});
  });
  await page.goto(origin);
  await page.evaluate(async()=>{
   const {mountDriveSelection}=await import('/prototype/library-drive-dialog-r49.mjs');
   const {createDownloadSelection}=await import('/prototype/library-download-use-case.mjs');
   const path=[{id:'qa',title:'QA collection'}];
   const books=[{id:'new',title:'New book',size:500,format:'pdf',path},{id:'old',title:'Old book',size:1000,format:'pdf',path}];
   window.events=[];let accept=false;
   const isLocal=b=>b.id==='old',canDownload=()=>true;
   const command=createDownloadSelection({canDownload,isLocal,typeOf:()=> 'Libros',
    mergeSelection:list=>events.push(['merge',list.map(x=>x.id)]),navigate:d=>events.push(['navigate',d]),
    startDownload:(list,o)=>{events.push(['download',list.map(x=>x.id),o]);return accept;},
    errorMessage:()=> 'Synthetic rejected download',recordPending:ids=>events.push(['pending',ids])});
   window.enableDownload=()=>{accept=true;};
   mountDriveSelection(document.getElementById('sheet'),{getCatalog:()=>books,getFolders:()=>[],getState:()=>({connected:true,busy:false,catalogStatus:'complete'}),alreadyLocal:id=>id==='old',canDownload,getConstraints:()=>({network:'wifi',bytes:10000}),onConfirm:command.confirm,onClose:()=>events.push(['close'])});
  });
  await page.getByRole('button',{name:'Abrir colección QA collection'}).click();
  assert.equal(await page.getByRole('button',{name:'Ya descargado Old book'}).isEnabled(),false);
  await page.getByRole('button',{name:'Seleccionar New book'}).click();
  await page.getByRole('button',{name:'Descargar seleccionados'}).click();
  await page.getByText('Synthetic rejected download').waitFor();
  assert.equal(await page.getByRole('dialog').count(),1);
  assert.equal(await page.evaluate(()=>events.some(e=>e[0]==='pending')),false);
  await page.evaluate(()=>enableDownload());
  await page.getByRole('button',{name:'Descargar seleccionados'}).click();
  await page.getByRole('dialog').waitFor({state:'detached'});
  const actual=await page.evaluate(()=>events);
  assert.deepEqual(actual.filter(e=>e[0]==='pending'),[['pending',['new']]]);
  assert.deepEqual(actual.filter(e=>e[0]==='download').at(-1),['download',['new'],{wifiOnly:false,allowMobile:false}]);
  assert.deepEqual(actual.at(-1),['close']);
  assert.deepEqual(errors,[]);
  console.log('PASS actual catalog dialog → select only new → failure stays open → retry → pending only on successful start → close');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
