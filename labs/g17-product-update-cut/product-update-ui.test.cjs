const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const ORIGIN='https://appassets.androidplatform.net',nav='12345678-1234-abcd-1234-123456789abc';
const html='<button id="settings">Ajustes</button><div id="panel"></div><script type="module">import {initUpdates,mountUpdatePanel} from "./private-updates-ui.mjs";const open=()=>mountUpdatePanel(document.querySelector("#panel"));initUpdates(open);open();</script>';
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||path.join(__dirname,'chromium-158'),headless:true,args:['--no-sandbox','--disable-gpu']});
try{
 const page=await browser.newPage();
 const outside=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{let u=new URL(route.request().url());if(u.origin!==ORIGIN){outside.push(u.origin);return route.abort();}
  if(u.pathname==='/prototype/index.html')return route.fulfill({contentType:'text/html',body:html});
  const name=path.basename(u.pathname);if(!['private-updates-ui.mjs','update-port.mjs','radial-icons.mjs'].includes(name))return route.abort();
  return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(process.env.CANDIDATE_DIR||path.join(__dirname,'candidate'),'prototype',name))});
 });
 await page.addInitScript(({nav})=>{
  const requests=[];let seq=0;
  let state={state:'unlinked',message:'Vincula actualización sintética',installedVersion:'0.50.5',installedCode:5050,linked:false};
  const rel={versionCode:5060,versionName:'0.50.6',bytes:100,notes:['Cambios sintéticos'],minSdk:26};
  const channel={postMessage(raw){const r=JSON.parse(raw);requests.push(r);if(r.nav!==nav)return;
   const send=v=>channel.onmessage?.({data:JSON.stringify(v)});
   queueMicrotask(()=>{
     if(r.op==='status'){send({nav,id:r.id,ok:true,value:state});return;}
     send({nav,id:r.id,ok:true,value:null});
     if(r.op==='link')window.fixtureEmit('available');
     if(r.op==='download')window.fixtureEmit('downloading');
     if(r.op==='cancel')window.fixtureEmit('available');
     if(r.op==='install')window.fixtureEmit('current');
   });
  }};
  window.BookhavenSecureUpdate=channel;
  window.fixtureRequests=requests;
  window.fixtureEmit=(s,extras={})=>{
   state={state:s,message:'Estado '+s,installedVersion:'0.50.5',installedCode:5050,linked:s!=='unlinked'};
   if(['available','downloading','ready','installing'].includes(s))state.release=rel;
   if(s==='downloading')state.downloaded=25;
   channel.onmessage?.({data:JSON.stringify({nav,sequence:++seq,status:{...state,...extras}})});
  };
  window.fixtureBad=(overrides)=>channel.onmessage?.({data:JSON.stringify({nav,sequence:++seq,status:{...state,...overrides}})});
 },{nav});
 await page.goto(ORIGIN+'/prototype/index.html?updateNav='+nav);
 const button=name=>page.getByRole('button',{name,exact:true});
 await button('Vincular').waitFor({timeout:5000});await button('Vincular').click();
 await button('Descargar').waitFor({timeout:5000});await button('Buscar').click();
 await button('Descargar').click();
 await button('Cancelar').waitFor({timeout:5000});await button('Cancelar').click();
 await button('Descargar').waitFor({timeout:5000});await button('Descargar').click();
 await button('Cancelar').waitFor({timeout:5000});await page.evaluate(()=>fixtureEmit('ready'));
 await button('Instalar').waitFor({timeout:5000});
 // Unknown secret fields must not render; stale/wrong-state event is ignored.
 await page.evaluate(()=>fixtureBad({state:'unlinked',token:'DO_NOT_RENDER_SYNTHETIC'}));
 assert.equal(await button('Instalar').count(),1);assert.equal(await page.getByText('DO_NOT_RENDER_SYNTHETIC').count(),0);
 await button('Instalar').click();await page.getByText('Estado current').waitFor();
 const calls=await page.evaluate(()=>fixtureRequests.map(r=>[r.op,r.args]));
 assert.deepEqual(calls,[['status',[]],['check',[false]],['link',[]],['check',[true]],['download',[]],['cancel',[]],['download',[]],['install',[]]]);
 assert.equal(await page.evaluate(()=>typeof BookhavenUpdates),'undefined');
 assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
 console.log('PASS real Chromium candidate update UI: 8 authenticated mock wire calls, no fallback/secret/errors/external requests');
 await page.close();
 const absent=await browser.newPage();await absent.route('**/*',async route=>{
  const u=new URL(route.request().url());if(u.origin!==ORIGIN)return route.abort();
  if(u.pathname==='/prototype/index.html')return route.fulfill({contentType:'text/html',body:html});
  const n=path.basename(u.pathname);if(!['private-updates-ui.mjs','update-port.mjs','radial-icons.mjs'].includes(n))return route.abort();
  return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(__dirname,'candidate/prototype',n))});
 });
 await absent.addInitScript(()=>{window.oldCalls=0;window.BookhavenUpdates={status(){window.oldCalls++;return '{}'},check(){window.oldCalls++}}});
 await absent.goto(ORIGIN+'/prototype/index.html?updateNav='+nav);
 await absent.getByText('Disponible en la aplicación Android.').waitFor();
 assert.equal(await absent.evaluate(()=>oldCalls),0);
 console.log('PASS feature absent rejects legacy-global fallback');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
