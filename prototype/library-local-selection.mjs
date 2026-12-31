/** Single native picker flight. Observer/render failures never retain its guard. */
export function createLocalSelection({choose,isBusy,isActive,render,start,notify}){
 let choosing=false,outcome=null;
 function safeNotify(message){try{notify(message);}catch{/* Presentation is not authority. */}}
 async function run(){
  if(choosing||isBusy())return false;
  choosing=true;outcome=null;
  try{
   render();
   const files=await choose();
   if(!isActive())return false;
   if(!files.length){outcome={message:"Selección cancelada."};return false;}
   start(files);return true;
  }catch(error){
   if(isActive()){const code=/^CATALOG_[A-Z_]+$/.test(error?.message||'')?error.message:'No se confirmó la selección de archivos.';outcome={message:'No se pudo seleccionar el archivo.',failed:1,lastError:code};safeNotify(code);}
   return false;
  }finally{
   choosing=false;
   if(isActive())try{render();}catch{safeNotify('No se pudo actualizar la vista del librero.');}
  }
 }
 return Object.freeze({run,selecting:()=>choosing,outcome:()=>outcome,clearOutcome:()=>{outcome=null;}});
}
