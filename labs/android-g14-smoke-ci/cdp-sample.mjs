// One private diagnostic sample. Requires exact disposable A/B APK and healthy setup.
// Resolved route must be actual synthetic reader UI; does not import, seed or alter state programmatically.
import {readFileSync} from 'node:fs';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';
import {validateSpec} from './timing-oracle.mjs';
import {exactAvdConsole} from './avd-console.mjs';
const pkgSet=new Set(['org.brick.bookhaven.g14perfbase','org.brick.bookhaven.g14perfcandidate']);
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function need(x,msg){if(!x)throw Error(msg)}
const arg=JSON.parse(process.argv[2]||'null');let adb=null,remote=null,ws=null,serial=null,pid=null,requestId=0;const requests=new Map();
function command(...args){return execFileSync(adb,['-s',serial,...args],{encoding:'utf8',timeout:15000,stdio:['ignore','pipe','pipe']}).trim()}
function tick(raw,expected){const m=/^(\d+) \(.*\) ([A-Za-z]) (.+)$/.exec(raw.trim());need(m&&Number(m[1])===expected,'Process stat mismatch');const f=m[3].split(/\s+/);need(f.length>=19&&/^\d+$/.test(f[18])&&Number(f[18])>0,'Process start unavailable');return Number(f[18]);}
function request(method,params={},timeout=15000){return new Promise((resolve,reject)=>{const id=++requestId;const timer=setTimeout(()=>{requests.delete(id);reject(Error('CDP request timeout: '+method));},timeout);requests.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression,awaitPromise=false,timeout=15000){const resp=await request('Runtime.evaluate',{expression,returnByValue:true,awaitPromise,userGesture:false},timeout);need(!resp.exceptionDetails,'Read-only diagnostic evaluation error');return resp.result?.value;}
function rectExpr(format,mode,action){if(format==='txt'&&mode==='transition')return `(()=>{const nodes=[...document.querySelectorAll('section.rv2 .rv2-text:not(.rv2-curl-text)')].filter(n=>n.getBoundingClientRect().width>0&&n.getBoundingClientRect().height>0);if(nodes.length!==1)return null;const r=nodes[0].getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`;
 return `(()=>{const label=${JSON.stringify(action)},nodes=[...document.querySelectorAll('button,[role="button"]')].filter(n=>n.getAttribute('aria-label')===label&&!n.disabled&&n.getAttribute('aria-disabled')!=='true'&&n.getBoundingClientRect().width>0&&n.getBoundingClientRect().height>0);if(nodes.length!==1)return null;const r=nodes[0].getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);if(!nodes[0].contains(hit))return null;return {x:r.x,y:r.y,w:r.width,h:r.height}})()`;}
async function touch(type,x,y){return request('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x,y,id:1}]});}
try{
 need(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY==='brickbuildersit-sudo/brick-bookhaven'&&process.env.GITHUB_REF==='refs/heads/refactor/r50.5-engineering','Exact disposable GitHub ref only');
 need(arg&&Object.keys(arg).sort().join(',')==='action,adb,avd,format,mode,package,serial,target,timeoutMs','Exact sample args');
 need(pkgSet.has(arg.package)&&/^emulator-\d+$/.test(arg.serial)&&['BookHavenG14PDFCI','BookHavenG14TXTCI'].includes(arg.avd),'Dedicated synthetic package/AVD only');
 need(arg.avd===(arg.format==='pdf'?'BookHavenG14PDFCI':'BookHavenG14TXTCI'),'Format AVD mismatch');
 const spec=validateSpec({format:arg.format,mode:arg.mode,expected:arg.target,timeoutMs:arg.timeoutMs});
 const expectedActions=arg.mode!=='transition'?['Leer']:arg.format==='pdf'?['Página anterior','Página siguiente']:['left','right'];need(expectedActions.includes(arg.action),'Exact action allowlist');
 adb=arg.adb;serial=arg.serial;
 const devices=execFileSync(adb,['devices'],{encoding:'utf8',timeout:10000}).trim().split('\n').slice(1).filter(x=>x.trim());need(devices.length===1&&devices[0].trim()===serial+'\tdevice','One exact device');
 need(exactAvdConsole(execFileSync(adb,['-s',serial,'emu','avd','name'],{encoding:'utf8',timeout:15000,stdio:['ignore','pipe','pipe']}),arg.avd),'Wrong AVD');
 need(['ro.kernel.qemu','ro.build.type','ro.debuggable','ro.build.version.sdk','sys.boot_completed'].map(x=>command('shell','getprop',x)).join('|')==='1|user|0|35|1','Exact API35 Play user profile');
 need(['airplane_mode_on','wifi_on','mobile_data'].map(x=>command('shell','settings','get','global',x)).join('|')==='1|0|0','Android radio guard');
 const other=[...pkgSet].find(x=>x!==arg.package);try{const foreign=command('shell','pidof',other);need(!foreign,'Other benchmark arm active');}catch(e){if(e?.status!==1)throw e;}
 const focus=command('shell','dumpsys','window');need(focus.split('\n').filter(x=>x.includes('mCurrentFocus=')).some(x=>x.includes(arg.package+'/')),'Exact lab foreground required');
 const pidText=command('shell','pidof',arg.package);need(/^\d+$/.test(pidText),'Own PID absent/ambiguous');pid=Number(pidText);const startTicks=tick(command('shell','cat',`/proc/${pid}/stat`),pid);
 remote=command('forward','tcp:0',`localabstract:webview_devtools_remote_${pid}`);need(/^\d+$/.test(remote),'CDP forward failed');
 const result=await fetch(`http://127.0.0.1:${remote}/json/list`,{redirect:'error',signal:AbortSignal.timeout(5000)});need(result.ok,'Local CDP metadata unavailable');const targets=await result.json();
 const exact=targets.filter(x=>x.type==='page'&&x.url==='https://appassets.androidplatform.net/prototype/index.html');need(exact.length===1&&targets.filter(x=>x.type==='page').length===1,'Ambiguous or wrong target');
 const u=new URL(exact[0].webSocketDebuggerUrl);need(u.protocol==='ws:'&&['127.0.0.1','localhost'].includes(u.hostname)&&u.port===remote&&u.pathname.startsWith('/devtools/page/')&&!u.username&&!u.password,'CDP local endpoint mismatch');
 ws=new WebSocket(u.href);await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('CDP connect timeout')),5000);ws.addEventListener('open',()=>{clearTimeout(timer);resolve()},{once:true});ws.addEventListener('error',()=>{clearTimeout(timer);reject(Error('CDP connect failed'))},{once:true})});
 ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data.toString());if(!requests.has(m.id))return;const q=requests.get(m.id);requests.delete(m.id);clearTimeout(q.timer);if(m.error)q.reject(Error('CDP protocol error'));else q.resolve(m.result)});
 const code=readFileSync(new URL('./timing-oracle.mjs',import.meta.url),'utf8');const hash=createHash('sha256').update(code).digest('hex');
 await evaluate(`(()=>{if(window.__BH_G14_TIMING){if(window.__BH_G14_SOURCE_DIGEST!==${JSON.stringify(hash)})throw Error('Timing source drift');return true;} ${code.replace(/^export /gm,'')}\ninstallTiming(window);Object.defineProperty(window,'__BH_G14_SOURCE_DIGEST',{value:${JSON.stringify(hash)},writable:false,configurable:false});return true;})()`);
 await evaluate(`window.__BH_G14_TIMING.arm(${JSON.stringify(spec)})`);
 const r=await evaluate(rectExpr(arg.format,arg.mode,arg.action));need(r&&[r.x,r.y,r.w,r.h].every(Number.isFinite)&&r.w>20&&r.h>20,'Actual visible action geometry missing');
 if(arg.format==='txt'&&arg.mode==='transition'){const left=arg.action==='left';const sx=r.x+r.w*(left?.8:.2),ex=r.x+r.w*(left?.2:.8),y=r.y+r.h*.5;await touch('touchStart',sx,y);for(let i=1;i<=6;i++){await delay(30);await touch('touchMove',sx+(ex-sx)*i/6,y);}await touch('touchEnd',ex,y);}else{const x=r.x+r.w/2,y=r.y+r.h/2;await touch('touchStart',x,y);await touch('touchEnd',x,y);}
 const out=await evaluate('window.__BH_G14_TIMING.awaitResult()',true,arg.timeoutMs+5000);need(out&&['PASS','FAIL','TIMEOUT'].includes(out.status),'Missing timing result');
 need(command('shell','pidof',arg.package)===String(pid)&&tick(command('shell','cat',`/proc/${pid}/stat`),pid)===startTicks,'App PID changed during sample');
 // The caller must still perform independent untimed visual verification, otherwise sample cannot be admitted.
 console.log(JSON.stringify({...out,appPid:pid,processStartTicks:startTicks,expected:arg.target,mode:arg.mode,visual:'NOT_RUN',trustedAction:out.status==='PASS',instrumentationSha256:hash,scope:'diagnostic only; actual visual oracle still required'}));
 if(out.status!=='PASS')process.exitCode=1;
}catch(e){console.log(JSON.stringify({status:'FAIL',failureCode:String(e.message||'UNKNOWN').slice(0,100),visual:'NOT_RUN'}));process.exitCode=1;}
finally{try{ws?.close()}catch{}for(const q of requests.values())clearTimeout(q.timer);if(remote&&adb&&serial){try{command('forward','--remove','tcp:'+remote)}catch{process.exitCode=1}}}
