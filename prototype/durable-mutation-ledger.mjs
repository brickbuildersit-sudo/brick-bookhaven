import {MEDIA_FIELDS,mutationUuid,validMutationRow,readDurableShelf,hasMediaReference,mediaReferences,MUTATION_LEDGER_KEY} from './library-mutation-ledger.mjs';
import {createStrictLedgerStore} from './strict-ledger-store.mjs';
const OPS='operations',LEGACY='legacy';
async function digest(text){
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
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
 function markCommitted(ticket,token,book){
  return patch(ticket,{phase:'metadataCommitted',...(book?{entryId:book.entryId,incarnation:book.incarnation}:{})},token);
 }
 async function committed(ticket,token,{retain=false,book}={}){
  const row=await markCommitted(ticket,token,book);
  const pending=retain||Object.keys(row.cleanup).length>0;
  await patch(row,{phase:pending?'cleanupPending':'done'},token);
  // Completed rows retain ownership evidence; no v2 records become owners.
  return !pending;
 }
 function beginImport(token){
  return prepare('import',{keys:Object.fromEntries(MEDIA_FIELDS.map(field=>[field,newId()]))},token);
 }
 async function reconcile(token){
  coordinator.assertHeld(token);
  try{return {recovered:0,blocked:(await read()).some(row=>row.phase!=='done')||(await store.all(LEGACY)).length>0};}
  catch{return {recovered:0,blocked:true};}
 }
 return Object.freeze({initialize,read,prepare,markWritten,markCommitted,committed,beginImport,inspect,reconcile});
}
