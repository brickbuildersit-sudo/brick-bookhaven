// Shared metadata and byte transport for one already-authorized, pinned APK.
// The calling route still owns role, folder, release and response policy.
import {fixedOutput,readSegment,CHUNK_BYTES,MAX_RETRIES} from './apk-byte-stream.mjs';
const MIME='application/vnd.android.package-archive',FOLDER='application/vnd.google-apps.folder';
const BASE='https://www.googleapis.com/drive/v3/files';
export const GID=/^[A-Za-z0-9_-]{1,200}$/;
function matchesRoot(root,folder,expectedName){
 return root.id===folder&&root.trashed===false&&root.mimeType===FOLDER&&typeof root.name==='string'&&root.name.trim().toLowerCase()===expectedName;
}
function singleFile(result){
 return !result.incompleteSearch&&!result.nextPageToken&&Array.isArray(result.files)&&result.files.length===1?result.files[0]:null;
}
function matchesFile(f,folder,artifact){
 return f&&GID.test(f.id||'')&&f.name===artifact.name&&f.mimeType===MIME&&f.trashed===false&&Array.isArray(f.parents)&&f.parents.length===1&&f.parents[0]===folder&&Number(f.size)===artifact.size&&String(f.sha256Checksum).toLowerCase()===artifact.sha256&&f.capabilities?.canDownload===true;
}
function metadataReader({fetcher,headers,signal}){
 return async(endpoint,params)=>{
  const url=new URL(endpoint);url.search=new URLSearchParams(params);
  const r=await fetcher(url.toString(),{headers,method:'GET',redirect:'manual',cache:'no-store',signal});
  if(!r.ok){await r.body?.cancel();throw Error()}
  return r.json();
 };
}
async function findArtifact(read,folder,expectedName,artifact){
 const root=await read(BASE+'/'+folder,{fields:'id,name,mimeType,trashed'});
 if(!matchesRoot(root,folder,expectedName))return null;
 const result=await read(BASE,{q:"'"+folder+"' in parents and trashed = false and name = '"+artifact.name+"' and mimeType = '"+MIME+"'",spaces:'drive',pageSize:'2',fields:'nextPageToken,incompleteSearch,files(id,name,mimeType,parents,trashed,size,sha256Checksum,resourceKey,capabilities(canDownload))'});
 const file=singleFile(result);return matchesFile(file,folder,artifact)?file:null;
}
function outputHeaders(range,size){
 const output={'Content-Type':MIME,'Content-Disposition':'attachment; filename="BookHaven.apk"','Content-Length':String(range?range.length:size),'Accept-Ranges':'bytes'};
 if(range)output['Content-Range']='bytes '+range.start+'-'+range.end+'/'+size;
 return output;
}
async function streamArtifact({file,headers,range,size,fetcher,signal}){
 if(typeof file.resourceKey==='string'&&GID.test(file.resourceKey))headers['X-Goog-Drive-Resource-Keys']=file.id+'/'+file.resourceKey;
 const endpoint=BASE+'/'+file.id+'?alt=media',remaining={count:MAX_RETRIES};
 const begin=range?range.start:0,last=range?range.end:size-1;
 const nextEnd=start=>Math.min(last,start+CHUNK_BYTES-1);
 const getSegment=(start,end)=>readSegment({endpoint,headers,fetcher,signal,start,end,remaining,artifactSize:size});
 // First block must be validated before success headers; later writes retain backpressure.
 let cursor=begin,firstEnd=nextEnd(cursor);const first=await getSegment(cursor,firstEnd);
 const outputStream=fixedOutput(range?range.length:size),writer=outputStream.writable.getWriter();
 void(async()=>{try{
   await writer.write(first);cursor=firstEnd+1;
   while(cursor<=last){const end=nextEnd(cursor),bytes=await getSegment(cursor,end);await writer.write(bytes);cursor=end+1}
   await writer.close();
 }catch(e){try{await writer.abort(e)}catch{}}})();
 return outputStream.readable;
}
export async function servePinnedArtifact(request,{c,expectedName,artifact,range,now,authorize,fetcher,reply}){
 try{
  const token=await authorize(c,fetcher,now,request.signal);
  const headers={Authorization:'Bearer '+token,Accept:'application/json'};
  const read=metadataReader({fetcher,headers,signal:request.signal});
  const file=await findArtifact(read,c.folder,expectedName,artifact);
  if(!file)return reply(null,404);
  const output=outputHeaders(range,artifact.size),status=range?206:200;
  if(request.method==='HEAD')return reply(null,status,output);
  const body=await streamArtifact({file,headers,range,size:artifact.size,fetcher,signal:request.signal});
  return reply(body,status,output);
 }catch{return reply(null,502)}
}
