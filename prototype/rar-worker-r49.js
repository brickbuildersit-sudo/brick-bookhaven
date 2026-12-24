/* Local, dedicated WebWorker. No external requests, no host FS or command injection.
 * The WASM factory is the pinned bsdtar core from @wasm-zoo/libarchive 0.3.4. */
importScripts('./vendor/libarchive-r49/bsdtar-core.js');
self.onmessage=async({data})=>{
 const {bytes,mode,entries=[]}=data;
 const names=entries.map(x=>x.name);
 const stdout=[],stderr=[];let lines=0,output=0;
 const append=(arr,line)=>{line=String(line);output+=line.length;if(++lines>4000||output>2_000_000)throw Error('Metadatos RAR excesivos.');arr.push(line);};
 try{
   const url=new URL('./vendor/libarchive-r49/bsdtar-core.wasm',self.location.href);
   const resp=await fetch(url,{credentials:'same-origin',cache:'force-cache',redirect:'error'});if(!resp.ok)throw Error('Motor RAR no disponible.');
   const core=await createLibarchiveCore({wasmBinary:new Uint8Array(await resp.arrayBuffer()),print:s=>append(stdout,s),printErr:s=>append(stderr,s)});
   if(mode!=='version')core.FS.writeFile('/input.rar',new Uint8Array(bytes));
   const args=mode==='version'?['--version']:mode==='list'?['-tvf','/input.rar']:['-xf','/input.rar','-C','/out','--no-same-owner','--no-same-permissions','--',...names];
   if(mode==='extract'){
     core.FS.mkdirTree('/out');
     const caps=new Map(entries.map(e=>['/out/'+e.name,e.size])),written=new Map();
     const originalWrite=core.FS.write;
     core.FS.write=function(stream,buffer,offset,length,position,canOwn){
      if(stream.fd>2){
       const cap=caps.get(stream.path);
       const start=position??stream.position;
       if(cap===undefined||!Number.isSafeInteger(start)||start<0||start+length>cap)throw Error('Escritura RAR fuera del límite.');
       const maxWrite=Math.max(written.get(stream.path)||0,start+length);written.set(stream.path,maxWrite);
      }
      return originalWrite.call(this,stream,buffer,offset,length,position,canOwn);
     };
   }
   let code=0;try{const result=core.callMain(args);if(typeof result==='number')code=result;}catch(error){if(typeof error?.status==='number')code=error.status;else throw error;}
   if(code!==0||stderr.length)throw Error('No se pudo procesar el archivo RAR.');
   if(mode==='list'||mode==='version'){self.postMessage({lines:stdout});return;}
   const files=[],transfer=[];let total=0;
   for(const name of names){const b=core.FS.readFile('/out/'+name);total+=b.byteLength;if(b.byteLength>22*1024*1024||total>400*1024*1024)throw Error('RAR excede límites.');const buf=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);files.push({name,bytes:buf});transfer.push(buf);}
   self.postMessage({files},transfer);
 }catch(error){self.postMessage({error:String(error?.message||error).slice(0,200)});}
};
