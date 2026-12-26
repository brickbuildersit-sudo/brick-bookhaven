import {MEDIA_FIELDS,mutationUuid,validMutationRow,readDurableShelf,hasMediaReference,mediaReferences,MUTATION_LEDGER_KEY,mediaKind,validCleanupRecord} from './library-mutation-ledger.mjs';
import {recordedOwner} from './owned-media-collector.mjs';
import {createStrictLedgerStore} from './strict-ledger-store.mjs';
const OPS='operations',LEGACY='legacy',TOMBSTONES='tombstones';
async function digest(text){
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
function validCleanupProof(row,field,proof){
 return validMutationRow(row)&&row.phase==='cleanupPending'&&row.cleanup[field]===proof.key&&
  validCleanupRecord(proof,row.cleanup[field]);
}
export function createDurableMutationLedger(storage,coordinator,{store=createStrictLedgerStore(),newId=()=>crypto.randomUUID(),clock=Date.now}={}){
 const owner=newId();
 async function initialize(token){
  coordinator.assertHeld(token);
  await store.verify();
  const raw=storage.getItem(MUTATION_LEDGER_KEY);
  if(raw===null)return;
  const hash=await digest(raw),key='v2:'+hash;
  const old=await store.get(LEGACY,key);
  if(old){if(old.raw!==raw)throw Error('Registro legado contradictorio.');return;}
  // Preserve exact old bytes, even if malformed. Never adopt ownership from v2.
  await store.add(LEGACY,key,{schema:2,phase:'quarantined',hash,raw});
 }
 async function read(){
  const rows=await store.all(OPS);
  if(!Array.isArray(rows)||!rows.every(validMutationRow))throw Error('Registro durable pendiente de recuperación.');
  return rows;
 }
 async function prepare(kind,{book={},keys={},cleanup={}}={},token){
  coordinator.assertHeld(token);
  const rows=await read();
  const reserved=Object.values(keys);
  const existing=new Set(rows.flatMap(row=>Object.values(row.keys)));
  const row={id:newId(),owner,kind,phase:'prepared',createdAt:clock(),keys,written:{},cleanup,entryId:book.entryId,incarnation:book.incarnation};
  if(!validMutationRow(row)||reserved.some(key=>!mutationUuid(key)||existing.has(key))||new Set(reserved).size!==reserved.length)throw Error('Identidad de mutación inválida.');
  if(reserved.length){
   if((await store.all(TOMBSTONES)).some(t=>reserved.includes(t.key))||hasMediaReference(readDurableShelf(storage).books,keys))throw Error('Identidad de medio ya referenciada.');
  }
  await store.add(OPS,row.id,row);return row;
 }
 async function patch(ticket,updates,token){
  coordinator.assertHeld(token);
  const current=await store.get(OPS,ticket.id);
  if(!current||current.owner!==owner||!validMutationRow(current))throw Error('Mutación sin propiedad verificable.');
  const row={...current,...updates};
  if(!validMutationRow(row))throw Error('Mutación inválida.');
  await store.put(OPS,row.id,row);return row;
 }
 function markWritten(ticket,book,token){
  const written=Object.fromEntries(Object.entries(mediaReferences(book)).filter(([field,key])=>ticket.keys[field]===key));
  return patch(ticket,{written,entryId:book.entryId,incarnation:book.incarnation},token);
 }
 function inspect(ticket,record){
  try{
   const {books}=readDurableShelf(storage);
   if(record?.entryId&&record?.incarnation&&books.some(book=>book.entryId===record.entryId&&book.incarnation===record.incarnation))return 'referenced';
   return hasMediaReference(books,ticket.keys)?'unknown':'unreferenced';
  }catch{return 'unknown';}
 }
 async function markCommitted(ticket,token,book){
  coordinator.assertHeld(token);
  const current=await store.get(OPS,ticket.id);
  if(current?.owner===owner&&validMutationRow(current)&&current.receipt&&['done','cleanupPending'].includes(current.phase))return current;
  return patch(ticket,{phase:'metadataCommitted',...(book?{entryId:book.entryId,incarnation:book.incarnation}:{})},token);
 }
 async function committed(ticket,token,{retain=false,book}={}){
  const row=await markCommitted(ticket,token,book);
  if(row.receipt)return row.phase==='done';
  const pending=retain||Object.keys(row.cleanup).length>0;
  await patch(row,{phase:pending?'cleanupPending':'done'},token);
  // Completed rows retain ownership evidence; no v2 records become owners.
  return !pending;
 }
 function beginImport(token){
  return prepare('import',{keys:Object.fromEntries(MEDIA_FIELDS.map(field=>[field,newId()]))},token);
 }
 async function saveTombstone(field,proof,token){
  coordinator.assertHeld(token);
  const owning=recordedOwner(await read(),field,proof.key);
  if(!owning||owning.id!==proof.ownerId)throw Error('Propiedad de limpieza no verificable.');
  const id=mediaKind(field)+':'+proof.key,existing=await store.get(TOMBSTONES,id);
  if(existing&&(!validCleanupRecord(existing,proof.key)||existing.ownerId!==proof.ownerId))throw Error('Tombstone contradictorio.');
  if(existing?.status==='deleted')return;
  await store.put(TOMBSTONES,id,{...proof,field});
 }
 async function deletedReceipt(field,key,ownerId,token){
  coordinator.assertHeld(token);
  const id=mediaKind(field)+':'+key,proof=await store.get(TOMBSTONES,id);
  if(!proof)return false;
  if(!validCleanupRecord(proof,key)||proof.ownerId!==ownerId||mediaKind(proof.field)!==mediaKind(field))throw Error('Tombstone contradictorio.');
  return proof.status==='deleted';
 }
 async function assertReferenceable(books,token){
  coordinator.assertHeld(token);
  const tombstones=await store.all(TOMBSTONES);
  if(!tombstones.every(t=>MEDIA_FIELDS.includes(t.field)&&validCleanupRecord(t,t.key)))throw Error('Tombstones de biblioteca dañados.');
  if(hasMediaReference(books,Object.fromEntries(tombstones.map((t,index)=>[index,t.key]))))throw Error('Una referencia retirada no puede volver a la biblioteca.');
 }
 async function recordCleanup(id,field,proof,token){
  coordinator.assertHeld(token);
  const row=await store.get(OPS,id);
  if(!validCleanupProof(row,field,proof))throw Error('Prueba de limpieza inválida.');
  const previous=row.cleanupState?.[field];
  if(previous?.ownerId&&previous.ownerId!==proof.ownerId)throw Error('Propietario de medio contradictorio.');
  if(previous?.status==='deleted')return row;
  if(proof.status==='deleted'&&previous?.status!=='pending')throw Error('Falta intención durable de limpieza.');
  await saveTombstone(field,proof,token);
  const next={...row,cleanupState:{...row.cleanupState,[field]:proof}};
  await store.put(OPS,id,next);return next;
 }
 async function finishCleanup(id,token){
  coordinator.assertHeld(token);
  const row=await store.get(OPS,id);
  if(!validMutationRow(row)||row.phase!=='cleanupPending'||!Object.keys(row.cleanup).every(field=>row.cleanupState?.[field]?.status==='deleted'))throw Error('Limpieza incompleta.');
  await store.put(OPS,id,{...row,phase:'done'});
 }
 async function reconcile(token){
  coordinator.assertHeld(token);
  try{return {recovered:0,blocked:(await read()).some(row=>row.phase!=='done')||(await store.all(LEGACY)).length>0};}
  catch{return {recovered:0,blocked:true};}
 }
 return Object.freeze({initialize,read,prepare,markWritten,markCommitted,committed,beginImport,inspect,reconcile,recordCleanup,finishCleanup,assertReferenceable,deletedReceipt});
}
