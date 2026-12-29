import {initUpdates,mountUpdatePanel} from './private-updates-ui.mjs';
const screen=document.querySelector('#report'),open=()=>mountUpdatePanel(document.querySelector('#panel'));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const button=name=>document.querySelector('button[aria-label="'+name+'"]:not([disabled])');
async function activate(name){
 for(let i=0;i<100;i++){let b=button(name);if(b){b.click();await delay(120);return;}await delay(100);}
 throw Error('button');
}
function result(ok,tag){screen.textContent=tag;console.log(tag);}
initUpdates(open);open();
async function run(){
 const nav=new URL(location.href).searchParams.get('updateNav');
 if(typeof window.BookhavenUpdates!=='undefined')throw Error('legacy exposed');
 if(typeof window.BookhavenSecureUpdate?.postMessage!=='function'){
   if(document.querySelector('#panel').textContent.includes('Disponible en la aplicación Android.')){result(true,'G17_UPDATE_UNSUPPORTED_PASS');return;}
   throw Error('unsupported fallback');
 }
 // Wait for real initial status before exercising frame/other malformed messages.
 for(let i=0;i<100&&!button('Vincular');i++)await delay(100);
 if(!button('Vincular'))throw Error('bootstrap');
 const attempt=new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('frame timeout')),5000);
  addEventListener('message',e=>{if(e.origin===location.origin&&e.data?.kind==='frame-attempt'){clearTimeout(timeout);resolve(e.data);}}, {once:true});});
 const frame=document.createElement('iframe');frame.src='./frame.html';document.body.append(frame);
 const report=await attempt;if(!report.channel||!report.legacy)throw Error('frame missing or legacy exposed');console.log('G17_UPDATE_FRAME_ATTEMPTED');
 const ch=window.BookhavenSecureUpdate;
 // Canonical parser must deny stale generation, duplicate ID field and replay.
 ch.postMessage(JSON.stringify({nav:'00000000-0000-0000-0000-000000000000',id:1000,op:'link',args:[]}));
 ch.postMessage('{"nav":"'+nav+'","id":1000,"id":1001,"op":"link","args":[]}');
 ch.postMessage(JSON.stringify({nav,id:1,op:'link',args:[]}));
 await delay(200);
 await activate('Vincular');await activate('Buscar');await activate('Descargar');await activate('Cancelar');await activate('Descargar');await activate('Instalar');
 for(let i=0;i<100&&!document.querySelector('#panel').textContent.includes('Estado sintético current');i++)await delay(100);
 if(!document.querySelector('#panel').textContent.includes('Estado sintético current'))throw Error('state');
 result(true,'G17_UPDATE_UI_PASS');
}
run().catch(()=>result(false,'G17_UPDATE_UI_FAIL'));
