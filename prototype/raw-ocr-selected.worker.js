/* Local selected OCR: fixed packaged assets, no user file/URL/encoded image input. */
const CORE_PINS=Object.freeze({'bookhaven-raw-plain.js':[130369,'85963d76f6f6aeba104e0edffd306e99eae9964a64836dae1e8790b5f10c4575'],'bookhaven-raw-plain.wasm':[1932725,'bacbdd8b9b3b0fd0f63ba519587702291f9da9a4fd6440874d2ae861d9a2a354']});
const MODEL_PINS=Object.freeze({
 eng:[2952873,'45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91',5199098],
 spa:[2100190,'40be52f97b5d4eb7460073dc1f94cd546b27150333c0bf854ed7e7132db6bceb',3379457]
});
async function exactBytes(stream,size,label){
 if(!stream)throw Error(label+' unavailable');
 const reader=stream.getReader(),bytes=new Uint8Array(size);let offset=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.length>size)throw Error(label+' bounds');bytes.set(value,offset);offset+=value.length;}}finally{await reader.cancel().catch(()=>{});}
 if(offset!==size)throw Error(label+' integrity');return bytes;
}
async function verifiedBytes(path,size,expected,label){
 const response=await fetch(path,{redirect:'error',credentials:'same-origin',cache:'no-store'});
 if(!response.ok)throw Error(label+' unavailable');
 const bytes=await exactBytes(response.body,size,label);
 const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
 if(digest!==expected)throw Error(label+' integrity');return bytes;
}
const verifiedCore=name=>verifiedBytes(new URL('./vendor/ocr-raw/'+name,self.location.href),...CORE_PINS[name],'core');
let module,busy=false,ready=false,failed=false;
const check=p=>p?.kind==='gray8'&&['auto','folio'].includes(p.mode)&&Object.keys(p).sort().join(',')==='bytes,height,kind,mode,width'&&Number.isInteger(p.width)&&Number.isInteger(p.height)&&p.width>0&&p.height>0&&p.width<=2600&&p.height<=2600&&p.width*p.height<=3800000&&p.bytes instanceof Uint8Array&&p.bytes.length===p.width*p.height;
async function init(){
 // The same fixed URL is served by the signed, immutable local APK assets.
 // Validate bytes before execution; CSP permits same-origin scripts, not blob JS.
 await verifiedCore('bookhaven-raw-plain.js');
 const binary=await verifiedCore('bookhaven-raw-plain.wasm');
 importScripts(new URL('./vendor/ocr-raw/bookhaven-raw-plain.js',self.location.href).href);
 module=await BookHavenRawOcr({wasmBinary:binary});
 module.FS.mkdir('/models');
 for(const lang of ['spa','eng']){
  const [size,digest,rawSize]=MODEL_PINS[lang],gz=await verifiedBytes(new URL(`./vendor/ocr-raw/models/${lang}.traineddata.gz`,self.location.href),size,digest,'model');
  const bytes=await exactBytes(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip')),rawSize,'model');
  module.FS.writeFile(`/models/${lang}.traineddata`,bytes);
 }
 if(module._bh_ocr_init()!==0)throw Error('OCR init failed');ready=true;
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
 try{let result;if(action==='init'&&!module&&!failed)result=await init();else if(action==='raw'&&ready)result=recognize(payload);else if(action==='nativeGuard'&&ready)result=nativeGuard();else if(action==='close'&&ready){ready=false;module._bh_ocr_end();result=true;}else throw Error('invalid action');self.postMessage({id,result});}
 catch(error){if(action==='init'){ready=false;failed=true;}self.postMessage({id,error:String(error.message||error)});}finally{busy=false;}};
