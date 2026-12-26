// Web Locks are the cross-context authority. No TTL, stealing or in-memory fallback.
export const LIBRARY_LOCK='bookhaven-library-mutation-v2';
export function createMutationCoordinator(locks){
 const active=new Set();
 const supported=typeof locks?.request==='function';
 function assertHeld(token){if(!active.has(token))throw Error('La mutación necesita el bloqueo exclusivo de la biblioteca.');}
 async function run(action){
  if(!supported)throw Error('Este navegador no permite guardar cambios seguros en la biblioteca.');
  return locks.request(LIBRARY_LOCK,{mode:'exclusive'},async lock=>{
   if(!lock||lock.mode!=='exclusive')throw Error('No se obtuvo el bloqueo exclusivo de la biblioteca.');
   const token=Object.freeze({});active.add(token);
   try{return await action(token);}finally{active.delete(token);}
  });
 }
 return Object.freeze({supported,run,assertHeld});
}
