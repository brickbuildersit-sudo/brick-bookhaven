// Validate common ZIP records before invoking the existing bounded fflate parser.
// No ZIP64/multidisk/encryption; verify single central directory and local ranges.
function zipDirectory(bytes,u16,u32,maxEntries){
 const len=bytes.length;
 let e=-1;for(let p=len-22;p>=Math.max(0,len-65557);p--)if(u32(p)===0x06054b50&&p+22+u16(p+20)===len){e=p;break}
 if(e<0||u16(e+4)||u16(e+6))throw Error('ZIP segmentado o incompleto.');
 const n=u16(e+10),size=u32(e+12),offset=u32(e+16);
 if(!n||n>maxEntries||u16(e+8)!==n||offset+size!==e)throw Error('Directorio ZIP inválido.');
 return {e,n,offset};
}
function zipCentralEntry(p,e,offset,u16,u32){
  if(p+46>e||u32(p)!==0x02014b50)throw Error('Entrada ZIP inválida.');
  const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),compressed=u32(p+20),expanded=u32(p+24),nl=u16(p+28),extra=u16(p+30),comment=u16(p+32),local=u32(p+42);
  const end=p+46+nl+extra+comment;
  if((flags&(1|64|8192))||![0,8].includes(method)||!nl||nl>2048||end>e||u16(p+34)||local+30>offset)throw Error('Entrada ZIP no compatible.');
  if(compressed===0xffffffff||expanded===0xffffffff||(method===0&&compressed!==expanded))throw Error('Entrada ZIP no compatible.');
 return {flags,method,crc,compressed,expanded,nl,local,end};
}
function validateLocalEntry(bytes,p,offset,{flags,method,crc,compressed,expanded,nl,local},u16,u32){
  if(u32(local)!==0x04034b50||u16(local+6)!==flags||u16(local+8)!==method||u16(local+26)!==nl)throw Error('Cabecera local ZIP inconsistente.');
  const start=local+30+nl+u16(local+28);
  if(start+compressed>offset)throw Error('Datos ZIP fuera de rango.');
  for(let j=0;j<nl;j++)if(bytes[local+30+j]!==bytes[p+46+j])throw Error('Nombres ZIP inconsistentes.');
  if(!(flags&8)){
   if(u32(local+14)!==crc||u32(local+18)!==compressed||u32(local+22)!==expanded)throw Error('Tamaños ZIP inconsistentes.');
  }
 return start;
}
export function inspectZip(bytes,{maxEntries=1600}={}){
 if(!(bytes instanceof Uint8Array)||bytes.length<22)throw Error('ZIP incompleto.');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u16=o=>v.getUint16(o,true),u32=o=>v.getUint32(o,true);
 const {e,n,offset}=zipDirectory(bytes,u16,u32,maxEntries);
 const entries=[],ranges=[];let p=offset;
 for(let i=0;i<n;i++){
  const {flags,method,crc,compressed,expanded,nl,local,end}=zipCentralEntry(p,e,offset,u16,u32);
  const start=validateLocalEntry(bytes,p,offset,{flags,method,crc,compressed,expanded,nl,local},u16,u32);
  ranges.push([local,start+compressed]);entries.push({crc,compressed,expanded,method});p=end;
 }
 if(p!==e)throw Error('Directorio ZIP incompleto.');
 ranges.sort((a,b)=>a[0]-b[0]);for(let i=1;i<ranges.length;i++)if(ranges[i][0]<ranges[i-1][1])throw Error('Entradas ZIP solapadas.');
 return entries;
}
const table=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=(c&1)?(0xedb88320^(c>>>1)):c>>>1;return c>>>0;});
export function crc32Zip(bytes){let c=0xffffffff;for(const b of bytes)c=(c>>>8)^table[(c^b)&255];return(c^0xffffffff)>>>0}
export function verifyZipOutput(payload,entry){
 if(!(payload instanceof Uint8Array)||!entry||payload.length!==entry.expanded||crc32Zip(payload)!==entry.crc)throw Error('Contenido ZIP dañado.');
}
