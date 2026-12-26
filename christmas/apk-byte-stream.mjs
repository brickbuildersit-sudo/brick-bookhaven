// Shared transport only. No authority, folders, role lookup, or Drive IDs here.
const MIME='application/vnd.android.package-archive';
export function rangeOf(raw,size){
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
export const CHUNK_BYTES=4*1024*1024;
export const MAX_RETRIES=8;
export function fixedOutput(length){
 if(typeof globalThis.FixedLengthStream==='function')return new globalThis.FixedLengthStream(length);
 // Standards-compatible test/local fallback only. Workers use the native primitive.
 let total=0;return new TransformStream({transform(chunk,controller){
  total+=chunk.byteLength;if(total>length)throw Error('Size mismatch');controller.enqueue(chunk);
 },flush(){if(total!==length)throw Error('Size mismatch')}});
}
function validSegmentHeaders(media,contentRange,expected){
 const type=(media.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase(),encoding=media.headers.get('Content-Encoding'),length=media.headers.get('Content-Length');
 return media.status===206&&media.body&&[MIME,'application/octet-stream'].includes(type)&&(!encoding||encoding==='identity')&&media.headers.get('Content-Range')===contentRange&&(length===null||(/^\d+$/.test(length)&&Number(length)===expected));
}
async function readSegmentBody(media,expected){
 // Bound even a malformed or overlong body to expected+1; never allocate the full APK.
 const out=new Uint8Array(expected),reader=media.body.getReader();let offset=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.byteLength>expected)throw Error('Overlong segment');out.set(value,offset);offset+=value.byteLength}if(offset!==expected)throw Error('Truncated segment');return out}finally{try{await reader.cancel()}catch{}reader.releaseLock()}
}
export async function readSegment({endpoint,headers,fetcher,signal,start,end,remaining,artifactSize}){
 const expected=end-start+1,contentRange='bytes '+start+'-'+end+'/'+artifactSize;
 for(;;){
  try{
   const media=await fetcher(endpoint,{headers:{...headers,Accept:MIME,'Accept-Encoding':'identity',Range:'bytes='+start+'-'+end},method:'GET',redirect:'manual',cache:'no-store',signal});
   if(!validSegmentHeaders(media,contentRange,expected)){await media.body?.cancel();throw Error('Invalid segment headers')}
   return await readSegmentBody(media,expected);
  }catch(e){
   if(signal?.aborted||remaining.count<=0)throw e;
   // Total request budget: <=31 segments + 3 metadata/auth + 8 retries < 50.
   remaining.count--;
  }
 }
}
