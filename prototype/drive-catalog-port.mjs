import {validDriveEvent} from './drive-catalog-event-schema.mjs';
const ORIGIN='https://appassets.androidplatform.net';
const keys=(v,req)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===req.length&&req.every(k=>Object.hasOwn(v,k));
const opaque=(s,n)=>typeof s==='string'&&s.length<=n&&/^[A-Za-z0-9_-]*$/.test(s);
export function createDriveCatalogPort(host=window,{timeout=8000}={}){
 if(host.location?.origin!==ORIGIN||host.top!==host)return null;const ch=host.BookhavenSecureDriveCatalog,nav=new URL(host.location.href).searchParams.get('updateNav');if(host.location.origin!==ORIGIN||host.top!==host||!nav||!/^[0-9a-f-]{36}$/.test(nav)||typeof ch?.postMessage!=='function')return null;
 let id=0,last=0,closed=false;const pending=new Map(),listeners=new Set();
 const settle=(n,m,v)=>{const p=pending.get(n);if(!p)return;pending.delete(n);host.clearTimeout(p.timer);p[m](v);};
 const close=()=>{closed=true;for(const n of pending.keys())settle(n,'reject',Error('DRIVE_CATALOG_CLOSED'));listeners.clear();ch.onmessage=null;};host.addEventListener('pagehide',close,{once:true});
 function handleReply(r){  if(!pending.has(r.id))return;if(keys(r,['nav','id','ok','value'])&&r.ok===true&&r.value===null)settle(r.id,'resolve',null);else if(keys(r,['nav','id','ok','error'])&&r.ok===false&&typeof r.error==='string'&&r.error.length<=128)settle(r.id,'reject',Error(r.error));}
 ch.onmessage=e=>{if(closed||typeof e.data!=='string'||e.data.length>262144||new TextEncoder().encode(e.data).length>262144)return;let r;try{r=JSON.parse(e.data);}catch{return;}if(r?.nav!==nav)return;
  if(keys(r,['nav','sequence','event'])&&Number.isSafeInteger(r.sequence)&&r.sequence>last&&validDriveEvent(r.event)){last=r.sequence;for(const l of listeners){try{l(r.event);}catch{}}return;}
 handleReply(r);};
 function call(op,args=[]){if(closed||pending.size>=3||id>=Number.MAX_SAFE_INTEGER)return Promise.reject(Error('DRIVE_CATALOG_DENIED'));const n=++id;return new Promise((resolve,reject)=>{const timer=host.setTimeout(()=>settle(n,'reject',Error('DRIVE_CATALOG_TIMEOUT')),timeout);pending.set(n,{resolve,reject,timer});try{ch.postMessage(JSON.stringify({nav,id:n,op,args}));}catch(e){settle(n,'reject',e);}});}
 return Object.freeze({connect:()=>call('connect'),page:(folder,cursor)=>opaque(folder,512)&&opaque(cursor,4096)?call('page',[folder,cursor]):Promise.reject(Error('DRIVE_PAGE_INVALID')),disconnect:()=>call('disconnect'),cancelCatalog:()=>call('cancelCatalog'),subscribe(l){if(closed||typeof l!=='function')throw Error('DRIVE_CATALOG_CLOSED');listeners.add(l);return()=>listeners.delete(l);},close});
}
