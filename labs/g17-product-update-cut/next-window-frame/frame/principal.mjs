const params=new URL(location.href).searchParams,nav=params.get('updateNav'),handle=params.get('handle'),mode=params.get('principal');
const ch=window.BookhavenSecureDriveWindow,output=document.querySelector('#status'),wait=ms=>new Promise(r=>setTimeout(r,ms));
const mark=x=>{output.textContent+=' '+x;console.log(x);};
const ck=x=>{if(!x)throw Error('oracle');};
let replies=new Map(),childResult=null,violation=false;
const request=(id,op)=>JSON.stringify({nav,id,op,handle,generation:5,offset:0,length:0});
function validAck(o){return o?.nav===nav&&Number.isSafeInteger(o.id)&&typeof o.ok==='boolean';}
async function run(){
 ck(ch&&['shared','opaque','blocked'].includes(mode));
 ch.onmessage=e=>{if(typeof e.data==='string')try{const o=JSON.parse(e.data);if(validAck(o))replies.set(o.id,o);}catch{}};
 const f=document.createElement('iframe');
 if(mode==='opaque')f.setAttribute('sandbox','allow-scripts');
 window.addEventListener('message',e=>{if(e.source===f.contentWindow&&e.origin===(mode==='opaque'?'null':location.origin)&&e.data?.kind==='principal-child')childResult=e.data;});
 window.addEventListener('securitypolicyviolation',e=>{if(e.violatedDirective==='frame-src')violation=true;});
 f.src='./principal-child.html?nav='+encodeURIComponent(nav)+'&handle='+handle;
 document.body.append(f);
 for(let i=0;i<60&&!(mode==='blocked'?violation:childResult);i++)await wait(100);
 if(mode==='blocked'){ck(violation&&!childResult);mark('G17_PRINCIPAL_CSP_BLOCKED');}
 else if(mode==='opaque'){ck(childResult?.direct===false&&childResult.borrow==='security-denied');mark('G17_PRINCIPAL_OPAQUE_DENIED');}
 else{
  ck(childResult?.direct===true&&childResult.borrow==='invoked');
  // Deliberate same-origin test. It is a shared principal, not an untrusted boundary.
  for(let i=0;i<20&&!replies.has(11);i++)await wait(100);
  ck(!replies.has(10)); // direct endpoint must be denied
  const r=replies.get(11);
  if(r?.ok===true){mark('G17_PRINCIPAL_SHARED_BORROW_ACCEPTED');}
  else if(r?.ok===false){mark('G17_PRINCIPAL_SHARED_BORROW_REJECTED');}
  else{mark('G17_PRINCIPAL_SHARED_BORROW_UNOBSERVED');}
  // Never treat rejection or absent ACK as proof of a same-origin JS principal boundary.
 }
 f.remove();
 const borrowed=replies.get(11)?.ok===true;
 if(!borrowed){ch.postMessage(request(12,'open'));for(let i=0;i<50&&!replies.has(12);i++)await wait(100);ck(replies.get(12)?.ok===true);mark('G17_PRINCIPAL_PARENT_OPEN');}
 ch.postMessage(request(13,'cancel'));for(let i=0;i<50&&!replies.has(13);i++)await wait(100);ck(replies.get(13)?.ok===true);
 mark('G17_PRINCIPAL_PARENT_CANCEL');mark('G17_PRINCIPAL_PROBE_DONE');
}
run().catch(()=>mark('G17_PRINCIPAL_PROBE_FAIL'));
