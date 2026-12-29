/** Exact user-facing updater state/action matrix, synthetic native transport. */
const {chromium}=require('playwright'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const [baseline,candidate]=process.argv.slice(2).map(x=>path.resolve(x)),nav='12345678-1234-4567-8123-123456789abc';
async function run(browser,root,typed){
 const origin=typed?'https://appassets.androidplatform.net':'https://bookhaven-update-ui.invalid';
 const ctx=await browser.newContext({viewport:{width:393,height:852}}),page=await ctx.newPage(),errors=[],external=[];
 try{
  page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==origin){external.push(u.origin);return route.abort();}
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/prototype/style.css"><div class="app"><button id="settings">Settings</button><div id="options"></div><div id="panel"></div></div><script type="module">import{initUpdates,addUpdateSettings,mountUpdatePanel}from "/prototype/private-updates-ui.mjs";const open=()=>mountUpdatePanel(document.querySelector("#panel"));initUpdates(open);addUpdateSettings(document.querySelector("#options"),open)</script>'});
   if(!/^\/prototype\/[a-zA-Z0-9_-]+\.(mjs|css)$/.test(u.pathname))return route.fulfill({status:404});
   return route.fulfill({contentType:u.pathname.endsWith('.css')?'text/css':'text/javascript',body:await fs.readFile(path.join(root,u.pathname.slice(1)))});
  });
  await ctx.addInitScript(({typed,nav})=>{
   window.calls=[];window.statusCalls=0;const release={versionName:'0.50.6',versionCode:5060,bytes:100,notes:['Synthetic change'],minSdk:26};
   let s={state:'unlinked',installedVersion:'0.50.5',installedCode:5050,...(typed?{message:'',linked:false}:{})},sequence=0,lastId=0;
   const channel={onmessage:null,postMessage(raw){
    const q=JSON.parse(raw);
    if(q.nav!==nav||q.id!==lastId+1||!Number.isSafeInteger(q.id)||!Array.isArray(q.args)||Object.keys(q).sort().join(',')!=='args,id,nav,op')throw Error('Invalid typed update request');
    lastId=q.id;if(q.op==='check'?(q.args.length!==1||typeof q.args[0]!=='boolean'):q.args.length!==0)throw Error('Invalid typed update args');
    let value=null;if(q.op==='status'){window.statusCalls++;value=s;}else{
     calls.push([q.op,...q.args]);
     switch(q.op){
      case 'check':break;case 'link':push('checking');break;case 'download':push('downloading',release,25);break;case 'cancel':push('available');break;case 'install':push('installing');break;
      default:throw Error('Unexpected update request');
     }
    }
    emit({nav,id:q.id,ok:true,value});
   }};
   const emit=value=>queueMicrotask(()=>channel.onmessage?.({data:JSON.stringify(value)}));
   window.push=(state,rel=release,downloaded=0,message=state)=>{
    if(typed){s={state,installedVersion:'0.50.5',installedCode:5050,linked:state!=='unlinked',message,...(rel?{release:rel,downloaded}:{})};emit({nav,sequence:++sequence,status:s});}
    else{s={...s,state,release:rel,downloaded,message};window.dispatchEvent(new CustomEvent('bh-private-update',{detail:s}));}
   };
   if(typed){
    window.BookhavenSecureUpdate=channel;
    Object.defineProperty(window,'BookhavenUpdates',{get(){throw Error('Legacy updater must not be read');}});
   }else window.BookhavenUpdates={status:()=>JSON.stringify(s),check:manual=>calls.push(['check',manual]),link:()=>{calls.push(['link']);push('checking');},download:()=>{calls.push(['download']);push('downloading',release,25);},cancel:()=>{calls.push(['cancel']);push('available');},install:()=>{calls.push(['install']);push('installing');}};
   window.release=release;
  },{typed,nav});
  const panel=page.locator('#panel'),badge=page.getByRole('button',{name:'Actualización disponible',exact:true}),rows={};
  const action=name=>panel.getByRole('button',{name,exact:true});
  const state=async(name,actions,visible,busy=false)=>{
   const current=await panel.locator('button').evaluateAll(a=>a.map(n=>n.getAttribute('aria-label')));
   assert.deepEqual(current,actions,name);assert.equal(await badge.isVisible(),visible,name+' badge');assert.equal(await panel.locator('.bh-update-card').getAttribute('aria-busy')==='true',busy,name+' busy');
   rows[name]={actions:current,badge:visible,busy,body:await panel.innerText()};
  };
  const push=(status,version='new',message=status)=>page.evaluate(({status,version,message})=>push(status,version==='none'?null:version==='same'?{...release,versionCode:5050}:release,0,message),{status,version,message});
  await page.goto(origin+(typed?'/?updateNav='+nav:''));await page.getByRole('button',{name:'Actualizaciones',exact:true}).click();
  await action('Vincular').waitFor();
  await state('unlinked',['Vincular'],false);await action('Vincular').click();await state('checking',[],true,true);
  await push('incompatible','new','Synthetic incompatible');await state('incompatible',['Buscar'],false);
  await action('Buscar').click();await push('current','same');await state('current',['Buscar'],false);
  await push('available');await state('available',['Descargar','Buscar'],true);assert.match(await panel.innerText(),/Synthetic change/);
  await badge.click();await action('Descargar').click();await state('downloading',['Cancelar'],true);assert.equal(await page.getByRole('progressbar').getAttribute('value'),'25');
  await action('Cancelar').click();await state('cancelled',['Descargar','Buscar'],true);
  await action('Descargar').click();await push('error','new','Synthetic download rejected');await state('download-error',['Buscar'],true);assert.match(await panel.innerText(),/Synthetic download rejected/);
  await action('Buscar').click();await push('available');await action('Descargar').click();await push('ready');await state('ready',['Instalar'],true);
  await action('Instalar').click();await state('installing',[],true,true);await push('error','new','Synthetic install rejected');await state('install-error',['Buscar'],true);
  await action('Buscar').click();await push('ready');await action('Instalar').click();await push('current','none');await state('installed',['Buscar'],false);
  await page.evaluate(()=>window.dispatchEvent(new Event('bh-native-resume')));
  if(typed)await page.waitForFunction(()=>window.calls.length===12&&window.statusCalls===1);
  const calls=await page.evaluate(()=>window.calls);assert.deepEqual(calls,[['check',false],['link'],['check',true],['download'],['cancel'],['download'],['check',true],['download'],['install'],['check',true],['install'],['check',false]]);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);return {rows,calls};
 }finally{await ctx.close();}
}
(async()=>{
 const chrome=process.env.BOOKHAVEN_LAB_CHROME,portable=chrome?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({headless:true,executablePath:chrome||await portable.executablePath(),args:chrome?[]:portable.args});
 try{const candidateOnly=process.argv.includes('--candidate-only'),result=candidateOnly?{candidate:await run(browser,candidate,true)}:{baseline:await run(browser,baseline,false),candidate:await run(browser,candidate,true)};if(!candidateOnly)assert.deepEqual(result.baseline,result.candidate);console.log('PASS updater UI states '+Object.keys(result.candidate.rows).join(', '));}
 finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
