// A fixed approved release, never a user-supplied Drive ID or file name.
// The existing private gift-role service account and session remain authoritative.
export const APK_PATH='/__bookhaven/download/BookHaven.apk';
export const APK_NAME='BookHaven-5050.apk';
export const APK_VERSION='0.50.5';
export const APK_SIZE=126000425;
export const APK_SHA256='24f78648ad5b54f98d65b1eabe40689d9de9eae457040d53f23701c772a87a6a';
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
// The deployed Workers compatibility runtime can ignore custom TransformStream
// transformers and the Content-Length header. FixedLengthStream enforces the
// actual wire length. Fetch Drive in bounded ranges, validating each segment
// before writing so a transient partial origin response cannot silently corrupt APKs.
const CHUNK_BYTES=4*1024*1024;
const MAX_RETRIES=8;
function fixedOutput(length){
 if(typeof globalThis.FixedLengthStream==='function')return new globalThis.FixedLengthStream(length);
 // Standards-compatible test/local fallback only. Workers use the native primitive.
 let total=0;return new TransformStream({transform(chunk,controller){
  total+=chunk.byteLength;if(total>length)throw Error('Size mismatch');controller.enqueue(chunk);
 },flush(){if(total!==length)throw Error('Size mismatch')}});
}
async function readSegment({endpoint,headers,fetcher,signal,start,end,remaining}){
 const expected=end-start+1,contentRange='bytes '+start+'-'+end+'/'+APK_SIZE;
 for(;;){
  let media;
  try{
   media=await fetcher(endpoint,{headers:{...headers,Accept:MIME,'Accept-Encoding':'identity',Range:'bytes='+start+'-'+end},method:'GET',redirect:'manual',cache:'no-store',signal});
   const type=(media.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase(),encoding=media.headers.get('Content-Encoding'),length=media.headers.get('Content-Length');
   if(media.status!==206||!media.body||![MIME,'application/octet-stream'].includes(type)||encoding&&encoding!=='identity'||media.headers.get('Content-Range')!==contentRange||length!==null&&(!/^\d+$/.test(length)||Number(length)!==expected)){await media.body?.cancel();throw Error('Invalid segment headers')}
   // Bound even a malformed or overlong body to expected+1; never allocate the full APK.
   const out=new Uint8Array(expected),reader=media.body.getReader();let offset=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.byteLength>expected)throw Error('Overlong segment');out.set(value,offset);offset+=value.byteLength}if(offset!==expected)throw Error('Truncated segment');return out}finally{try{await reader.cancel()}catch{}reader.releaseLock()}
  }catch(e){
   if(signal?.aborted||remaining.count<=0)throw e;
   // Total request budget: <=31 segments + 3 metadata/auth + 8 retries < 50.
   remaining.count--;
  }
 }
}
/** Request only after the original Worker has verified a valid session, not a role header from the client.
 * config and authorize are the existing private Worker callbacks, injected from its deployed source. */
export async function serveGiftApk(request,{role,now,release,env,config,authorize,fetcher=globalThis.fetch,allowPreview=false}){
 const u=new URL(request.url);
 if(u.pathname!==APK_PATH)return null;
 const permitted=(role==='gift'&&now>=release)||(role==='preview'&&allowPreview===true);
 if(u.protocol!=='https:'||u.search||!permitted)return reply(null,404);
 if(!['GET','HEAD'].includes(request.method))return reply(null,405,{'Allow':'GET, HEAD'});
 const range=rangeOf(request.headers.get('Range'),APK_SIZE);
 if(range===false)return reply(null,416,{'Content-Range':'bytes */'+APK_SIZE,'Accept-Ranges':'bytes'});
 // Developer preview grants this one pinned APK only; never changes the session role or exposes a gift library API.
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
  if(typeof f.resourceKey==='string'&&GID.test(f.resourceKey))headers['X-Goog-Drive-Resource-Keys']=f.id+'/'+f.resourceKey;
  const endpoint=BASE+'/'+f.id+'?alt=media',remaining={count:MAX_RETRIES};
  const begin=range?range.start:0,last=range?range.end:APK_SIZE-1;
  const nextEnd=start=>Math.min(last,start+CHUNK_BYTES-1);
  const getSegment=(start,end)=>readSegment({endpoint,headers,fetcher,signal:request.signal,start,end,remaining});
  // Validate the first upstream block before sending success headers.
  let cursor=begin,firstEnd=nextEnd(cursor);const first=await getSegment(cursor,firstEnd);
  const outputStream=fixedOutput(len),writer=outputStream.writable.getWriter();
  // A streaming response remains active until it closes; await each write for backpressure.
  void(async()=>{try{
   await writer.write(first);cursor=firstEnd+1;
   while(cursor<=last){const end=nextEnd(cursor),bytes=await getSegment(cursor,end);await writer.write(bytes);cursor=end+1}
   await writer.close();
  }catch(e){try{await writer.abort(e)}catch{}}})();
  return reply(outputStream.readable,range?206:200,output);
 }catch{return reply(null,502)}
}

