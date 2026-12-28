// Actual composed game host only: CSP, raw malformed ingress and unchanged authority.
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function blockedFrame(){
 const frame=document.createElement('iframe');frame.hidden=true;
 const denied=new Promise(resolve=>{
  const onViolation=e=>{if(e.effectiveDirective==='frame-src'||e.violatedDirective==='frame-src'){cleanup();resolve(true);}};
  const timer=setTimeout(()=>{cleanup();resolve(false);},4000);
  function cleanup(){clearTimeout(timer);document.removeEventListener('securitypolicyviolation',onViolation);}
  document.addEventListener('securitypolicyviolation',onViolation);
 });
 frame.src='/prototype/hostile-frame.html';
 document.body.append(frame);try{return await denied;}finally{frame.remove();}
}
async function opaqueFrame(){
 const frame=document.createElement('iframe');frame.hidden=true;frame.sandbox='allow-scripts';
 const observed=new Promise(resolve=>{
  const listen=e=>{if(e.source!==frame.contentWindow||e.origin!=='null'||e.data?.kind!=='BH_OPAQUE_NEGATIVE')return;cleanup();resolve(e.data);};
  const timer=setTimeout(()=>{cleanup();resolve(null);},5000);
  function cleanup(){clearTimeout(timer);window.removeEventListener('message',listen);}
  window.addEventListener('message',listen);
 });
 frame.srcdoc='<script src="/prototype/opaque-frame-test.js"></script>';
 document.body.append(frame);
 try{return await observed;}finally{frame.remove();}
}
function rawCases(nav){
 const valid=JSON.stringify({id:0,nav,op:'librarySnapshot',args:[]});
 return [
  '{',
  valid.replace('"id":0','"id":0,"id":1'),
  JSON.stringify({id:0,nav,op:'librarySnapshot',args:{}}),
  valid,
  JSON.stringify({id:Number.MAX_SAFE_INTEGER-1,nav:'invalid-lab-generation',op:'librarySnapshot',args:[]}),
  'x'.repeat(32769)
 ];
}
export async function proveComposedHost(secure){
 assert(typeof window.BookhavenSecureNative?.postMessage==='function','Secure channel absent');
 assert(['LegacySpeech','LocalSpeech','Updates'].every(k=>typeof window[k]==='undefined'),'Unexpected legacy bridge');
 const before=await secure.call('librarySnapshot');assert(before.mode==='ACTIVE'&&before.pending===0,'Fresh active synthetic fixture required');
 const nav=new URL(location.href).searchParams.get('nav');
 for(const payload of rawCases(nav)){window.BookhavenSecureNative.postMessage(payload);await delay(200);}
 await delay(800);
 assert(await blockedFrame(),'Same-origin frame not CSP blocked');
 const opaque=await opaqueFrame();assert(opaque!==null,'Opaque script not witnessed');assert(opaque.bridge===false&&opaque.parentDenied===true,'Opaque frame authority reachable');
 for(const path of ['/prototype/hostile-frame.html?unexpected=1','/prototype/%2Fhostile-frame.html','/__native_book/00000000-0000-0000-0000-000000000000']){
  const response=await fetch(path,{cache:'no-store'});assert(response.status===404,'Rejected route not 404');
 }
 const after=await secure.call('librarySnapshot');assert(JSON.stringify(after)===JSON.stringify(before),'Negative ingress changed authority');
 const status=document.createElement('p');status.id='hostile-proof-result';status.textContent='COMPOSED_HOST_NEGATIVE_PASS';status.style.cssText='position:fixed;top:90px;left:4px;background:#38265a;color:white;z-index:100000;pointer-events:none';document.body.append(status);
}
export {rawCases};
