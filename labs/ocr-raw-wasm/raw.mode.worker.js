/* Isolated QA only: no file/URL/encoded image input. */
importScripts('/bookhaven-raw-plain.js');
let module, busy=false;
const check=p=>p?.kind==='gray8'&&['auto','folio'].includes(p.mode)&&Object.keys(p).sort().join(',')==='bytes,height,kind,mode,width'&&Number.isInteger(p.width)&&Number.isInteger(p.height)&&p.width>0&&p.height>0&&p.width<=2600&&p.height<=2600&&p.width*p.height<=3800000&&p.bytes instanceof Uint8Array&&p.bytes.length===p.width*p.height;
async function init(){
 const wasm=await fetch('/bookhaven-raw-plain.wasm',{redirect:'error',credentials:'same-origin'});if(!wasm.ok)throw Error('core unavailable');const binary=await wasm.arrayBuffer();if(binary.byteLength<8||binary.byteLength>4*1024*1024)throw Error('core bounds');module=await BookHavenRawOcr({wasmBinary:binary});
 module.FS.mkdir('/models');
 for(const lang of ['spa','eng']){
  const response=await fetch(`/models/${lang}.traineddata.gz`,{redirect:'error',credentials:'same-origin'});if(!response.ok)throw Error('model unavailable');
  const gz=await response.arrayBuffer(),digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',gz))].map(x=>x.toString(16).padStart(2,'0')).join('');
  const expected=lang==='eng'?'45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91':'40be52f97b5d4eb7460073dc1f94cd546b27150333c0bf854ed7e7132db6bceb';if(gz.byteLength>3_000_000||digest!==expected)throw Error('model integrity');
  const bytes=new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());if(bytes.length>20_000_000)throw Error('model bounds');
  module.FS.writeFile(`/models/${lang}.traineddata`,bytes);
 }
 if(module._bh_ocr_init()!==0)throw Error('OCR init failed');
 return {heap:module.HEAPU8.buffer.byteLength,exports:Object.keys(module).filter(k=>/^_bh_ocr_/.test(k)).sort()};
}
function recognize(p){
 if(!check(p))throw Error('invalid raw raster');
 const t=performance.now(), ptr=module._malloc(p.bytes.length);if(!ptr)throw Error('alloc failed');
 try{module.HEAPU8.set(p.bytes,ptr);if(module._bh_ocr_recognize_gray(ptr,p.width,p.height,p.bytes.length,p.mode==='folio'?8:3)!==0)throw Error('recognition failed');
 return {mode:p.mode,tsv:module.UTF8ToString(module._bh_ocr_tsv()),confidence:module._bh_ocr_confidence(),elapsedMs:performance.now()-t,heap:module.HEAPU8.buffer.byteLength,inputBytes:p.bytes.length};
 }finally{module._free(ptr);}
}
function nativeGuard(){const ptr=module._malloc(1);if(!ptr)throw Error('alloc failed');try{return [module._bh_ocr_recognize_gray(ptr,0,1,1,3),module._bh_ocr_recognize_gray(ptr,2601,1,1,3),module._bh_ocr_recognize_gray(ptr,2600,2600,1,3),module._bh_ocr_recognize_gray(ptr,2,1,1,3),module._bh_ocr_recognize_gray(0,1,1,1,3),module._bh_ocr_recognize_gray(ptr,1,1,1,7)];}finally{module._free(ptr);}}
self.onmessage=async({data})=>{if(busy||!Number.isSafeInteger(data?.id))return;busy=true;const {id,action,payload}=data;
 try{let result;if(action==='init'&&!module)result=await init();else if(action==='raw'&&module)result=recognize(payload);else if(action==='nativeGuard'&&module)result=nativeGuard();else if(action==='close'&&module){module._bh_ocr_end();result=true;}else throw Error('invalid action');self.postMessage({id,result});}
 catch(error){self.postMessage({id,error:String(error.message||error)});}finally{busy=false;}};
