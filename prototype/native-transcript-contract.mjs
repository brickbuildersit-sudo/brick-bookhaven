const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
const MAX=64*1024*1024,WINDOW=4*1024*1024,CHUNK=11000;
const require=(ok,m)=>{if(!ok)throw Error(m)};
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const check=signal=>{if(signal?.aborted)throw signal.reason||Error('Cancelled')};
const bytes=s=>new TextEncoder().encode(s);
const digest=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
function base64(b){let out='';for(const x of b)out+=String.fromCharCode(x);return btoa(out)}
function unbase64(s){const raw=atob(s),b=new Uint8Array(raw.length);for(let i=0;i<b.length;i++)b[i]=raw.charCodeAt(i);return b;}
const sameSource=(a,b)=>a&&b&&['entry','incarnation','media','sha','size'].every(k=>a[k]===b[k]);
const sameOwner=(a,b)=>sameSource(a,b)&&a.revision===b.revision;
const args=(request,o)=>[request,o.revision,o.entry,o.incarnation,o.media];
function validOwner(o){return o&&['entry','incarnation','media'].every(k=>UUID.test(o[k]))&&HASH.test(o.sha)&&int(o.size,8,MAX)&&int(o.revision,0,Number.MAX_SAFE_INTEGER);}

export {UUID,HASH,MAX,WINDOW,CHUNK,require,int,pause,check,bytes,digest,base64,unbase64,sameSource,sameOwner,args,validOwner};
