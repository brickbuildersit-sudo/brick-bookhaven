/** One abortable, read-only graphics readiness request. Wire remains bounded. */
export function createGraphicTransitionGate(transport,tokenFactory=()=>crypto.randomUUID()){
 return async function wait(signal){
  if(signal?.aborted)return false;
  const token=tokenFactory();
  const cancel=()=>{void transport.call('graphicVisualCancel',token).catch(()=>{});};
  signal?.addEventListener('abort',cancel,{once:true});
  try{
   const result=await transport.call('graphicVisualReady',token);
   return !signal?.aborted&&result===true;
  }catch(error){if(signal?.aborted)return false;throw error;}
  finally{signal?.removeEventListener('abort',cancel);}
 };
}
