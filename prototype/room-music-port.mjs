const ORIGIN='https://appassets.androidplatform.net';
const keys=(v,req)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===req.length&&req.every(k=>Object.hasOwn(v,k));
const gain=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1;
const track=x=>['herbs','snow'].includes(x);
const valid=s=>keys(s,['track','phase','target','applied','native','paused'])&&track(s.track)&&['idle','preparing','ready','playing','paused','error'].includes(s.phase)&&gain(s.target)&&gain(s.applied)&&s.native===true&&typeof s.paused==='boolean'&&s.paused===(s.phase!=='playing');
export function isNativeRoomMusic(host){return host.location?.origin===ORIGIN;}
export function createRoomMusicPort(host=window,{timeout=3500}={}){
 const ch=host.BookhavenSecureRoomMusic,nav=new URL(host.location.href).searchParams.get('updateNav');if(!isNativeRoomMusic(host)||host.top!==host||!nav||!/^[0-9a-f-]{36}$/.test(nav)||typeof ch?.postMessage!=='function')return null;
 let id=0,last=0,closed=false;const pending=new Map(),listeners=new Set();
 const settle=(n,m,v)=>{const p=pending.get(n);if(!p)return;pending.delete(n);host.clearTimeout(p.timer);p[m](v);};
 const close=()=>{closed=true;for(const n of pending.keys())settle(n,'reject',Error('ROOM_MUSIC_CLOSED'));listeners.clear();ch.onmessage=null;};
 host.addEventListener('pagehide',close,{once:true});
 function handleReply(r){  const p=pending.get(r.id);if(!p)return;if(keys(r,['nav','id','ok','value'])&&r.ok===true&&(p.op==='status'?valid(r.value):r.value===null))settle(r.id,'resolve',r.value);
  else if(keys(r,['nav','id','ok','error'])&&r.ok===false&&typeof r.error==='string'&&r.error.length<=128)settle(r.id,'reject',Error(r.error));}
 ch.onmessage=e=>{if(closed||typeof e.data!=='string'||e.data.length>2048)return;let r;try{r=JSON.parse(e.data);}catch{return;}if(r?.nav!==nav)return;
  if(keys(r,['nav','sequence','status'])&&Number.isSafeInteger(r.sequence)&&r.sequence>last&&valid(r.status)){last=r.sequence;for(const l of listeners){try{l(r.status)}catch{}}return;}
 handleReply(r);};
 function call(op,args=[]){if(closed||pending.size>=2||id>=Number.MAX_SAFE_INTEGER)return Promise.reject(Error('ROOM_MUSIC_UNAVAILABLE'));const n=++id;return new Promise((resolve,reject)=>{const timer=host.setTimeout(()=>settle(n,'reject',Error('ROOM_MUSIC_TIMEOUT')),timeout);pending.set(n,{op,resolve,reject,timer});try{ch.postMessage(JSON.stringify({nav,id:n,op,args}));}catch(e){settle(n,'reject',e);}});}
 return Object.freeze({status:()=>call('status'),configure:(t,g,e)=>track(t)&&gain(g)&&typeof e==='boolean'?call('configure',[t,Math.round(g*10000),e]):Promise.reject(Error('ROOM_MUSIC_INVALID')),subscribe(l){if(closed||typeof l!=='function')throw Error('ROOM_MUSIC_CLOSED');listeners.add(l);return()=>listeners.delete(l);},close});
}
