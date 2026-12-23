// A fixed approved release, never a user-supplied Drive ID or file name.
// The existing private gift-role service account and session remain authoritative.
export const APK_PATH='/__bookhaven/download/BookHaven.apk';
export const APK_NAME='BookHaven.apk';
export const APK_SIZE=96933986;
export const APK_SHA256='f6758b3a9d3a2e2c049b33186451a86ee6914e5ca86d79cb197100f76bcb49a8';
const MIME='application/vnd.android.package-archive',FOLDER='application/vnd.google-apps.folder';
const BASE='https://www.googleapis.com/drive/v3/files';
const GID=/^[A-Za-z0-9_-]{1,200}$/;
const policy={'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Robots-Tag':'noindex,nofollow,noarchive','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Vary':'Cookie','Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY'};
function reply(body,status,extra={}){return new Response(body,{status,headers:{...policy,...extra}})}
function rangeOf(raw,size){
 if(raw===null)return null;
 const m=/^bytes=(\d{1,15})?-(\d{1,15})?$/.exec(raw);
 if(!m||(!m[1]&&!m[2]))return false;
 let start,end;
 if(m[1]){start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),size-1):size-1}
 else{const n=Number(m[2]);if(!n)return false;start=Math.max(0,size-n);end=size-1}
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)return false;
 return {start,end,length:end-start+1,header:'bytes='+start+'-'+end};
}
function strictStream(stream,length){
 let total=0;
 return stream.pipeThrough(new TransformStream({transform(chunk,controller){
  total+=chunk.byteLength;if(total>length)throw Error('Size mismatch');controller.enqueue(chunk);
 },flush(){if(total!==length)throw Error('Size mismatch')}}));
}
/** Request only after the original Worker has verified a valid session, not a role header from the client.
 * config and authorize are the existing private Worker callbacks, injected from its deployed source. */
export async function serveGiftApk(request,{role,now,release,env,config,authorize,fetcher=globalThis.fetch}){
 const u=new URL(request.url);
 if(u.pathname!==APK_PATH)return null;
 if(u.protocol!=='https:'||u.search||role!=='gift'||now<release)return reply(null,404);
 if(!['GET','HEAD'].includes(request.method))return reply(null,405,{'Allow':'GET, HEAD'});
 const range=rangeOf(request.headers.get('Range'),APK_SIZE);
 if(range===false)return reply(null,416,{'Content-Range':'bytes */'+APK_SIZE,'Accept-Ranges':'bytes'});
 const c=config(env,'gift');if(!c||!GID.test(c.folder))return reply(null,404);
 try{
  const token=await authorize(c,fetcher,now,request.signal);
  const headers={Authorization:'Bearer '+token,Accept:'application/json'};
  const read=async(endpoint,params)=>{const url=new URL(endpoint);url.search=new URLSearchParams(params);const r=await fetcher(url.toString(),{headers,method:'GET',redirect:'manual',cache:'no-store',signal:request.signal});if(!r.ok){await r.body?.cancel();throw Error()}return r.json()};
  const root=await read(BASE+'/'+c.folder,{fields:'id,name,mimeType,trashed'});
  if(root.id!==c.folder||root.trashed!==false||root.mimeType!==FOLDER||typeof root.name!=='string'||root.name.trim().toLowerCase()!=='massiel')return reply(null,404);
  const result=await read(BASE,{q:"'"+c.folder+"' in parents and trashed = false and name = '"+APK_NAME+"' and mimeType = '"+MIME+"'",spaces:'drive',pageSize:'2',fields:'nextPageToken,incompleteSearch,files(id,name,mimeType,parents,trashed,size,sha256Checksum,resourceKey,capabilities(canDownload))'});
  if(result.incompleteSearch||result.nextPageToken||!Array.isArray(result.files)||result.files.length!==1)return reply(null,404);
  const f=result.files[0];
  if(!f||!GID.test(f.id||'')||f.name!==APK_NAME||f.mimeType!==MIME||f.trashed!==false||!Array.isArray(f.parents)||f.parents.length!==1||f.parents[0]!==c.folder||Number(f.size)!==APK_SIZE||String(f.sha256Checksum).toLowerCase()!==APK_SHA256||f.capabilities?.canDownload!==true)return reply(null,404);
  const len=range?range.length:APK_SIZE;
  const output={'Content-Type':MIME,'Content-Disposition':'attachment; filename="BookHaven.apk"','Content-Length':String(len),'Accept-Ranges':'bytes'};
  if(range)output['Content-Range']='bytes '+range.start+'-'+range.end+'/'+APK_SIZE;
  if(request.method==='HEAD')return reply(null,range?206:200,output);
  headers.Accept=MIME;headers['Accept-Encoding']='identity';if(range)headers.Range=range.header;
  if(typeof f.resourceKey==='string'&&GID.test(f.resourceKey))headers['X-Goog-Drive-Resource-Keys']=f.id+'/'+f.resourceKey;
  const media=await fetcher(BASE+'/'+f.id+'?alt=media',{headers,method:'GET',redirect:'manual',cache:'no-store',signal:request.signal});
  const kind=(media.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase(),encoding=media.headers.get('Content-Encoding'),length=media.headers.get('Content-Length');
  if(media.status!==(range?206:200)||!media.body||![MIME,'application/octet-stream'].includes(kind)||encoding&&encoding!=='identity'||length!==null&&(!/^\d+$/.test(length)||Number(length)!==len)||range&&media.headers.get('Content-Range')!==output['Content-Range']){
   await media.body?.cancel();return reply(null,502);
  }
  // Only stream, never buffer the 97 MB APK into Worker memory.
  return reply(strictStream(media.body,len),range?206:200,output);
 }catch{return reply(null,502)}
}
