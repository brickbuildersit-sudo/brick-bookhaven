import {createDriveWindowPort,parseDriveWindow} from './drive-window-port.mjs';
const params=new URL(location.href).searchParams,nav=params.get('updateNav'),handle=params.get('handle'),mode=params.get('binaryMode');
const report=document.querySelector('#report'),delay=ms=>new Promise(r=>setTimeout(r,ms));function add(s){report.textContent+=' '+s;console.log(s);}function ck(v){if(!v)throw Error('oracle');}
async function frame(){const f=document.createElement('iframe');const attempt=new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('frame')),5000);const listener=e=>{if(e.origin===location.origin&&e.source===f.contentWindow&&e.data?.kind==='window-frame'){clearTimeout(t);window.removeEventListener('message',listener);resolve(e.data);}};window.addEventListener('message',listener);});f.src='./frame.html';document.body.append(f);const r=await attempt;f.remove();return r;}
async function route(){let status=0;try{status=(await fetch('/__native_drive/'+handle,{cache:'no-store'})).status;}catch{}return status;}
const request=(id,op,h=handle,gen=5,offset=0,length=0,n=nav)=>JSON.stringify({nav:n,id,op,handle:h,generation:gen,offset,length});
function validBytes(bytes,offset){for(let i=0;i<bytes.length;i++)ck(bytes[i]===(((offset+i)*31+7)&255));}
async function negative(c){
 const events=new Map();let binary;
 c.onmessage=e=>{if(e.data instanceof ArrayBuffer){binary=e.data;return;}if(typeof e.data==='string')try{let o=JSON.parse(e.data);if(o.nav===nav&&Number.isSafeInteger(o.id))events.set(o.id,o);}catch{}};
 const send=raw=>c.postMessage(raw);
 const ack=async(id,ok)=>{for(let i=0;i<50&&!events.has(id);i++)await delay(100);ck(events.get(id)?.ok===ok);};
 send(request(1,'open','00000000000000000000000000000000'));await ack(1,false);
 send(request(2,'open',handle,6));await ack(2,false);
 send(request(3,'open'));await ack(3,true);
 send(request(4,'open'));await ack(4,false);
 send(request(5,'read',handle,5,1,128));await ack(5,false);
 send(request(6,'read',handle,5,0,524289));await delay(100);ck(!events.has(6)&&!binary);
 send(request(7,'read',handle,5,0,524288));for(let i=0;i<50&&!binary;i++)await delay(100);ck(binary);
 const w=parseDriveWindow(binary,{nav,handle,id:7,generation:5,offset:0,length:524288,size:1100000});validBytes(w.payload,0);ck(!w.eof);
 send(request(7,'read',handle,5,0,524288));await delay(100);
 send(request(8,'read',handle,5,0,128));await ack(8,false);
 send(request(9,'cancel'));await ack(9,true);
 send(request(10,'open'));await ack(10,false);
 add('G17_WINDOW_NEGATIVE_PASS');
}
async function run(){
 ck(['positive','cancel','expiry','negative','unsupported'].includes(mode));
 let r=await frame();ck(r.status===404&&await route()===404);
 const port=createDriveWindowPort();
 if(!port){ck(!r.channel);add(mode==='unsupported'?'G17_WINDOW_FORCED_UNSUPPORTED_PASS':'G17_WINDOW_FEATURE_UNAVAILABLE');return;}
 ck(r.channel&&mode!=='unsupported');add('G17_WINDOW_LEAKED_HANDLE_FRAME_BEFORE_DENIED');
 const c=window.BookhavenSecureDriveWindow;
 c.postMessage(request(1000,'open',handle,5,0,0,'00000000-0000-0000-0000-000000000000'));
 c.postMessage('{"nav":"'+nav+'","id":1000,"id":1001,"op":"open","handle":"'+handle+'","generation":5,"offset":0,"length":0}');
 if(mode==='negative'){await negative(c);}
 else{
  const opened=await port.open(handle,5);ck(opened.size===1100000);c.postMessage(request(1,'open'));
  const reader=opened.stream.getReader();let offset=0,max=0;
  if(mode==='cancel'){const chunk=await reader.read();ck(!chunk.done&&chunk.value.length===512*1024);validBytes(chunk.value,0);await delay(100);await reader.cancel();await delay(900);add('G17_WINDOW_CANCEL_PASS');}
  else if(mode==='expiry'){const chunk=await reader.read();ck(!chunk.done&&chunk.value.length===512*1024);validBytes(chunk.value,0);let denied=false;try{await reader.read();}catch{denied=true;}ck(denied);add('G17_WINDOW_EXPIRY_PASS');}
  else{while(true){const item=await reader.read();if(item.done)break;max=Math.max(max,item.value.length);validBytes(item.value,offset);offset+=item.value.length;}ck(offset===1100000&&max<=512*1024);add('G17_WINDOW_EXACT_BYTES_PASS');}
 }
 r=await frame();ck(r.channel&&r.status===404&&await route()===404);add('G17_WINDOW_LEAKED_HANDLE_FRAME_AFTER_DENIED');
 const previous=c.onmessage;let denied=false;c.onmessage=e=>{if(typeof e.data==='string')try{const msg=JSON.parse(e.data);if(msg.id===1000&&msg.ok===false)denied=true;}catch{}previous?.(e);};c.postMessage(request(1000,'open'));for(let i=0;i<50&&!denied;i++)await delay(100);ck(denied);add('G17_WINDOW_REOPEN_DENIED');add('G17_WINDOW_PROBE_PASS');
}
run().catch(()=>add('G17_WINDOW_PROBE_FAIL'));
