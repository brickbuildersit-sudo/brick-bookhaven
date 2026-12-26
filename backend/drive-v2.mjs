/** Isolated v2 handler. Existing host session/release checks remain authoritative.
 * provider operations must enforce scope and ancestry on EVERY request.
 */
const MiB=1024*1024, RANGE=4*MiB, PAGE=50;
const caps={pdf:64*MiB,epub:25*MiB,cbz:120*MiB,cbr:120*MiB,txt:1_000_000};
const mimes={pdf:['application/pdf'],epub:['application/epub+zip'],cbz:['application/vnd.comicbook+zip','application/zip','application/x-zip-compressed','application/x-cbz'],cbr:['application/vnd.comicbook-rar','application/x-cbr','application/vnd.rar','application/x-rar-compressed'],txt:['text/plain']};
const canonical={pdf:'application/pdf',epub:'application/epub+zip',cbz:'application/vnd.comicbook+zip',cbr:'application/vnd.comicbook-rar',txt:'text/plain'};
const enc=new TextEncoder(),dec=new TextDecoder(),safeId=/^[A-Za-z0-9_-]{1,512}$/;
const b64=a=>btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
const failure=(status)=>new Response(JSON.stringify({error:status===401?'SESSION_REQUIRED':status===416?'INVALID_RANGE':status===409?'VERSION_CHANGED':'UNAVAILABLE'}),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const json=o=>new Response(JSON.stringify(o),{headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
function format(entry){const f=String(entry.name||'').match(/\.([^.]+)$/)?.[1]?.toLowerCase();const type=String(entry.mimeType||'').toLowerCase().split(';')[0];return f&&mimes[f]?.includes(type)?f:(f&&caps[f]&&type==='application/octet-stream'?f:null);}
function version(x){const s=String(x||'');return /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z(?:\.v[0-9]{1,20})?$/.test(s)&&Number.isFinite(Date.parse(s.split('.v')[0]))?s:null;}
const title=s=>String(s||'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,160);
function range(value,size){const m=/^bytes=(\d+)-(\d+)$/.exec(value||'');if(!m)return null;const a=+m[1],b=+m[2];if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<a||b>=size||b-a+1>RANGE)return null;return [a,b];}
function validUpstreamRange(up,exact,expected){
 if(up.status!==206||up.headers.get('Content-Range')!==exact||!up.body)return false;
 const encoding=up.headers.get('Content-Encoding'),length=up.headers.get('Content-Length');
 if(encoding&&encoding.toLowerCase()!=='identity')return false;
 return length===null||(/^\d+$/.test(length)&&Number(length)===expected);
}
export async function createDriveV2({authorize,provider,secret,clock=Date.now}){
 if(typeof authorize!=='function'||!provider||!(secret instanceof Uint8Array)||secret.byteLength<32)throw Error('Host auth, scoped provider and >=32-byte server-only existing secret required');
 // HKDF separates encryption and deterministic-nonce key; identical handles
 // deliberately stable within same scope, while distinct plaintexts get distinct IVs.
 const material=await crypto.subtle.importKey('raw',secret,'HKDF',false,['deriveKey']);
 const derive=(info,algorithm,usages)=>crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode('bookhaven-drive-v2'),info:enc.encode(info)},material,algorithm,false,usages);
 const aes=await derive('opaque handles',{name:'AES-GCM',length:256},['encrypt','decrypt']);
 const ivKey=await derive('opaque handle nonce',{name:'HMAC',hash:'SHA-256',length:256},['sign']);
 async function issue(payload,stable=false){const bytes=enc.encode(JSON.stringify(payload));const iv=stable?new Uint8Array(await crypto.subtle.sign('HMAC',ivKey,bytes)).slice(0,12):crypto.getRandomValues(new Uint8Array(12));const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},aes,bytes));const all=new Uint8Array(iv.length+cipher.length);all.set(iv);all.set(cipher,iv.length);return b64(all);}
 async function open(token,scope,kind,max=512){if(typeof token!=='string'||token.length>max||!/^[A-Za-z0-9_-]+$/.test(token))throw Error('invalid token');const bytes=un64(token);const payload=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},aes,bytes.slice(12))));if(payload.scope!==scope.key||payload.kind!==kind||typeof payload.id!=='string'||payload.id.length>128)throw Error('wrong scope');return payload;}
 return async function handle(request,env,ctx){
  const url=new URL(request.url),root='/__bookhaven/v2/';
  if(!url.pathname.startsWith(root))return null;
  if(url.protocol!=='https:'||request.method!=='GET')return failure(405);
  try{
   const scope=await authorize(request,env,ctx); // null unless existing session role AND release allow library
   if(!scope||typeof scope.key!=='string'||scope.key.length>128||typeof scope.root!=='string'||scope.root.length>128)return failure(401);
   if(url.pathname===root+'catalog'){
    if([...url.searchParams.keys()].some(k=>!['folder','cursor'].includes(k))||url.searchParams.getAll('folder').length>1||url.searchParams.getAll('cursor').length>1)return failure(400);
    const folderToken=url.searchParams.get('folder'),cursor=url.searchParams.get('cursor');
    const id=folderToken?(await open(folderToken,scope,'folder')).id:scope.root;
    if(!(await provider.within(scope,id,{folder:true})))return failure(404);
    let pageToken;
    if(cursor){const p=await open(cursor,scope,'cursor',4096);if(p.id!==id||!Number.isFinite(p.exp)||p.exp<clock()||typeof p.pageToken!=='string'||p.pageToken.length>1800)return failure(400);pageToken=p.pageToken;}
    const result=await provider.list(scope,id,{pageToken,pageSize:PAGE});
    if(!Array.isArray(result.entries)||result.entries.length>PAGE)return failure(502);
    const folders=[],books=[];
    for(const entry of result.entries){
     if(typeof entry.id!=='string'||entry.id.length>128||!title(entry.name))continue;
     if(entry.mimeType==='application/vnd.google-apps.folder'){folders.push({id:await issue({scope:scope.key,kind:'folder',id:entry.id},true),title:title(entry.name)});continue;}
     const f=format(entry),size=Number(entry.size),modifiedTime=version(entry.modifiedTime);
     if(!f||!Number.isSafeInteger(size)||size<=0||!modifiedTime)continue;
     books.push({id:await issue({scope:scope.key,kind:'file',id:entry.id},true),title:title(entry.name),format:f,size,modifiedTime,theme:'',importable:size<=caps[f],...(f==='pdf'&&typeof entry.legacyId==='string'&&/^[a-f0-9]{40}$/.test(entry.legacyId)?{legacyId:entry.legacyId}:{})});
    }
    let nextCursor=null;if(result.nextPageToken){if(typeof result.nextPageToken!=='string'||result.nextPageToken.length>1800||result.nextPageToken===pageToken)return failure(502);nextCursor=await issue({scope:scope.key,kind:'cursor',id,exp:clock()+15*60_000,pageToken:result.nextPageToken});}
    return json({folders,books,nextCursor});
   }
   const match=new RegExp('^'+root+'file/([A-Za-z0-9_-]{1,512})$').exec(url.pathname);
   if(!match)return failure(404);
   if(url.searchParams.getAll('version').length!==1||[...url.searchParams.keys()].some(k=>k!=='version'))return failure(400);
   const id=(await open(match[1],scope,'file')).id;
   if(!(await provider.within(scope,id,{folder:false})))return failure(404);
   const entry=await provider.stat(scope,id),f=format(entry),size=Number(entry.size),v=version(entry.modifiedTime);
   if(!v||v!==url.searchParams.get('version'))return failure(409);
   if(!f||!Number.isSafeInteger(size)||size<=0||size>caps[f])return failure(415);
   const r=range(request.headers.get('Range'),size);if(!r)return failure(416);
   const [a,b]=r,up=await provider.readRange(scope,id,{start:a,end:b,version:v});
   const exact='bytes '+a+'-'+b+'/'+size,expected=b-a+1;
   if(!validUpstreamRange(up,exact,expected)){await up.body?.cancel();return failure(502);}
   const type=(up.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase();
   if(!mimes[f].includes(type)&&type!=='application/octet-stream'){await up.body.cancel();return failure(502);}
   const bytes=new Uint8Array(expected),reader=up.body.getReader();let read=0;
   try{while(true){const {done,value}=await reader.read();if(done)break;if(read+value.length>expected){await reader.cancel();return failure(502);}bytes.set(value,read);read+=value.length;}}finally{reader.releaseLock();}
   if(read!==expected)return failure(502);
   // A provider must use an immutable generation/conditional range or verify
   // the source immediately after read. Never concatenate changed versions.
   const post=await provider.stat(scope,id);if(version(post.modifiedTime)!==v||Number(post.size)!==size||!(await provider.within(scope,id,{folder:false})))return failure(409);
   return new Response(bytes,{status:206,headers:{'Content-Type':canonical[f],'Content-Range':exact,'Content-Length':String(expected),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes'}});
  }catch{return failure(404);}
 };
}
