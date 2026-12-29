const ORIGIN='https://appassets.androidplatform.net';
const text=(v,n)=>typeof v==='string'&&v.length<=n;
const keys=(v,req)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===req.length&&req.every(k=>Object.hasOwn(v,k));
const integer=n=>Number.isSafeInteger(n)&&n>0;
const b64=s=>btoa(String.fromCharCode(...new TextEncoder().encode(s))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const validVoices=v=>Array.isArray(v)&&v.length<=128&&v.every(x=>keys(x,['name','voiceURI','lang','localService'])&&text(x.name,256)&&x.name.length>0&&x.voiceURI===x.name&&text(x.lang,64)&&/^[A-Za-z0-9-]{2,64}$/.test(x.lang)&&x.localService===true);
export function createProductSpeechClient(host=window,{timeout=4000}={}){
 const nav=new URL(host.location.href).searchParams.get('updateNav'),ch=host.BookhavenSecureLocalSpeech;
 if(host.top!==host||host.location.origin!==ORIGIN||!nav||!/^[0-9a-f-]{36}$/.test(nav)||typeof ch?.postMessage!=='function')return null;
 let id=0,lastEvent=0,closed=false;const pending=new Map(),utterances=new Map();
 const clear=(n)=>{const item=pending.get(n);if(item){host.clearTimeout(item.timer);pending.delete(n);}return item;};
 const terminal=(n,type)=>{const u=utterances.get(n);if(!u)return;utterances.delete(n);host.clearTimeout(u.timer);try{u.event(type);}catch{}};
 const close=()=>{closed=true;for(const n of pending.keys())clear(n).reject(Error('LOCAL_SPEECH_CLOSED'));for(const n of utterances.keys())terminal(n,'error');ch.onmessage=null;};
 function handleReply(r){  if(!integer(r.id)||!pending.has(r.id))return;const p=pending.get(r.id);
  if(keys(r,['nav','id','ok','value'])&&r.ok===true&&(p.op==='voices'?validVoices(r.value):r.value===null))clear(r.id).resolve(r.value);
  else if(keys(r,['nav','id','ok','error'])&&r.ok===false&&text(r.error,128)){clear(r.id).reject(Error(r.error));terminal(r.id,'error');}}
 function deliverUtterance(r){lastEvent=r.sequence;const u=utterances.get(r.utterance);if(!u)return;if(r.type==='start'){if(!u.started){u.started=true;try{u.event('start')}catch{}}}else terminal(r.utterance,r.type);}
 ch.onmessage=e=>{if(closed||typeof e.data!=='string'||e.data.length>65536||new TextEncoder().encode(e.data).length>65536)return;let r;try{r=JSON.parse(e.data)}catch{return;}if(r?.nav!==nav)return;
  if(keys(r,['nav','sequence','utterance','type'])&&integer(r.sequence)&&r.sequence>lastEvent&&integer(r.utterance)&&['start','end','error','stop'].includes(r.type)){
   deliverUtterance(r);return;}
 handleReply(r);
 };
 host.addEventListener('pagehide',close,{once:true});
 function call(op,args=[],event){if(closed||id>=Number.MAX_SAFE_INTEGER||pending.size>=4||event&&utterances.size>=4)return Promise.reject(Error('LOCAL_SPEECH_DENIED'));const n=++id;
  if(event){utterances.set(n,{event,started:false,timer:host.setTimeout(()=>terminal(n,'error'),120000)});}
  return new Promise((resolve,reject)=>{const timer=host.setTimeout(()=>{clear(n)?.reject(Error('LOCAL_SPEECH_TIMEOUT'));terminal(n,'error');},timeout);pending.set(n,{op,resolve,reject,timer});try{ch.postMessage(JSON.stringify({nav,id:n,op,args}));}catch(e){clear(n)?.reject(e);terminal(n,'error');}});}
 return Object.freeze({voices:()=>call('voices'),stop:()=>call('stop'),speak(t,v,event){if(!text(t,4000)||!t.trim()||!text(v,256)||typeof event!=='function')return Promise.reject(Error('LOCAL_SPEECH_INVALID'));return call('speak',[b64(t),b64(v)],event);},close});
}
// Browser synthesis is explicit browser mode; Android origin always fails closed.
let native=null;
export function getProductSpeechClient(host=window){return native??=createProductSpeechClient(host);}
export function createDecorSpeech(host=window){let generation=0;function stop(){++generation;if(host.location.origin===ORIGIN){getProductSpeechClient(host);if(native)void native.stop().catch(()=>{});}else host.speechSynthesis?.cancel();}
 async function speak(line,onEvent){const g=++generation;let ended=false;const event=t=>{if(g!==generation||ended)return;if(t!=='start')ended=true;onEvent(t);};
  if(host.location.origin===ORIGIN){getProductSpeechClient(host);if(!native){event('error');return;}try{const voices=await native.voices();if(g!==generation)return;const es=voices.filter(v=>v.lang.toLowerCase().startsWith('es'));const voice=es.find(v=>v.lang.toLowerCase()==='es-cl')||es.find(v=>v.lang.toLowerCase()!=='es-es')||es[0];if(!voice){event('error');return;}await native.speak(line,voice.name,event);}catch{event('error');}return;}
  try{host.speechSynthesis.cancel();const u=new host.SpeechSynthesisUtterance(line);u.lang='es-ES';u.rate=.91;u.onstart=()=>event('start');u.onend=()=>event('end');u.onerror=()=>event('error');host.speechSynthesis.speak(u);}catch{event('error');}}
 return Object.freeze({speak,stop});}
