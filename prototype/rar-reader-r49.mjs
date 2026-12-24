// Pinned libarchive 3.8.12 CLI WASM, local dedicated worker. Preview only.
// The original archive is never unpacked to the device filesystem.
const MIB=1024*1024,MAX_ENTRIES=1600,MAX_TOTAL=400*MIB,MAX_ENTRY=22*MIB;
const validPath=path=>typeof path==='string'&&path.length>0&&path.length<=511&&path===path.trim()&&!path.startsWith('/')&&!/[\\:\u0000-\u001f\u007f*?\[\]]/.test(path)&&!path.split('/').some(x=>!x||x==='.'||x==='..')&&!path.includes(' -> ')&&!path.includes(' link to ');
const wanted=name=>!/^(?:__MACOSX\/)|(?:^|\/)\.[^/]/.test(name)&&(/\.(?:jpe?g|png|webp)$/i.test(name)||/(?:^|\/)ComicInfo\.xml$/i.test(name));
export function parseRarListing(lines,{select=wanted}={}){
 if(!Array.isArray(lines)||!lines.length||lines.length>MAX_ENTRIES)throw Error('RAR vacío o con demasiadas entradas.');
 const entries=[],seen=new Set();let total=0;
 for(const line of lines){
  // libarchive bsdtar -tvf, numeric ownership, C locale date, no link types.
  const m=/^([d-][rwxStTs-]{9})\s+\d+\s+\S+\s+\S+\s+(\d+)\s+[A-Z][a-z]{2}\s+\d{1,2}\s+(?:\d{2}:\d{2}|\d{4})\s+(.+)$/.exec(line);
  if(!m)throw Error('Entrada RAR no compatible o insegura.');
  const directory=m[1][0]==='d',name=directory?m[3].replace(/\/$/,''):m[3],size=Number(m[2]);
  if(!validPath(name)||seen.has(name)||!Number.isSafeInteger(size)||size<0||size>MAX_ENTRY)throw Error('Ruta o tamaño RAR inválido.');
  seen.add(name);total+=size;if(total>MAX_TOTAL)throw Error('RAR excede límite descomprimido.');
  if(directory){if(size!==0)throw Error('Directorio RAR inválido.');continue;}
  if(select(name)&&size){if(/(?:^|\/)ComicInfo\.xml$/i.test(name)&&size>65536)continue;entries.push({name,size});}
 }
 return entries;
}
function run(bytes,mode,entries=[]){
 return new Promise((resolve,reject)=>{
  let worker,finished=false,timer;
  const done=(err,out)=>{if(finished)return;finished=true;clearTimeout(timer);worker?.terminate();err?reject(err):resolve(out)};
  try{
   worker=new Worker(new URL('./rar-worker-r49.js',import.meta.url));
   worker.onerror=()=>done(Error('No se pudo iniciar el motor RAR.'));
   worker.onmessage=({data})=>{if(data?.error)done(Error(data.error));else done(null,data)};
   timer=setTimeout(()=>done(Error('El archivo RAR tardó demasiado; se detuvo para proteger el dispositivo.')),120_000);
   // Transfer a copy because an isolated worker is destroyed after each stage.
   const copy=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
   worker.postMessage({bytes:copy,mode,entries},[copy]);
  }catch(error){done(error)}
 });
}
export async function readRarEntries(bytes,{select=wanted}={}){
 if(!(bytes instanceof Uint8Array)||bytes.length<8||bytes.length>120*MIB||bytes[0]!==0x52||bytes[1]!==0x61||bytes[2]!==0x72||bytes[3]!==0x21)throw Error('RAR inválido.');
 const listing=await run(bytes,'list'),entries=parseRarListing(listing.lines,{select});
 if(!entries.length)return new Map();
 const extracted=await run(bytes,'extract',entries),result=new Map();
 if(!Array.isArray(extracted.files)||extracted.files.length!==entries.length)throw Error('RAR incompleto.');
 for(let i=0;i<entries.length;i++){
  const {name,size}=entries[i],f=extracted.files[i];
  if(f.name!==name||!(f.bytes instanceof ArrayBuffer)||f.bytes.byteLength!==size)throw Error('Tamaño extraído no coincide.');
  result.set(name,new Uint8Array(f.bytes));
 }
 return result;
}
