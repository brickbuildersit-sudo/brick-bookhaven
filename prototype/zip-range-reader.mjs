import {verifyZipOutput} from './zip-preflight-r49.mjs';
export const ZIP_RANGE_MAX=4*1024*1024;
const corrupt=()=>Error('Archivo ZIP inválido o incoherente.');
const cancellation=signal=>{if(signal?.aborted)throw signal.reason||Error('Importación cancelada.');};
const view=bytes=>{const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);return {u16:i=>d.getUint16(i,true),u32:i=>d.getUint32(i,true)};};
export function blobZipSource(blob){
 if(!(blob instanceof Blob))throw Error('Origen ZIP inválido.');
 return Object.freeze({size:blob.size,read:async(offset,length)=>new Uint8Array(await blob.slice(offset,offset+length).arrayBuffer())});
}
function boundedReader(source,signal){
 if(!Number.isSafeInteger(source.size)||source.size<22||typeof source.read!=='function')throw corrupt();
 return async(offset,length)=>{
  cancellation(signal);
  if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<0||length>ZIP_RANGE_MAX||offset+length>source.size)throw corrupt();
  const bytes=await source.read(offset,length,{signal});cancellation(signal);
  if(!(bytes instanceof Uint8Array)||bytes.length!==length)throw corrupt();
  return bytes;
 };
}
async function directory(size,read,maxEntries){
 const start=Math.max(0,size-65557),tail=await read(start,size-start),{u16,u32}=view(tail);
 let end=-1;
 for(let i=tail.length-22;i>=0;i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===tail.length){end=i;break;}
 if(end<0||u16(end+4)||u16(end+6))throw corrupt();
 const count=u16(end+10),length=u32(end+12),offset=u32(end+16),limit=start+end;
 if(!count||count>maxEntries||u16(end+8)!==count||offset+length!==limit)throw corrupt();
 return {count,offset,limit,tail,tailStart:start};
}
function centralFields(header){
 const {u16,u32}=view(header);
 if(u32(0)!==0x02014b50||u16(34))throw corrupt();
 const e={flags:u16(8),method:u16(10),crc:u32(16),compressed:u32(20),expanded:u32(24),nameLength:u16(28),extra:u16(30),comment:u16(32),local:u32(42)};
 if(e.flags&(1|64|8192)){const error=corrupt();error.code='ZIP_PROTECTED';throw error;}
 if(![0,8].includes(e.method)||!e.nameLength||e.nameLength>2048)throw corrupt();
 if(e.compressed===0xffffffff||e.expanded===0xffffffff||e.method===0&&e.compressed!==e.expanded||e.method===8&&e.expanded>e.compressed*1032)throw corrupt();
 return e;
}
function localHeaderEnd(e,limit){
 const end=e.local+30+e.nameLength;if(end>limit)throw corrupt();return end;
}
function localStart(e,name,limit,header){
 const h=header.subarray(0,30),{u16,u32}=view(h);
 if(u32(0)!==0x04034b50||u16(6)!==e.flags||u16(8)!==e.method||u16(26)!==e.nameLength)throw corrupt();
 const start=e.local+30+e.nameLength+u16(28);
 if(start+e.compressed>limit)throw corrupt();
 const localName=header.subarray(30);
 if(localName.some((v,i)=>v!==name[i]))throw corrupt();
 if(!(e.flags&8)&&(u32(14)!==e.crc||u32(18)!==e.compressed||u32(22)!==e.expanded))throw corrupt();
 return start;
}
function windowSlice(offset,length,base,bytes){return offset>=base&&offset+length<=base+bytes.length?bytes.subarray(offset-base,offset-base+length):null;}
function centralReader(dir,read,signal){
 let base=dir.tailStart,bytes=dir.tail;
 return async(offset,length)=>{
  cancellation(signal);if(offset<dir.offset||offset+length>dir.limit)throw corrupt();
  const hit=windowSlice(offset,length,base,bytes);if(hit)return hit;
  base=offset;bytes=await read(base,Math.min(ZIP_RANGE_MAX,dir.limit-base));return bytes.subarray(0,length);
 };
}
async function centralEntries(dir,read,decodeName,signal){
 const entries=[],seen=new Set(),central=centralReader(dir,read,signal);let cursor=dir.offset;
 for(let i=0;i<dir.count;i++){
  if(cursor+46>dir.limit)throw corrupt();
  const e=centralFields(await central(cursor,46)),end=cursor+46+e.nameLength+e.extra+e.comment;
  if(end>dir.limit)throw corrupt();
  const nameBytes=Uint8Array.from(await central(cursor+46,e.nameLength)),name=decodeName(nameBytes,!(e.flags&2048));
  if(seen.has(name))throw corrupt();seen.add(name);
  entries.push({...e,name,nameBytes});cursor=end;
 }
 if(cursor!==dir.limit)throw corrupt();return entries;
}
function localGroup(entries,index,limit){
 const start=entries[index].local;let end=localHeaderEnd(entries[index],limit),next=index+1;
 while(next<entries.length){const e=entries[next],bound=localHeaderEnd(e,limit);if(e.local>end+4096||Math.max(end,bound)-start>65536)break;end=Math.max(end,bound);next++;}
 return {start,end,next};
}
async function validateLocalHeaders(entries,dir,read,signal){
 const sorted=[...entries].sort((a,b)=>a.local-b.local);let previousEnd=0;
 for(let i=0;i<sorted.length;){
  cancellation(signal);const {start,end,next}=localGroup(sorted,i,dir.offset),bytes=windowSlice(start,end-start,dir.tailStart,dir.tail)||await read(start,end-start);
  for(;i<next;i++){
   const e=sorted[i],header=bytes.subarray(e.local-start,localHeaderEnd(e,dir.offset)-start);
   if(e.local<previousEnd)throw corrupt();e.start=localStart(e,e.nameBytes,dir.offset,header);previousEnd=e.start+e.compressed;
  }
 }
}
function localBounds(entries,dir){
 const sorted=[...entries].sort((a,b)=>a.local-b.local),bounds=new Map();
 for(let i=0;i<sorted.length;i++){
  const entry=sorted[i],limit=sorted[i+1]?.local??dir.offset;
  if(localHeaderEnd(entry,limit)+entry.compressed>limit)throw corrupt();
  bounds.set(entry.local,limit);
 }
 return bounds;
}
async function readCentral(dir,read,decodeName,signal,deferHeaders){
 const entries=await centralEntries(dir,read,decodeName,signal);
 const bounds=deferHeaders?localBounds(entries,dir):null;
 if(!bounds)await validateLocalHeaders(entries,dir,read,signal);cancellation(signal);
 const headers=new Map(),publicEntries=entries.map(({nameBytes,...e})=>{
  const entry=Object.freeze(e);if(bounds)headers.set(entry,{nameBytes,limit:bounds.get(e.local)});return entry;
 });
 return {entries:publicEntries,headers};
}
async function proveLocalEntry(e,headers,read,dir){
 const pending=headers.get(e);if(!pending)return e;
 const length=30+e.nameLength,raw=windowSlice(e.local,length,dir.tailStart,dir.tail)||await read(e.local,length);
 return {...e,start:localStart(e,pending.nameBytes,pending.limit,raw)};
}
/** For a deferred header, one bounded window can prove both local header and
 * payload; never retain it past this entry or cross the next local record. */
