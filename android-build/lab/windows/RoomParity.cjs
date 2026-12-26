// Isolated local Chromium/DevTools room verification; no installed npm packages.
// Optional source overlay is restricted to the named checkout and .mjs/.css/.html.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{spawn}=require('node:child_process'),assert=require('node:assert/strict');
const [assets,overlay,output,chrome]=process.argv.slice(2).map(p=>p==='-'?null:path.resolve(p));
if(!assets||!output||!chrome)throw Error('Pass asset root, source checkout or -, evidence dir, Chrome executable.');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ttf':'font/ttf','.woff':'font/woff','.woff2':'font/woff2','.ogg':'audio/ogg','.wasm':'application/wasm'};
let processChrome,ws,server,seq=0;const pending=new Map(),errors=[],external=[],logs=[];
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
async function evaluate(expression){const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));return result.result.value;}
async function until(expression,timeout=90000){const start=Date.now();while(Date.now()-start<timeout){if(await evaluate(expression))return;await wait(200);}throw Error('Timed out: '+expression);}
async function snap(name){const result=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(result.data,'base64'));}
function safeAsset(root,relative){const resolved=path.resolve(root,relative);return resolved.startsWith(root+path.sep)&&fs.existsSync(resolved)&&fs.statSync(resolved).isFile()?resolved:null;}
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 server=http.createServer((req,res)=>{
  try{
   const relative=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\//,'');
   if(relative.includes('..')||relative.includes('\\')){res.writeHead(403);return res.end();}
   let file=overlay&&/^prototype\/[a-z0-9-]+\.(?:mjs|css|html|json)$/i.test(relative)?safeAsset(overlay,relative):null;
   file=file||safeAsset(assets,relative);
   if(!file){res.writeHead(404);return res.end();}
   res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
  }catch{res.writeHead(500);res.end();}
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 processChrome=spawn(chrome,['--headless=new','--disable-background-networking','--disable-default-apps','--no-first-run','--disable-sync','--mute-audio','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+path.join(output,'chrome-profile'),'about:blank'],{windowsHide:true,stdio:'ignore'});
 const portFile=path.join(output,'chrome-profile','DevToolsActivePort');
 for(let i=0;i<100&&!fs.existsSync(portFile);i++)await wait(100);
 const debugPort=fs.readFileSync(portFile,'utf8').split(/\r?\n/)[0];const tabs=await(await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json();
 ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 ws.onmessage=e=>{
  const m=JSON.parse(e.data);
  if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(p){if(m.error)p.reject(Error(JSON.stringify(m.error)));else p.resolve(m.result);}return;}
  if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text+' '+(m.params.exceptionDetails.exception?.description||''));
  if(m.method==='Fetch.requestPaused'){const {request,requestId}=m.params;
   if(request.url.startsWith(origin+'/')||/^(data|blob):/.test(request.url))void send('Fetch.continueRequest',{requestId});
   else{external.push(request.url);void send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'});}
  }
 };
 await send('Page.enable');await send('Runtime.enable');await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
 await send('Emulation.setDeviceMetricsOverride',{width:393,height:852,deviceScaleFactor:1,mobile:true});
 await send('Emulation.setTouchEmulationEnabled',{enabled:true});
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"if(location.origin==="+JSON.stringify(origin)+") localStorage.setItem('bookhaven-lab-state',JSON.stringify({motion:false,fire:false,window:true,windowOpen:false}));"});
 await send('Page.navigate',{url:origin+'/prototype/index.html'});
 await until('window.bookhavenQA?.ready===true&&window.bookhavenQA.snapshot().frames>2');
 const initial=await evaluate('bookhavenQA.snapshot()');assert.equal(initial.mode,'read');assert.equal(initial.config.motion,false);await snap('room');
 await evaluate('bookhavenQA.interact.tea()');await until("bookhavenQA.snapshot().mode==='drink'");await snap('coffee');
 await until("bookhavenQA.snapshot().mode==='read'");
 await evaluate('bookhavenQA.interact.pet()');await until("bookhavenQA.snapshot().events.some(e=>e.name==='contact:begin')",90000);await snap('pet');
 await until("bookhavenQA.snapshot().events.some(e=>e.name==='contact:flow-end'&&e.reason==='home-rest')",90000);
 const final=await evaluate('bookhavenQA.snapshot()');assert.equal(final.cat.state,'sleep');assert.equal(final.petRequested,false);assert.deepEqual(final.collisions,[]);
 await evaluate('bookhavenQA.interact.window()');
 await until("bookhavenQA.snapshot().windowInteraction.flight==='inside'",60000);
 await snap('window');
 await evaluate('bookhavenQA.interact.releaseSnitch()');
 await until("bookhavenQA.snapshot().windowInteraction.flight==='outside'",60000);
 const complete=await evaluate('bookhavenQA.snapshot()');
 async function tap(selector){
  const rect=await evaluate("(()=>{const b=document.querySelector("+JSON.stringify(selector)+");if(!b||b.disabled)return null;const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
  assert.ok(rect,'enabled control '+selector);
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[rect]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }
 await tap('[data-scene-object="fireplace"]');await until("document.querySelector('#sceneContextMenu')?.dataset.target==='fireplace'");await wait(350);
 await snap('fire-menu');await tap('[data-context-action="fire-toggle"]');await until('bookhavenQA.snapshot().config.fire===true');
 await tap('#character');await until("document.querySelector('#sheet')?.dataset.panel==='wardrobe'");await snap('wardrobe');await tap('#close');
 const actualUi=await evaluate('bookhavenQA.snapshot()');assert.equal(actualUi.config.fire,true);
 const events=complete.events.map(({ms,...e})=>e);fs.writeFileSync(path.join(output,'result.json'),JSON.stringify({initial:{layers:initial.layers,cat:initial.cat},final:{cat:final.cat,mode:final.mode},events,errors,external,actualUi:{fire:actualUi.config.fire,wardrobeId:actualUi.wardrobeId}},null,2));
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS: '+output);
})().catch(e=>{console.error(e,errors,external);process.exitCode=1;}).finally(()=>{if(ws)ws.close();if(processChrome)processChrome.kill();if(server)server.close();});