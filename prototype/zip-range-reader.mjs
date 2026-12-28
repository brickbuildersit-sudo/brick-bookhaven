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
 return {count,offset,limit};
}
function centralFields(header){
 const {u16,u32}=view(header);
 if(u32(0)!==0x02014b50||u16(34))throw corrupt();
 const e={flags:u16(8),method:u16(10),crc:u32(16),compressed:u32(20),expanded:u32(24),nameLength:u16(28),extra:u16(30),comment:u16(32),local:u32(42)};
 if(e.flags&(1|64|8192)||![0,8].includes(e.method)||!e.nameLength||e.nameLength>2048)throw corrupt();
 if(e.compressed===0xffffffff||e.expanded===0xffffffff||e.method===0&&e.compressed!==e.expanded||e.method===8&&e.expanded>e.compressed*1032)throw corrupt();
 return e;
}
async function localStart(e,name,limit,read){
 if(e.local+30>limit)throw corrupt();
 const h=await read(e.local,30),{u16,u32}=view(h);
 if(u32(0)!==0x04034b50||u16(6)!==e.flags||u16(8)!==e.method||u16(26)!==e.nameLength)throw corrupt();
 const start=e.local+30+e.nameLength+u16(28);
 if(start+e.compressed>limit)throw corrupt();
 const localName=await read(e.local+30,e.nameLength);
 if(localName.some((v,i)=>v!==name[i]))throw corrupt();
 if(!(e.flags&8)&&(u32(14)!==e.crc||u32(18)!==e.compressed||u32(22)!==e.expanded))throw corrupt();
 return start;
}
async function readCentral(dir,read,decodeName){
 const entries=[],ranges=[],seen=new Set();let cursor=dir.offset;
 for(let i=0;i<dir.count;i++){
  if(cursor+46>dir.limit)throw corrupt();
  const e=centralFields(await read(cursor,46)),end=cursor+46+e.nameLength+e.extra+e.comment;
  if(end>dir.limit)throw corrupt();
  const nameBytes=await read(cursor+46,e.nameLength),name=decodeName(nameBytes,!(e.flags&2048));
  if(seen.has(name))throw corrupt();seen.add(name);
  const start=await localStart(e,nameBytes,dir.offset,read);
  ranges.push([e.local,start+e.compressed]);entries.push(Object.freeze({...e,name,start}));cursor=end;
 }
 if(cursor!==dir.limit)throw corrupt();
 ranges.sort((a,b)=>a[0]-b[0]);for(let i=1;i<ranges.length;i++)if(ranges[i][0]<ranges[i-1][1])throw corrupt();
 return entries;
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
export async function openZipRanges(source,{Inflate,decodeName,signal,maxEntries=1600,maxEntryBytes=22*1024*1024}){
 const read=boundedReader(source,signal),dir=await directory(source.size,read,maxEntries),entries=await readCentral(dir,read,decodeName),owned=new Set(entries);
 let busy=false;
 async function readEntry(e,{signal:pageSignal}={}){
  cancellation(signal);cancellation(pageSignal);
  const scoped=pageSignal?boundedReader(source,pageSignal):read;
  if(busy||!owned.has(e)||!e.expanded||e.expanded>maxEntryBytes)throw corrupt();
  busy=true;
  try{
   const output=new Uint8Array(e.expanded);
   if(e.method===0)await copyStored(e,scoped,output);else await inflateEntry(e,scoped,output,Inflate);
   cancellation(signal);cancellation(pageSignal);verifyZipOutput(output,e);return output;
  }finally{busy=false;}
 }
 return Object.freeze({entries:Object.freeze(entries),readEntry});
}
