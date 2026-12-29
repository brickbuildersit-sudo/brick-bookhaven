const ORIGIN='https://appassets.androidplatform.net',MAX=512*1024,TOTAL=120*1024*1024,HEADER=64;
const keys=(v,req)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===req.length&&req.every(k=>Object.hasOwn(v,k));
const integer=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const hex=b=>Array.from(b,n=>n.toString(16).padStart(2,'0')).join('');
const uint64=(d,i)=>d.getUint32(i)*4294967296+d.getUint32(i+4);
function validWindowHeader(d){return d.getUint32(0)===0x42485744&&d.getUint8(4)===1&&d.getUint8(5)<=1&&d.getUint16(6)===0;}
function validCorrelation(frame,expected){return frame.nav===expected.nav.replaceAll('-','')&&frame.handle===expected.handle&&frame.request===expected.id&&integer(frame.request,Number.MAX_SAFE_INTEGER)&&frame.generation===expected.generation&&frame.offset===expected.offset&&integer(frame.offset,TOTAL)&&frame.length===expected.length;}
function validBounds(frame,total,size){return frame.length>=1&&frame.length<=MAX&&HEADER+frame.length===total&&integer(size,TOTAL)&&frame.offset+frame.length<=size&&frame.eof===(frame.offset+frame.length===size);}
export function parseDriveWindow(buffer,expected){if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<HEADER+1||buffer.byteLength>HEADER+MAX)throw Error('WINDOW_SIZE');const d=new DataView(buffer),bytes=new Uint8Array(buffer);if(!validWindowHeader(d))throw Error('WINDOW_HEADER');
 const frame={nav:hex(bytes.subarray(8,24)),handle:hex(bytes.subarray(24,40)),request:uint64(d,40),generation:d.getUint32(48),offset:uint64(d,52),length:d.getUint32(60),eof:d.getUint8(5)===1};
 if(!validCorrelation(frame,expected)||!validBounds(frame,buffer.byteLength,expected.size))throw Error('WINDOW_CORRELATION');return {payload:bytes.subarray(HEADER),eof:frame.eof};}
export function createDriveWindowPort(host=window,{timeout=5000}={}){
 if(host.location?.origin!==ORIGIN||host.top!==host)return null;const nav=new URL(host.location.href).searchParams.get('updateNav'),ch=host.BookhavenSecureDriveWindow;
 if(!nav||!/^[a-f0-9-]{36}$/.test(nav)||typeof ch?.postMessage!=='function')return null;
 let id=0,closed=false,active=null;const pending=new Map();
 const settle=(n,m,v)=>{const p=pending.get(n);if(!p)return;pending.delete(n);host.clearTimeout(p.timer);p[m](v);};
 const closePort=()=>{closed=true;for(const n of pending.keys())settle(n,'reject',Error('WINDOW_CLOSED'));ch.onmessage=null;};host.addEventListener('pagehide',closePort,{once:true});
 function handleBinary(buffer){const entries=[...pending.entries()].filter(([,p])=>p.op==='read');if(entries.length!==1)return;const [n,p]=entries[0];try{settle(n,'resolve',parseDriveWindow(buffer,p.expected));}catch(error){settle(n,'reject',error);}}
 function validOpen(s){return keys(s,['size','maxWindow','mode'])&&integer(s.size,TOTAL)&&s.size>=1&&s.maxWindow===MAX&&s.mode==='binary-v1';}
 function validValue(op,v){return op==='open'?validOpen(v):op!=='read'&&v===null;}
 function handleReply(r){if(r?.nav!==nav||!pending.has(r.id))return;const p=pending.get(r.id);if(keys(r,['nav','id','ok','value'])&&r.ok===true&&validValue(p.op,r.value))settle(r.id,'resolve',r.value);else if(keys(r,['nav','id','ok','error'])&&r.ok===false&&typeof r.error==='string'&&r.error.length<=128)settle(r.id,'reject',Error(r.error));}
 ch.onmessage=e=>{if(closed)return;if(e.data instanceof ArrayBuffer){handleBinary(e.data);return;}if(typeof e.data!=='string'||e.data.length>1024)return;let r;try{r=JSON.parse(e.data);}catch{return;}handleReply(r);};
 function call(op,handle,generation,offset=0,length=0,size=0){if(closed||id>=Number.MAX_SAFE_INTEGER||!/^[a-f0-9]{32}$/.test(handle)||!integer(generation,2147483647)||pending.size>=2||op==='read'&&[...pending.values()].some(p=>p.op==='read'))return Promise.reject(Error('WINDOW_DENIED'));const n=++id;return new Promise((resolve,reject)=>{const timer=host.setTimeout(()=>settle(n,'reject',Error('WINDOW_TIMEOUT')),timeout);pending.set(n,{op,resolve,reject,timer,expected:{id:n,nav,handle,generation,offset,length,size}});try{ch.postMessage(JSON.stringify({nav,id:n,op,handle,generation,offset,length}));}catch(e){settle(n,'reject',e);}});}
 async function open(handle,generation){if(active)throw Error('WINDOW_ACTIVE');active={handle,generation,size:0,offset:0,busy:false,cancelled:false};const s=active;try{const ack=await call('open',handle,generation);s.size=ack.size;}catch(e){active=null;throw e;}
  async function read(){if(s.cancelled||s.busy||active!==s||s.offset>=s.size)throw Error('WINDOW_NOT_READABLE');s.busy=true;try{let len=Math.min(MAX,s.size-s.offset),w=await call('read',handle,generation,s.offset,len,s.size);if(s.cancelled||active!==s)throw Error('WINDOW_REVOKED');s.offset+=w.payload.byteLength;return w;}finally{s.busy=false;}}
  async function cancel(){if(s.cancelled)return;s.cancelled=true;for(const [n,p]of pending)if(p.op==='read'&&p.expected.handle===handle&&p.expected.generation===generation)settle(n,'reject',Error('WINDOW_REVOKED'));try{await call('cancel',handle,generation);}finally{if(active===s)active=null;}}
  async function finish(){if(s.cancelled||s.busy||s.offset!==s.size)throw Error('WINDOW_INCOMPLETE');await call('close',handle,generation);if(active===s)active=null;}
  const stream=new ReadableStream({async pull(controller){try{const w=await read();controller.enqueue(w.payload);if(w.eof){await finish();controller.close();}}catch(e){try{await cancel();}catch{}controller.error(e);}},async cancel(){await cancel();}},{highWaterMark:0});
  return Object.freeze({size:s.size,stream,cancel});
 }
 return Object.freeze({open,close:closePort});
}
