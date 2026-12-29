// Private diagnostic PDF smoke only. Fixed controls, real trusted touch, read-only receipt.
import {execFileSync} from'node:child_process';import{readFileSync}from'node:fs';
import {finiteFailure,classifyTargets,wsShape,roomProbe} from './bootstrap-diagnostics.mjs';
import {navigationProbe,routeDecision,importSettledProbe,importSettled} from './route-state.mjs';
import {exactAvdConsole} from './avd-console.mjs';
const arg=JSON.parse(process.argv[2]||'null'),pkgs=['org.brick.bookhaven.g14perfbase','org.brick.bookhaven.g14perfcandidate'];
const allowed=['Biblioteca','Sala','Luna del librero','Importar desde dispositivo','Abrir ficha de new PDF fixture','Leer','Cerrar PDF','Cerrar','Buscar en la biblioteca'];
let port,ws,pid,seq=0,phase='SCOPE';const pending=new Map(),diagnostic={};
function require(x,m){if(!x)throw Error(m)}
function adb(...args){return execFileSync(arg.adb,['-s',arg.serial,...args],{encoding:'utf8',timeout:15000,stdio:['ignore','pipe','pipe']}).trim()}
function req(method,params={}){return new Promise((ok,fail)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);fail(Error('CDP_TIMEOUT'))},10000);pending.set(id,{ok,fail,timer});ws.send(JSON.stringify({id,method,params}))})}
async function ev(expression,awaitPromise=false){const x=await req('Runtime.evaluate',{expression,returnByValue:true,awaitPromise,userGesture:false});require(!x.exceptionDetails,'EVAL_FAILED');return x.result?.value}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
try{
 require(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY==='brickbuildersit-sudo/brick-bookhaven'&&process.env.GITHUB_REF==='refs/heads/refactor/r50.5-engineering','EXACT_CI_SCOPE');
 require(arg&&Object.keys(arg).sort().join(',')==='action,adb,package,serial'&&pkgs.includes(arg.package)&&arg.serial==='emulator-5554'&&(allowed.includes(arg.action)||['receipt','ready','page1','page2','navigation','search-fixture','import-settled'].includes(arg.action)),'EXACT_ACTION');
 phase='ADB_DEVICES';
 require(execFileSync(arg.adb,['devices'],{encoding:'utf8',timeout:10000}).trim().split('\n').slice(1).filter(x=>x.trim()).join('')===arg.serial+'\tdevice','ONE_AVD');
 phase='AVD_IDENTITY';
 require(exactAvdConsole(execFileSync(arg.adb,['-s',arg.serial,'emu','avd','name'],{encoding:'utf8',timeout:15000,stdio:['ignore','pipe','pipe']}),'BookHavenG14PDFCI'),'AVD_SCOPE');
 phase='DEVICE_IDENTITY';
 require(['ro.kernel.qemu','ro.build.type','ro.debuggable','ro.build.version.sdk','sys.boot_completed'].map(k=>adb('shell','getprop',k)).join('|')==='1|user|0|35|1','DEVICE_SCOPE');
 phase='RADIO';
 require(['airplane_mode_on','wifi_on','mobile_data'].map(k=>adb('shell','settings','get','global',k)).join('|')==='1|0|0','RADIO_SCOPE');
 phase='FOREGROUND';
 require(adb('shell','dumpsys','window').split('\n').filter(l=>l.includes('mCurrentFocus=')).some(l=>l.includes(arg.package+'/')),'FOREGROUND');
 phase='PID';
 pid=adb('shell','pidof',arg.package);require(/^\d+$/.test(pid),'PID_SCOPE');
 phase='FORWARD';
 port=adb('forward','tcp:0','localabstract:webview_devtools_remote_'+pid);require(/^\d+$/.test(port),'FORWARD_FAILED');
 phase='HTTP';
 const r=await fetch('http://127.0.0.1:'+port+'/json/list',{redirect:'error',signal:AbortSignal.timeout(5000)});diagnostic.httpStatus=Number.isInteger(r.status)&&r.status>=100&&r.status<=599?r.status:null;require(r.ok,'CDP_UNAVAILABLE');
 phase='TARGETS';const rawTargets=await r.json();diagnostic.targets=classifyTargets(rawTargets);const targets=rawTargets.filter(t=>t.type==='page');require(targets.length===1&&targets[0].url==='https://appassets.androidplatform.net/prototype/index.html','EXACT_PAGE');
 phase='WEBSOCKET_IDENTITY';
 const url=new URL(targets[0].webSocketDebuggerUrl);diagnostic.webSocket=wsShape(url,port);require(url.protocol==='ws:'&&['localhost','127.0.0.1'].includes(url.hostname)&&url.port===port&&url.pathname.startsWith('/devtools/page/')&&!url.username&&!url.password,'EXACT_WS');
 phase='WEBSOCKET_CONNECT';
 ws=new WebSocket(url.href);await new Promise((ok,fail)=>{const timer=setTimeout(()=>fail(Error('WS_TIMEOUT')),5000);ws.addEventListener('open',()=>{clearTimeout(timer);ok()},{once:true});ws.addEventListener('error',()=>{clearTimeout(timer);fail(Error('WS_FAILED'))},{once:true})});
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data.toString()),q=pending.get(m.id);if(!q)return;pending.delete(m.id);clearTimeout(q.timer);m.error?q.fail(Error('CDP_PROTOCOL')):q.ok(m.result)});
 if(arg.action==='receipt'){
  phase='RECEIPT';const code=readFileSync(new URL('./storage-receipt.mjs',import.meta.url),'utf8').replace(/^export /gm,'');
  const proof=await ev('(async()=>{'+code+'\nreturn receipt("pdf")})()',true);require(proof?.status==='PASS','STORED_RECEIPT');console.log(JSON.stringify(proof));
 }else if(arg.action==='ready'){
  phase='ROOM_EVAL';const room=await ev('('+roomProbe.toString()+')()');diagnostic.room=room;require(room?.legacyReady===true,'ROOM_UNREADY');console.log(JSON.stringify({status:'PASS',action:'ready',diagnostic}))
 }else if(arg.action==='import-settled'){
  phase='IMPORT_SETTLED';let witness=null,last=null,stable=0;const end=Date.now()+20000;
  while(Date.now()<end){witness=await ev('('+importSettledProbe.toString()+')()');const sig=JSON.stringify(witness);stable=importSettled(witness)?(sig===last?stable+1:1):0;last=sig;diagnostic.importSettled=witness;if(stable>=2){console.log(JSON.stringify({status:'PASS',action:'import-settled',witness}));break;}await delay(250)}
  require(stable>=2,'IMPORT_NOT_SETTLED');
 }else if(arg.action==='navigation'){
  phase='NAVIGATION';let witness=null,last=null,stable=0;const end=Date.now()+20000;
  while(Date.now()<end){witness=await ev('('+navigationProbe.toString()+')()');const decision=routeDecision(witness),sig=JSON.stringify(witness);stable=sig===last?stable+1:1;last=sig;if(stable>=2&&!decision.startsWith('WAIT_')){console.log(JSON.stringify({status:'PASS',action:'navigation',witness,decision}));break;}await delay(250)}
  require(stable>=2&&!routeDecision(witness).startsWith('WAIT_'),'NAVIGATION_NOT_SETTLED');
 }else if(arg.action==='search-fixture'){
  phase='NAVIGATION';const w=await ev('('+navigationProbe.toString()+')()');require(routeDecision(w)==='TYPE_SEARCH','NAVIGATION_GUARD');
  const target=await ev(`(()=>{const n=document.querySelector('#sheet input[type="search"][aria-label="Buscar un libro"]');if(!n||n.value!=='')return null;const r=n.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return n.contains(document.elementFromPoint(x,y))?{x,y}:null})()`);
  require(target&&adb('shell','dumpsys','window').split('\n').some(l=>l.includes('mCurrentFocus=')&&l.includes(arg.package+'/')),'NAVIGATION_GUARD');
  await req('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:target.x,y:target.y,id:1}]});await req('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  require(await ev(`document.activeElement===document.querySelector('#sheet input[type="search"][aria-label="Buscar un libro"]')&&document.activeElement.value===''`),'NAVIGATION_GUARD');
  await req('Input.insertText',{text:'new PDF fixture'});
  require(await ev(`document.querySelector('#sheet input[type="search"][aria-label="Buscar un libro"]')?.value==='new PDF fixture'`),'NAVIGATION_GUARD');
  // Equivalent to Firebase verified user search: hide only physically shown IME.
  if(adb('shell','dumpsys','input_method').split('\n').filter(l=>/^\s*mInputShown=true\s*$/.test(l)).length===1){
   require(adb('shell','dumpsys','window').split('\n').some(l=>l.includes('mCurrentFocus=')&&l.includes(arg.package+'/')),'FOREGROUND_CHANGED');
   adb('shell','input','keyevent','BACK');
  }
  console.log(JSON.stringify({status:'PASS',action:'search-fixture'}));
 }else if(arg.action==='page1'||arg.action==='page2'){
  phase='PAGE_EVAL';const n=Number(arg.action.at(-1));
  require(await ev(`(()=>{const r=document.querySelector('section.cr2'),c=r?.querySelector('.cr2-page[data-index="${n-1}"] canvas');if(!r||r.dataset.rendering!=='false'||r.dataset.turning==='true'||r.querySelector('.cr2-status')?.textContent.trim()!=='Página ${n} / 2'||!c||c.getAttribute('aria-label')!=='Página ${n}'||!c.width||!c.height)return false;const g=c.getBoundingClientRect();return g.width>0&&g.height>0&&g.bottom>0&&g.top<innerHeight})()`),'PAGE_NOT_RENDERED');
  console.log(JSON.stringify({status:'PASS',action:arg.action,actualDOM:true}))
 }else{
  phase='GEOMETRY';const label=JSON.stringify(arg.action),expr=`(()=>{const L=${label};const hits=[...document.querySelectorAll('button,[role="button"]')].filter(n=>!n.disabled&&n.getAttribute('aria-disabled')!=='true'&&(n.getAttribute('aria-label')===L||((L==='Biblioteca'||L==='Sala')&&n.innerText?.trim()===L))).filter(n=>{const r=n.getBoundingClientRect(),s=getComputedStyle(n),x=r.x+r.width/2,y=r.y+r.height/2;return r.width>10&&r.height>10&&x>0&&y>0&&x<innerWidth&&y<innerHeight&&s.visibility==='visible'&&s.display!=='none'&&Number(s.opacity)>0&&n.contains(document.elementFromPoint(x,y))});if(hits.length!==1)return {count:hits.length};const r=hits[0].getBoundingClientRect();return {count:1,x:r.x+r.width/2,y:r.y+r.height/2}})()`;
  let target=null;const until=Date.now()+20000;while(Date.now()<until){target=await ev(expr);if(target?.count===1)break;if(target?.count>1)throw Error('AMBIGUOUS_CONTROL');await delay(250)}
  require(target?.count===1,'VISIBLE_CONTROL_ABSENT');
  const guard={'Biblioteca':'OPEN_LIBRARY','Luna del librero':'OPEN_MOON','Abrir ficha de new PDF fixture':'OPEN_TITLE','Buscar en la biblioteca':'OPEN_SEARCH'}[arg.action];
  if(guard){const w=await ev('('+navigationProbe.toString()+')()');require(routeDecision(w)===guard,'NAVIGATION_GUARD');}
  require(adb('shell','dumpsys','window').split('\n').filter(l=>l.includes('mCurrentFocus=')).some(l=>l.includes(arg.package+'/')),'FOREGROUND_CHANGED');
  phase='TOUCH';await req('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:target.x,y:target.y,id:1}]});await req('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  console.log(JSON.stringify({status:'PASS',action:arg.action,hitTest:true,actualTouch:true}))
 }
}catch(e){console.log(JSON.stringify({status:'FAIL',...finiteFailure(phase,e),action:(allowed.includes(arg?.action)||['receipt','ready','page1','page2','navigation','search-fixture','import-settled'].includes(arg?.action))?arg.action:'UNKNOWN',diagnostic}));process.exitCode=1}
finally{try{ws?.close()}catch{}for(const q of pending.values())clearTimeout(q.timer);if(port){try{adb('forward','--remove','tcp:'+port)}catch{process.exitCode=1}}}
