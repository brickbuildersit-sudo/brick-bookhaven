import {hasMediaReference,mutationUuid,mediaKind} from './library-mutation-ledger.mjs';
export function recordedOwner(rows,field,key){
 if(!mutationUuid(key))return null;
 const match=rows.filter(row=>row.phase!=='prepared'&&mutationUuid(row.entryId)&&mutationUuid(row.incarnation)&&
  Object.entries(row.written||{}).some(([owned,value])=>mediaKind(owned)===mediaKind(field)&&value===key&&row.keys[owned]===key));
 return match.length===1?match[0]:null;
}
export function createOwnedMediaCollector({ledger,authority,remove}){
 async function collectField(row,field,key,token){
  const before=await authority.confirmed(token);
  if(hasMediaReference(before.state.books||[],{[field]:key}))return false;
  const owner=recordedOwner(await ledger.read(),field,key);
  if(!owner||typeof remove[mediaKind(field)]!=='function')return false;
  // Durable deletion intent precedes any physical deletion. Owner rows retain
  // reserved keys forever, so a later import cannot recycle a tombstoned key.
  const proof={key,ownerId:owner.id,revision:before.hash,status:'pending'};
  await ledger.recordCleanup(row.id,field,proof,token);
  const latest=await authority.confirmed(token);
  if(latest.hash!==before.hash||hasMediaReference(latest.state.books||[],{[field]:key}))return false;
  if(!await ledger.deletedReceipt(field,key,owner.id,token))await remove[mediaKind(field)](key);
  await ledger.recordCleanup(row.id,field,{...proof,status:'deleted'},token);
  return true;
 }
 async function collect(ticket,token){
  const row=(await ledger.read()).find(r=>r.id===ticket.id);
  if(!row)return false;
  if(row.phase==='done')return true;
  if(row.phase!=='cleanupPending'||!['remove','cover'].includes(row.kind))return false;
  let complete=true;
  for(const [field,key] of Object.entries(row.cleanup)){
   if(row.cleanupState?.[field]?.status==='deleted')continue;
   try{if(!await collectField(row,field,key,token))complete=false;}
   catch{complete=false;}
  }
  if(complete)await ledger.finishCleanup(row.id,token);
  return complete;
 }
 async function reconcile(token){
  let completed=0;
  for(const row of await ledger.read()){
   if(row.phase==='cleanupPending'&&await collect(row,token))completed++;
  }
  return completed;
 }
 return Object.freeze({collect,reconcile});
}
