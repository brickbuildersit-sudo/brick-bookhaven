const ORIGIN='https://appassets.androidplatform.net';
const NETWORK=new Set(['wifi','other','offline','unknown']);
const keys=(v,req)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===req.length&&req.every(k=>Object.hasOwn(v,k));
const validConstraints=v=>keys(v,['network','bytes'])&&NETWORK.has(v.network)&&Number.isSafeInteger(v.bytes)&&v.bytes>=0;
const validGeneration=v=>keys(v,['generation'])&&Number.isInteger(v.generation)&&v.generation>=0&&v.generation<=2147483647;
const validBook=book=>book&&!(typeof book.id!=='string'||!/^[A-Za-z0-9_-]{1,512}$/.test(book.id)||!['pdf','epub','cbz','cbr','txt'].includes(book.format)||typeof book.modifiedTime!=='string'||!/^[A-Za-z0-9_.:-]{1,80}$/.test(book.modifiedTime)||!Number.isSafeInteger(book.size)||book.size<0||book.size>120*1024*1024);
function startArgs(book,{wifiOnly=false,allowMobile=false}={}){
 if(!validBook(book)||wifiOnly&&allowMobile)return null;
 if(book.modifiedTime==='legacy-v1'?(book.format!=='pdf'||book.size!==0||!/^[a-z0-9][a-z0-9-]{0,47}$/.test(book.id)):book.size<1)return null;
 return [book.id,book.format,book.modifiedTime,book.size,Boolean(wifiOnly),Boolean(allowMobile)];
}
export function createDriveTransferPort(host=window,{timeout=8000}={}){
 if(host.location?.origin!==ORIGIN||host.top!==host)return null;const ch=host.BookhavenSecureDriveTransfer,nav=new URL(host.location.href).searchParams.get('updateNav');
 if(!nav||!/^[0-9a-f-]{36}$/.test(nav)||typeof ch?.postMessage!=='function')return null;
 let id=0,closed=false;const pending=new Map();
 const settle=(n,m,v)=>{const p=pending.get(n);if(!p)return;pending.delete(n);host.clearTimeout(p.timer);p[m](v);};
 const close=()=>{closed=true;for(const n of pending.keys())settle(n,'reject',Error('DRIVE_TRANSFER_CLOSED'));ch.onmessage=null;};host.addEventListener('pagehide',close,{once:true});
 function allowedValue(op,v){return op==='constraints'?validConstraints(v):op==='start'?validGeneration(v):v===null;}
 ch.onmessage=e=>{if(closed||typeof e.data!=='string'||e.data.length>1024)return;let r;try{r=JSON.parse(e.data);}catch{return;}if(r?.nav!==nav||!pending.has(r.id))return;const p=pending.get(r.id);
 if(keys(r,['nav','id','ok','value'])&&r.ok===true&&allowedValue(p.op,r.value))settle(r.id,'resolve',r.value);
 else if(keys(r,['nav','id','ok','error'])&&r.ok===false&&typeof r.error==='string'&&r.error.length<=128)settle(r.id,'reject',Error(r.error));};
 function call(op,args=[]){if(closed||pending.size>=2||id>=Number.MAX_SAFE_INTEGER)return Promise.reject(Error('DRIVE_TRANSFER_DENIED'));const n=++id;return new Promise((resolve,reject)=>{const timer=host.setTimeout(()=>settle(n,'reject',Error('DRIVE_TRANSFER_TIMEOUT')),timeout);pending.set(n,{op,resolve,reject,timer});try{ch.postMessage(JSON.stringify({nav,id:n,op,args}));}catch(e){settle(n,'reject',e);}});}
 return Object.freeze({constraints:()=>call('constraints'),start:(b,o)=>{const args=startArgs(b,o);return args?call('start',args):Promise.reject(Error('DRIVE_TRANSFER_INVALID'));},cancel:g=>Number.isInteger(g)&&g>=0&&g<=2147483647?call('cancel',[g]):Promise.reject(Error('DRIVE_TRANSFER_INVALID')),close});
}
