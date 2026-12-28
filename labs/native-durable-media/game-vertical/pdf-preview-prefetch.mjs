/** LAB only: one scoped preview operation, no persistent/global source cache. */
export function oneUsePdf(book,source,valid){
 let value=source;
 return Object.freeze({getPdf(key){
  if(!value||key!==book.pdfKey||!valid())throw Error('Preview source retired');
  const file=value;value=null;return Promise.resolve(file);
 },retire(){value=null;}});
}
export async function acquirePreviewPdf(book,{load,valid,signal,frame=requestAnimationFrame,cancelFrame=cancelAnimationFrame}){
 if(signal.aborted||!valid())return null;
 const local=new AbortController();
 const abort=()=>local.abort();
 signal.addEventListener('abort',abort,{once:true});
 let id;
 function watch(){if(!valid()||signal.aborted){abort();return;}id=frame(watch);}
 id=frame(watch);
 try{
  const result=await load(book,local.signal,valid);
  return local.signal.aborted||signal.aborted||!valid()?null:result;
 }catch(error){if(local.signal.aborted||signal.aborted||!valid())return null;throw error;}
 finally{cancelFrame(id);signal.removeEventListener('abort',abort);abort();}
}
