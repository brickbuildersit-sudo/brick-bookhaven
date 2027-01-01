// Local selected OCR worker; bounded raw raster input and explicit session ownership.
export function createModeEngine(){
 let worker=null,pending=null,seq=0,closed=false;
 function close(error=Object.assign(Error('OCR cancelled'),{code:'CANCELLED'})){
  closed=true;
  if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(error);}
  worker?.terminate();worker=null;
 }
 function call(action,payload){
  if(closed||!worker||pending)return Promise.reject(Error('OCR worker unavailable or busy'));
  return new Promise((resolve,reject)=>{
   const id=++seq,timer=setTimeout(()=>{const p=pending;pending=null;if(p){p.reject(Error('OCR timed out'));close()}},90000);
   pending={id,resolve,reject,timer};
   try{worker.postMessage({id,action,payload},payload?.bytes?[payload.bytes.buffer]:[]);}catch(error){clearTimeout(timer);pending=null;reject(error);close()}
  });
 }
 async function init(){
  if(closed||worker)throw Error('OCR lifecycle invalid');
  worker=new Worker(new URL('./raw-ocr-selected.worker.js',import.meta.url));
  worker.onmessage=({data})=>{if(!pending||data?.id!==pending.id)return;const p=pending;pending=null;clearTimeout(p.timer);data.error?p.reject(Error(data.error)):p.resolve(data.result)};
  worker.onerror=e=>{e.preventDefault?.();close(Error('OCR worker failed'))};
  return call('init');
 }
 async function recognizeRaster(canvas,{mode}){
  const {width,height}=canvas;
  if(!['auto','folio'].includes(mode)||width<1||height<1||width>2600||height>2600||width*height>3800000)throw Error('OCR bounds');
  const rgba=canvas.getContext('2d').getImageData(0,0,width,height).data,bytes=new Uint8Array(width*height);
  for(let i=0,j=0;i<rgba.length;i+=4,j++){if(rgba[i+3]!==255)throw Error('OCR raster not flattened');bytes[j]=Math.round(rgba[i]*.299+rgba[i+1]*.587+rgba[i+2]*.114)}
  const result=await call('raw',{kind:'gray8',mode,width,height,bytes});
  if(result.mode!==mode)throw Error('OCR mode mismatch');
  return result;
 }
 return {init,recognizeRaster,close};
}
