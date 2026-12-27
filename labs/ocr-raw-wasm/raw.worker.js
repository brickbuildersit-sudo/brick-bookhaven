/* Isolated QA only: no file/URL/encoded image input. */
importScripts('/bookhaven-raw-plain.js');
let module, busy=false;
const check=p=>p?.kind==='gray8'&&Number.isInteger(p.width)&&Number.isInteger(p.height)&&p.width>0&&p.height>0&&p.width<=2600&&p.height<=2600&&p.width*p.height<=3800000&&p.bytes instanceof Uint8Array&&p.bytes.length===p.width*p.height;
async function init(){
 module=await BookHavenRawOcr({wasmBinary:await (await fetch('/bookhaven-raw-plain.wasm')).arrayBuffer()});
 module.FS.mkdir('/models');
 for(const lang of ['spa','eng']){
  const response=await fetch(`/models/${lang}.traineddata.gz`);if(!response.ok)throw Error('model unavailable');
  const bytes=new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  module.FS.writeFile(`/models/${lang}.traineddata`,bytes);
 }
 if(module._bh_ocr_init()!==0)throw Error('OCR init failed');
 return {heap:module.HEAPU8.buffer.byteLength,exports:Object.keys(module).filter(k=>/^_bh_ocr_/.test(k)).sort()};
}
function recognize(p){
 if(!check(p))throw Error('invalid raw raster');
 const t=performance.now(), ptr=module._malloc(p.bytes.length);if(!ptr)throw Error('alloc failed');
 try{module.HEAPU8.set(p.bytes,ptr);if(module._bh_ocr_recognize_gray(ptr,p.width,p.height,p.bytes.length)!==0)throw Error('recognition failed');
 return {tsv:module.UTF8ToString(module._bh_ocr_tsv()),confidence:module._bh_ocr_confidence(),elapsedMs:performance.now()-t,heap:module.HEAPU8.buffer.byteLength,inputBytes:p.bytes.length};
 }finally{module._free(ptr);}
}
function nativeGuard(){const ptr=module._malloc(1);if(!ptr)throw Error('alloc failed');try{return [module._bh_ocr_recognize_gray(ptr,0,1,1),module._bh_ocr_recognize_gray(ptr,2601,1,1),module._bh_ocr_recognize_gray(ptr,2600,2600,1),module._bh_ocr_recognize_gray(ptr,2,1,1),module._bh_ocr_recognize_gray(0,1,1,1)];}finally{module._free(ptr);}}
self.onmessage=async({data})=>{if(busy||!Number.isSafeInteger(data?.id))return;busy=true;const {id,action,payload}=data;
 try{let result;if(action==='init'&&!module)result=await init();else if(action==='raw'&&module)result=recognize(payload);else if(action==='nativeGuard'&&module)result=nativeGuard();else if(action==='close'&&module){module._bh_ocr_end();result=true;}else throw Error('invalid action');self.postMessage({id,result});}
 catch(error){self.postMessage({id,error:String(error.message||error)});}finally{busy=false;}};
