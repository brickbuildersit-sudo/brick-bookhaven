/** Differential catalog policy UI. Native/network transport is synthetic; no real Drive. */
const {chromium}=require('playwright');
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const [baseline,candidate]=process.argv.slice(2).map(x=>path.resolve(x));
const origin='https://bookhaven-catalog-policy.invalid';
async function run(browser,root){
 const ctx=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'}),page=await ctx.newPage(),errors=[],external=[];
 try{
  page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==origin){external.push(u.origin);return route.abort();}
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/prototype/style.css"><link rel="stylesheet" href="/prototype/library-screen.css"><div class="app"><section id="sheet" class="sheet" data-panel="library"><div class="sheethead">Biblioteca</div></section></div>'});
   if(!/^\/prototype\/[a-zA-Z0-9_-]+\.(mjs|css)$/.test(u.pathname))return route.fulfill({status:404});
   return route.fulfill({contentType:u.pathname.endsWith('.css')?'text/css':'text/javascript',body:await fs.readFile(path.join(root,u.pathname.slice(1)))});
  });
  await page.goto(origin);
  await page.evaluate(async()=>{
   const {mountDriveSelection}=await import('/prototype/library-drive-dialog-r49.mjs');
   const folders=[{id:'qa',title:'QA'},{id:'sub',title:'Series'}],books=[
    {id:'new',title:'Nuevo',size:1024,format:'txt',path:folders},
    {id:'old',title:'Local',size:512,format:'txt',path:folders},
    {id:'bad',title:'Incompatible',size:128,format:'unknown',path:folders}
   ];
   let dialog;window.calls=[];window.gate={network:'mobile',bytes:4096};window.state={catalogStatus:'complete',busy:false};
   window.openDialog=()=>{dialog=mountDriveSelection(document.querySelector('#sheet'),{getCatalog:()=>books,getFolders:()=>[],getState:()=>state,alreadyLocal:id=>id==='old',canDownload:b=>b.format==='txt',getConstraints:()=>gate,onConfirm:(list,options)=>{calls.push(['download',list.map(b=>b.id),options]);return true;},onClose:()=>calls.push(['close']),onRetry:()=>calls.push(['retry']),onCancel:()=>calls.push(['cancel'])});};
   window.setGate=(network,bytes)=>{window.gate={network,bytes};dialog.render();};
   window.setState=s=>{window.state=s;dialog.render();};window.openDialog();
  });
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const descend=async()=>{await click('Abrir colección QA');await click('Abrir colección Series');};
  const download=page.getByRole('button',{name:'Descargar seleccionados',exact:true});
  const wifi=page.getByRole('switch',{name:'Solo Wi-Fi',exact:true});
  const modal=page.getByRole('dialog',{name:'Usar datos móviles',exact:true});
  const calls=()=>page.evaluate(()=>window.calls);
  const setGate=(network,bytes=4096)=>page.evaluate(({network,bytes})=>setGate(network,bytes),{network,bytes});
  await descend();
  assert.equal(await page.getByRole('button',{name:'Ya descargado Local',exact:true}).isDisabled(),true);
  assert.equal(await page.getByRole('button',{name:'Seleccionar Incompatible',exact:true}).isDisabled(),true);
  await click('Seleccionar todos en esta colección');await download.click();await modal.waitFor();
  assert.deepEqual(await calls(),[]);await modal.getByRole('button',{name:'Cancelar',exact:true}).click();await modal.waitFor({state:'detached'});assert.deepEqual(await calls(),[]);
  // The explicit selection remains available when consent is declined.
  assert.equal(await download.isEnabled(),true);await wifi.click();assert.equal(await wifi.getAttribute('aria-checked'),'true');assert.equal(await download.isDisabled(),true);
  await click('Cerrar catálogo Drive');assert.deepEqual(await calls(),[['close']]);await page.evaluate(()=>window.openDialog());await descend();
  assert.equal(await wifi.getAttribute('aria-checked'),'true');await click('Seleccionar Nuevo');assert.equal(await download.isDisabled(),true);
  await wifi.click();await setGate('offline');assert.equal(await download.isDisabled(),true);assert.match(await page.locator('.r49-drive-note').textContent(),/Sin conexi/);
  await setGate('wifi',10);assert.equal(await download.isDisabled(),true);assert.match(await page.locator('.r49-drive-note').textContent(),/Espacio local insuficiente/);
  await setGate('mobile');await download.click();await modal.waitFor();await modal.getByRole('button',{name:'Descargar con datos móviles',exact:true}).click();await modal.waitFor({state:'detached'});
  assert.deepEqual(await calls(),[['close'],['download',['new'],{wifiOnly:false,allowMobile:true}],['close']]);
  await page.evaluate(()=>window.openDialog());await descend();await click('Seleccionar Nuevo');await setGate('wifi');await download.click();assert.equal(await modal.count(),0);
  assert.deepEqual(await calls(),[['close'],['download',['new'],{wifiOnly:false,allowMobile:true}],['close'],['download',['new'],{wifiOnly:false,allowMobile:false}],['close']]);
  await page.evaluate(()=>window.openDialog());await page.evaluate(()=>setState({busy:true,phase:'refreshing',catalogCount:2}));
  assert.equal(await page.getByRole('progressbar').isVisible(),true);assert.equal(await download.isDisabled(),true);await click('Detener consulta');
  await page.evaluate(()=>setState({busy:false,catalogStatus:'error',message:'Synthetic query error'}));await click('Actualizar catálogo Drive');
  assert.deepEqual((await calls()).slice(-2),[['cancel'],['retry']]);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  return {calls:await calls(),errors,external,policy:'PASS'};
 }finally{await ctx.close();}
}
(async()=>{
 const chrome=process.env.BOOKHAVEN_LAB_CHROME,portable=chrome?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({headless:true,executablePath:chrome||await portable.executablePath(),args:chrome?[]:portable.args});
 try{
  const candidateOnly=process.argv.includes('--candidate-only'); const result=candidateOnly?{candidate:await run(browser,candidate)}:{baseline:await run(browser,baseline),candidate:await run(browser,candidate)};if(!candidateOnly)assert.deepEqual(result.baseline,result.candidate);console.log(JSON.stringify(result));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
