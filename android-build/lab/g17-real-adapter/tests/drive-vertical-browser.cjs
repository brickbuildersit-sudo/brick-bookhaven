/* Actual game, use-case, import and CBZ reader. Browser wire mock; actual Java client separately tested. */
const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.GAME_STAGE;if(!root)throw Error('GAME_STAGE required');
const fixture=fs.readFileSync(path.join(root,'assets/fixtures/g12.cbz'));
const origin='https://appassets.androidplatform.net',nav='12345678-1234-4234-8234-123456789abc';
function svgAsset(url){
 const scenery=url.includes('backgrounds/')||url.includes('room-clean-candidate'),cabinet=url.includes('/cabinet/');
 const w=scenery?1448:cabinet?900:200,h=scenery?1086:cabinet?1300:240;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="#784a38"/><circle cx="'+w/2+'" cy="'+h/2+'" r="'+Math.min(w,h)/5+'" fill="#b88375"/></svg>';
}
function mockNative({nav,size}){
 if(window.top!==window)return;
 let sequence=0,last=0,gen=0,connected=false,token=null,wifi=false,delay=0;
 const calls=[],voice={name:'synthetic-es',voiceURI:'synthetic-es',lang:'es-CL',localService:true};
 const status={state:'unlinked',linked:false,installedVersion:'Synthetic',installedCode:1,message:'Offline synthetic'};
 const books=[['fixture-good-cbz','G12 Comic sintetico'],['fixture-bad-cbz','G12 Rango invalido'],['fixture-slow-cbz','G12 Cancelacion']].map(([id,title])=>({id,title,format:'cbz',modifiedTime:'fixture-v1',size,theme:'Sintetico',importable:true}));
 const channel={onmessage:null,postMessage(raw){
  const q=JSON.parse(raw);if(q.nav!==nav||q.id<=last)return;last=q.id;calls.push({op:q.op,args:q.args});
  let value=null,error=null;
  switch(q.op){
   case 'snapshot':value={readingPositions:'{}',voices:JSON.stringify([voice]),availableVoices:JSON.stringify([voice]),speechReady:true,roomMusicState:'{"native":true}',updateStatus:JSON.stringify(status),downloadNetworkState:'wifi',availableDownloadBytes:10000000};break;
   case 'downloadNetworkState':value='wifi';break;
   case 'availableDownloadBytes':value=10000000;break;
   case 'setRoomMusic':break;
   case 'updateCheck':setTimeout(()=>notify('bh-private-update',status),1);break;
   case 'cancel':case 'localStop':case 'endMedia':case 'updateCancel':break;
   case 'connectOriginalLibraryV2':{
    const g=++gen;setTimeout(()=>drive('connecting',{},g),1);setTimeout(()=>{if(g===gen){connected=true;drive('connected',{},g);}},30);break;}
   case 'refreshOriginalLibraryV2':{
    const [folder,cursor]=q.args,g=++gen;
    if(!connected){error='DENIED';break;}
    const body=folder==='fixture-folder'&&!cursor?{folders:[],books,nextCursor:null}:!folder&&cursor==='fixture-next'?{folders:[],books:[],nextCursor:null}:!folder&&!cursor?{folders:[{id:'fixture-folder',title:'G12 Coleccion sintetica'}],books:[],nextCursor:'fixture-next'}:null;
    setTimeout(()=>{if(g===gen){if(body)drive('catalogV2',{folder,...body},g);else drive('error',{},g);}},10);break;}
   case 'setOriginalWifiOnly':wifi=q.args[0]===true;break;
   case 'importOriginalBook':{
    const [id,format,version,expected]=q.args,g=++gen,b=books.find(x=>x.id===id);
    if(!connected||!wifi||!b||format!=='cbz'||version!=='fixture-v1'||expected!==size){error='DENIED';break;}
    setTimeout(()=>drive('importing',{},g),1);
    delay=setTimeout(()=>{if(g!==gen||!connected)return;if(id==='fixture-bad-cbz'){drive('error',{message:'Rango invalido sintetico'},g);return;}
      token={path:'/__native_drive/'+String(g).padStart(32,'0'),gen:g};
      drive('importReady',{id,title:b.title,format,size,url:token.path},g);
    },id==='fixture-slow-cbz'?3500:35);break;}
   case 'cancelOriginalLibraryV2':++gen;clearTimeout(delay);token=null;break;
   case 'disconnectOriginalLibrary':{
    const g=++gen;connected=false;token=null;clearTimeout(delay);setTimeout(()=>drive('disconnected',{},g),10);break;}
   default:error='DENIED';
  }
  setTimeout(()=>channel.onmessage?.({data:JSON.stringify({nav,id:q.id,ok:error===null,...(error?{error}:{value})})}),0);
 }};
 function notify(event,detail,tokenNav=nav){channel.onmessage?.({data:JSON.stringify({nav:tokenNav,event,sequence:++sequence,detail})});}
 function drive(state,fields={},generation=gen){notify('bh-original-library',{state,message:'Estado sintetico '+state,generation,...fields});}
 window.BookhavenSecureNative=channel;
 window.__g12Mock={calls,consume(path){if(!token||token.path!==path||token.gen!==gen||!connected)return false;token=null;return true;},stale(){drive('catalogV2',{folder:'fixture-folder',folders:[],books,nextCursor:null},Math.max(0,gen-1));},fakeWrongNav(){notify('bh-original-library',{state:'connected',message:'stale',generation:gen+99},'wrong-nav');}};
 if(!localStorage.getItem('test-seeded')){localStorage.setItem('test-seeded','1');localStorage.setItem('bookhaven-lab-state',JSON.stringify({books:[],motion:false,fire:false,window:true,chair:true,telescope:true,bookIndex:0,page:0}));}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await portable.executablePath(),args:portable.args});
 try{
  const external=[],errors=[],downloads=[];const context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
  await context.addInitScript(mockNative,{nav,size:fixture.length});
  await context.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin!==origin){if(!['blob:','data:'].includes(u.protocol))external.push(u.origin);return r.abort();}
   if(u.pathname.startsWith('/__native_drive/')){
    const ok=await r.request().frame().page().evaluate(path=>__g12Mock.consume(path),u.pathname);
    if(!ok)return r.fulfill({status:404});downloads.push(u.pathname);
    return r.fulfill({contentType:'application/vnd.comicbook+zip',headers:{'content-length':String(fixture.length),'cache-control':'no-store'},body:fixture});
   }
   if(u.pathname.startsWith('/fixtures/'))return r.fulfill({status:404});
   if(u.pathname.startsWith('/assets/')&&/\.(png|webp|svg)$/.test(u.pathname))return r.fulfill({contentType:'image/svg+xml',body:svgAsset(u.pathname)});
   const f=path.resolve(root,'assets','.'+u.pathname);
   if(!f.startsWith(path.resolve(root,'assets')+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});
   return r.fulfill({contentType:({'.mjs':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css'})[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
  });
  const page=await context.newPage();page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE',e.message);});page.setDefaultTimeout(15000);
  await page.goto(origin+'/prototype/index.html?nav='+nav);
  await page.waitForFunction(()=>document.documentElement.dataset.secureGame==='ready'&&bookhavenQA?.ready);
  await page.locator('#library').click();await page.getByRole('heading',{name:'Biblioteca',exact:true}).waitFor();
  await page.getByRole('button',{name:'Luna del librero',exact:true}).click();await page.getByRole('button',{name:'Importar desde Drive',exact:true}).click();
  await page.getByRole('dialog',{name:'Catálogo Drive',exact:true}).waitFor();
  await page.getByRole('dialog',{name:'Catálogo Drive',exact:true}).getByRole('button',{name:'Abrir colección G12 Coleccion sintetica',exact:true}).click();
  await page.getByRole('button',{name:'Seleccionar G12 Comic sintetico',exact:true}).click();
  await page.getByRole('button',{name:'Descargar seleccionados',exact:true}).click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books?.some(b=>b.title==='G12 Comic sintetico'&&(b.driveId==='fixture-good-cbz'||b.driveIds?.includes('fixture-good-cbz'))));
  const imported=await page.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books.find(b=>b.title==='G12 Comic sintetico'));
  assert(imported.comicKey);assert.equal(downloads.length,1);
  const ops=await page.evaluate(()=>__g12Mock.calls.map(x=>x.op));
  const at=ops.lastIndexOf('importOriginalBook');assert(at>0);for(const op of ['downloadNetworkState','availableDownloadBytes','setOriginalWifiOnly'])assert(ops.slice(0,at).lastIndexOf(op)>ops.lastIndexOf('connectOriginalLibraryV2'),'fresh preflight '+op);
  assert.equal(await page.evaluate(async url=>(await fetch(url)).status,downloads[0]),404,'one-use token replay rejected');
  // Actual imported book opens from the existing shelf/graphic-reader path.
  await page.getByRole('button',{name:'Buscar en la biblioteca',exact:true}).click();
  await page.getByRole('searchbox',{name:'Buscar un libro',exact:true}).fill('G12 Comic sintetico');
  const handles=page.getByRole('button',{name:'Abrir librero por los tiradores',exact:true});if(await handles.isVisible())await handles.click();
  await page.getByRole('button',{name:'Abrir ficha de G12 Comic sintetico',exact:true}).click();
  await page.getByRole('button',{name:'Leer',exact:true}).click();
  await page.locator('.cr2').waitFor();await page.waitForFunction(()=>{const s=document.querySelector('.cr2-status');return s&&/2/.test(s.textContent)&&document.querySelector('.cr2-body img');});
  await page.getByRole('button',{name:'Página siguiente',exact:true}).click();
  await page.waitForFunction(()=>/2\s*\/\s*2|Página 2/.test(document.querySelector('.cr2-status')?.textContent||''));
  async function openDrive(){
   if(await page.locator('.cr2').count())await page.getByRole('button',{name:'Cerrar cómic',exact:true}).click();
   await page.locator('#room').click();await page.locator('#library').click();
   await page.getByRole('button',{name:'Luna del librero',exact:true}).click();
   await page.getByRole('button',{name:'Importar desde Drive',exact:true}).click();
   await page.getByRole('dialog',{name:'Catálogo Drive',exact:true}).waitFor();
  }
  await openDrive();await page.getByRole('dialog',{name:'Catálogo Drive',exact:true}).getByRole('button',{name:'Abrir colección G12 Coleccion sintetica',exact:true}).click();
  await page.getByRole('button',{name:'Seleccionar G12 Cancelacion',exact:true}).click();await page.getByRole('button',{name:'Descargar seleccionados',exact:true}).click();
  await page.waitForFunction(()=>__g12Mock.calls.some(x=>x.op==='importOriginalBook'&&x.args[0]==='fixture-slow-cbz'));
  await page.getByRole('button',{name:'Cancelar importación',exact:true}).click();
  await page.waitForFunction(()=>__g12Mock.calls.some(x=>x.op==='cancelOriginalLibraryV2'));
  await page.waitForTimeout(3700);assert.equal(downloads.length,1);
  assert(!await page.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books?.some(b=>b.title==='G12 Cancelacion')));
  await openDrive();
  const before=await page.evaluate(()=>localStorage.getItem('bookhaven-lab-state'));
  await page.getByRole('button',{name:'Desconectar Drive sintetica',exact:true}).click();
  await page.waitForFunction(()=>localStorage.getItem('bookhaven-library-catalog-r49')===null&&localStorage.getItem('bookhaven-library-download-pending-r49')===null);
  await page.evaluate(()=>{__g12Mock.stale();__g12Mock.fakeWrongNav();});
  assert.equal(await page.evaluate(()=>localStorage.getItem('bookhaven-lab-state')),before);
  assert.equal(await page.evaluate(()=>localStorage.getItem('bookhaven-library-catalog-r49')),null);
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  console.log('PASS actual game async catalog/folder/selected download, real CBZ import and graphic reader two pages, selected cancel and disconnect discard remote cache/keep shelf; stale generation and mock one-use replay denied. Exact native Java fixture tested separately.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