async function deferredEntryScope(e,headers,read,dir,signal){
 const pending=headers.get(e);
 if(!pending)return {proven:e,read};
 const headerLength=30+e.nameLength;
 const length=Math.min(pending.limit-e.local,headerLength+65535+e.compressed);
 if(length>ZIP_RANGE_MAX)return {proven:await proveLocalEntry(e,headers,read,dir),read};
 const raw=await read(e.local,length);cancellation(signal);
 const start=localStart(e,pending.nameBytes,pending.limit,raw.subarray(0,headerLength));
 const proven={...e,start};
 if(start+e.compressed>e.local+raw.length)throw corrupt();
 return {proven,read:async(offset,count)=>{
  cancellation(signal);const chunk=windowSlice(offset,count,e.local,raw);
  if(!chunk||offset<start||offset+count>start+e.compressed)throw corrupt();
  return chunk;
 }};
}
async function copyStored(e,read,output){
 for(let at=0;at<e.compressed;at+=ZIP_RANGE_MAX){
  const chunk=await read(e.start+at,Math.min(ZIP_RANGE_MAX,e.compressed-at));output.set(chunk,at);
 }
}
async function inflateEntry(e,read,output,Inflate){
 let at=0,done=false;
 const inflater=new Inflate((chunk,last)=>{
  if(at+chunk.length>output.length||done)throw corrupt();
  output.set(chunk,at);at+=chunk.length;done=last;
 });
 for(let offset=0;offset<e.compressed;offset+=ZIP_RANGE_MAX){
  const chunk=await read(e.start+offset,Math.min(ZIP_RANGE_MAX,e.compressed-offset));
  // Feed small input batches; a hostile DEFLATE stream cannot produce a
  // whole archive's expanded output in one synchronous callback.
  for(let i=0;i<chunk.length;i+=4096){
   const end=Math.min(i+4096,chunk.length);inflater.push(chunk.subarray(i,end),offset+end===e.compressed);
  }
 }
 if(!done||at!==output.length)throw corrupt();
}
export async function openZipRanges(source,{Inflate,decodeName,signal,maxEntries=1600,maxEntryBytes=22*1024*1024,deferHeaders=false,fuseAdmission=false}){
 if(deferHeaders&&fuseAdmission)throw corrupt();
 const read=boundedReader(source,signal),dir=await directory(source.size,read,maxEntries),{entries,headers}=await readCentral(dir,read,decodeName,signal,deferHeaders||fuseAdmission),owned=new Set(entries);
 // Fresh admission proves each selected local header alongside its CRC-checked
 // payload. Unselected headers still must be proved before publishing an index.
 // Retain only offsets, never payload bytes or authority.
 const admitted=fuseAdmission?new Map():null;
 let busy=false,admissionFinished=false;
 async function readEntry(e,{signal:pageSignal}={}){
  cancellation(signal);cancellation(pageSignal);
  const scoped=pageSignal?boundedReader(source,pageSignal):read;
  if(busy||!owned.has(e)||!e.expanded||e.expanded>maxEntryBytes)throw corrupt();
  busy=true;
  try{
   const entry=await deferredEntryScope(e,headers,scoped,dir,pageSignal||signal),output=new Uint8Array(e.expanded);
   if(e.method===0)await copyStored(entry.proven,entry.read,output);else await inflateEntry(entry.proven,entry.read,output,Inflate);
   cancellation(signal);cancellation(pageSignal);verifyZipOutput(output,e);if(admitted&&!admissionFinished)admitted.set(e,entry.proven.start);return output;
  }finally{busy=false;}
 }
 async function finishAdmission(required){
  cancellation(signal);
  if(!admitted||admissionFinished||busy||!Array.isArray(required)||!required.length||new Set(required).size!==required.length||
    required.some(e=>!owned.has(e)||!admitted.has(e)))throw corrupt();
  admissionFinished=true;busy=true;
  try{
   for(const e of entries){
    cancellation(signal);
    if(!admitted.has(e))admitted.set(e,(await proveLocalEntry(e,headers,read,dir)).start);
   }
   cancellation(signal);
   return Object.freeze(entries.map(e=>Object.freeze({...e,start:admitted.get(e)})));
  }finally{busy=false;}
 }
 return Object.freeze({entries:Object.freeze(entries),readEntry,...(admitted?{finishAdmission}:{})});
}
