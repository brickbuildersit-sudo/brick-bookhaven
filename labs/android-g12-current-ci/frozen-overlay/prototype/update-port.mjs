// The product update command boundary is explicit. No BookhavenUpdates fallback.
const ORIGIN='https://appassets.androidplatform.net';
const STATES=new Set(['idle','unlinked','checking','current','incompatible','available','error','downloading','ready','installing']);
const OPS=new Set(['status','check','link','download','cancel','install']);
const integer=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const text=(v,max)=>typeof v==='string'&&v.length<=max;
const keys=(v,required,optional=[])=>v&&typeof v==='object'&&!Array.isArray(v)
 &&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
const release=v=>keys(v,['versionCode','versionName','bytes','notes','minSdk'])
 &&integer(v.versionCode,2147483647)&&/^\d+\.\d+\.\d+$/.test(v.versionName)&&text(v.versionName,64)
 &&integer(v.bytes,268435456)&&v.bytes>0&&integer(v.minSdk,100)&&v.minSdk>=26
 &&Array.isArray(v.notes)&&v.notes.length>=1&&v.notes.length<=12&&v.notes.every(n=>text(n,280)&&n.trim().length>0);
export function validUpdateStatus(v){
 return keys(v,['state','message','installedVersion','installedCode','linked'],['release','downloaded'])
 &&STATES.has(v.state)&&text(v.message,1024)&&text(v.installedVersion,64)&&integer(v.installedCode,2147483647)
 &&typeof v.linked==='boolean'&&(!Object.hasOwn(v,'release')||release(v.release))
 &&(!Object.hasOwn(v,'downloaded')||integer(v.downloaded,268435456)&&!!v.release&&v.downloaded<=v.release.bytes);
}
export function createProductUpdatePort(host=window,{timeout=3500,maxPending=4}={}){
 const nav=new URL(host.location.href).searchParams.get('updateNav'),channel=host.BookhavenSecureUpdate;
 if(host.top!==host||host.location.origin!==ORIGIN||!nav||!/^[a-f0-9-]{36}$/.test(nav)||typeof channel?.postMessage!=='function')return null;
 let closed=false,id=0,lastEvent=0;const pending=new Map(),listeners=new Set();
 function settle(seq,method,value){const item=pending.get(seq);if(!item)return;pending.delete(seq);host.clearTimeout(item.timer);item[method](value);}
 const close=()=>{if(closed)return;closed=true;for(const seq of pending.keys())settle(seq,'reject',Error('UPDATE_CHANNEL_CLOSED'));listeners.clear();channel.onmessage=null;host.removeEventListener('pagehide',close);};
 function handleReply(reply){   if(!keys(reply,['nav','id','ok'],['value','error'])||typeof reply.ok!=='boolean'||!pending.has(reply.id))return;
   const item=pending.get(reply.id);
   if(reply.ok){
     if(!Object.hasOwn(reply,'value')||Object.hasOwn(reply,'error')||
       (item.op==='status'?!validUpdateStatus(reply.value):reply.value!==null))return;
     settle(reply.id,'resolve',reply.value);
   }else if(!Object.hasOwn(reply,'value')&&text(reply.error,128))settle(reply.id,'reject',Error(reply.error));}
 channel.onmessage=ev=>{
   if(closed||typeof ev?.data!=='string'||ev.data.length>16384||new TextEncoder().encode(ev.data).length>16384)return;
   let reply;try{reply=JSON.parse(ev.data);}catch{return;}
   if(reply?.nav!==nav)return;
   if(keys(reply,['nav','sequence','status'])&&integer(reply.sequence,Number.MAX_SAFE_INTEGER)&&reply.sequence>lastEvent&&validUpdateStatus(reply.status)){
     lastEvent=reply.sequence;for(const receive of listeners){try{receive(reply.status);}catch{}}return;
   }
 handleReply(reply);
 };
 host.addEventListener('pagehide',close,{once:true});
 function call(op,...args){
   if(closed||pending.size>=maxPending||id===Number.MAX_SAFE_INTEGER||!OPS.has(op)||(
     op==='check'?args.length!==1||typeof args[0]!=='boolean':args.length!==0))return Promise.reject(Error('UPDATE_CHANNEL_DENIED'));
   const seq=++id;
   return new Promise((resolve,reject)=>{
     const timer=host.setTimeout(()=>settle(seq,'reject',Error('UPDATE_CHANNEL_TIMEOUT')),timeout);
     pending.set(seq,{timer,resolve,reject,op});
     try{channel.postMessage(JSON.stringify({nav,id:seq,op,args}));}catch(error){settle(seq,'reject',error);}
   });
 }
 return Object.freeze({status:()=>call('status'),check:manual=>call('check',manual),link:()=>call('link'),download:()=>call('download'),cancel:()=>call('cancel'),install:()=>call('install'),
   subscribe(receive){if(closed||typeof receive!=='function')throw Error('UPDATE_CHANNEL_CLOSED');listeners.add(receive);return ()=>listeners.delete(receive);},close});
}
