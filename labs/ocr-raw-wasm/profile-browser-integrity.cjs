const {chromium}=require('playwright'),{readFileSync,writeFileSync}=require('node:fs'),{resolve}=require('node:path'),assert=require('node:assert/strict');
const [stage,report]=process.argv.slice(2),origin='https://ocr-profile.invalid',root=resolve(stage,'prototype/vendor/ocr-raw');
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.BOOKHAVEN_LAB_CHROME,args:['--no-sandbox','--disable-background-networking']});
const results=[];
try{
for(const defect of ['none','glue','wasm','short','long','model']){
 const ctx=await browser.newContext({serviceWorkers:'block'}),page=await ctx.newPage(),requests=[],external=[];
 try{
 await ctx.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.origin!==origin){external.push(u.origin);return r.abort();}
  requests.push(u.pathname);if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><html><body>QA</body></html>'});
  if(!/^\/(?:raw\.worker\.js|bookhaven-raw-plain\.(?:js|wasm)|models\/(?:eng|spa)\.traineddata\.gz)$/.test(u.pathname))return r.abort();
  const name=u.pathname==='/raw.worker.js'?'profile.worker.js':u.pathname.slice(1);let body=readFileSync(resolve(root,name));
  if((defect==='glue'&&name.endsWith('plain.js'))||(defect==='wasm'&&name.endsWith('.wasm'))||(defect==='model'&&name==='models/spa.traineddata.gz')){body=Buffer.from(body);body[body.length-1]^=1;}
  if(defect==='short'&&name.endsWith('.wasm'))body=body.subarray(0,body.length-1);
  if(defect==='long'&&name.endsWith('.wasm'))body=Buffer.concat([body,Buffer.from([0])]);
  return r.fulfill({contentType:name.endsWith('.js')?'text/javascript':'application/octet-stream',body});
 });
 await page.goto(origin);
 const result=await page.evaluate(async()=>{const w=new Worker('/raw.worker.js');let seq=0;const call=(action,payload)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('timeout')),30000);w.onmessage=({data})=>{clearTimeout(timer);resolve(data)};w.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};w.postMessage({id:++seq,action,payload});});try{const init=await call('init');if(init.error)init.afterFailure=await call('raw',{kind:'gray8',mode:'auto',width:1,height:1,bytes:new Uint8Array(1)});return init;}finally{w.terminate()}});
 if(defect==='none'){assert(result.result?.exports?.includes('_bh_ocr_recognize_gray'));assert(!result.error);}
 else{assert.match(result.error,defect==='model'?/model integrity/:/core (integrity|bounds)/);assert(!result.result);assert.equal(result.afterFailure.error,'invalid action');}
 if(defect!=='none'&&defect!=='model')assert(!requests.some(p=>p.startsWith('/models/')),'Tampered core consumed model');
 assert.deepEqual(external,[]);results.push({defect,result,external,requests});console.log('PASS',defect);
 }finally{await ctx.close()}
}
writeFileSync(report,JSON.stringify(results,null,2));
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
