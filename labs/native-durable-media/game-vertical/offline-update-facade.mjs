// Unlinked-only inspection of native updater. No enrollment, download or installer methods.
export async function createOfflineUpdateFacade(secure,host){
 let closed=false,snapshot;
 function validate(v){
  if(!v||Object.keys(v).length!==5||v.state!=='unlinked'||v.linked!==false||typeof v.message!=='string'||v.message.length>1024||typeof v.installedVersion!=='string'||v.installedVersion.length>64||!Number.isSafeInteger(v.installedCode)||v.installedCode<0)throw Error('Invalid unlinked update status');
  return Object.freeze({...v});
 }
 snapshot=validate(JSON.parse(await secure.call('updateStatus')));
 const off=secure.subscribe((name,detail)=>{
  if(closed||name!=='bh-private-update')return;
  try{snapshot=validate(detail);host.dispatchEvent(new host.CustomEvent(name,{detail:snapshot}));}catch{}
 });
 const api=Object.freeze({status:()=>closed?'{}':JSON.stringify(snapshot),check:manual=>{if(!closed&&typeof manual==='boolean')void secure.call('updateCheck',manual).catch(()=>{});}});
 return {api,close(){if(!closed){closed=true;snapshot=null;off();}}};
}
