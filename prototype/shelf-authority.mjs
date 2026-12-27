import {SHELF_KEY} from './shelf-storage.mjs';
import {createStrictLedgerStore} from './strict-ledger-store.mjs';
import {bindMutationReceipt,verifyMutationReceipt} from './mutation-receipt.mjs';
const STORE='authority',KEY='shelf',MAX_HISTORY=128;
async function snapshot(raw){
 if(raw!==null){
  const state=JSON.parse(raw);
  if(!state||typeof state!=='object'||Array.isArray(state)||('books' in state&&(!Array.isArray(state.books)||state.books.some(b=>!b||typeof b!=='object'))))throw Error('Proyección de biblioteca inválida.');
 }
 const encoded=new TextEncoder().encode(raw===null?'absent:':'json:'+raw);
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',encoded))].map(b=>b.toString(16).padStart(2,'0')).join('');
 return {raw,hash};
}
const revision=raw=>{const value=raw===null?0:JSON.parse(raw).mutationRevision;return Number.isSafeInteger(value)&&value>=0?value:0;};
const nextRevision=(before,after)=>revision(after)===revision(before)+1;
const same=(a,b)=>a?.raw===b?.raw&&a?.hash===b?.hash;
function committed(record,next){
 return {schema:1,committed:next,pending:null,history:[...new Set([...record.history,record.committed.hash])].slice(-MAX_HISTORY)};
}
export function createShelfAuthority(storage,coordinator,{store=createStrictLedgerStore()}={}){
 const get=()=>store.get(STORE,KEY);
 const put=record=>store.put(STORE,KEY,record);
 async function validate(record){
  if(record?.schema!==1||!Array.isArray(record.history)||record.history.length>MAX_HISTORY||!record.history.every(h=>/^[a-f0-9]{64}$/.test(h)))throw Error('Autoridad de biblioteca dañada.');
  if(!same(record.committed,await snapshot(record.committed?.raw)))throw Error('Proyección confirmada dañada.');
  if(record.pending&&(!same(record.pending,await snapshot(record.pending.raw))||!nextRevision(record.committed.raw,record.pending.raw)))throw Error('Proyección pendiente dañada.');
  if(record.pending?.operation)verifyMutationReceipt(record.pending.operation,record.committed,record.pending);
  return record;
 }
 async function confirm(record){
  const {raw,hash}=record.pending;
  const next=committed(record,{raw,hash});
  const operation=record.pending.operation;
  if(operation)await store.finalizeOperation(KEY,next,operation);else await put(next);
 }
 function restore(raw){
  if(raw===null)storage.removeItem(SHELF_KEY);else storage.setItem(SHELF_KEY,raw);
  if(storage.getItem(SHELF_KEY)!==raw)throw Error('No se pudo restaurar la proyección confirmada.');
 }
 async function recover(token){
  coordinator.assertHeld(token);
  const current=await snapshot(storage.getItem(SHELF_KEY));
  let record=await get();
  if(!record){
   if(revision(current.raw)>0)throw Error('Falta el registro durable de una biblioteca existente. Recuperación pendiente.');
   if((await store.all('operations')).length||(await store.all('tombstones')).length)throw Error('Falta autoridad de biblioteca con mutaciones existentes. Recuperación pendiente.');
   record={schema:1,committed:current,pending:null,history:[]};await store.add(STORE,KEY,record);return;
  }
  await validate(record);
  if(record.pending&&same(current,record.pending)){
   await confirm(record);return;
  }
  if(!same(current,record.committed)){
   if(!record.history.includes(current.hash))throw Error('La biblioteca fue modificada fuera de la autoridad confirmada. Recuperación pendiente.');
   restore(record.committed.raw);
  }
  if(record.pending)await put({...record,pending:null});
 }
 async function prepare(plan,token,mutation){
  coordinator.assertHeld(token);
  const record=await validate(await get());
  if(record.pending||record.committed.raw!==plan.beforeRaw||storage.getItem(SHELF_KEY)!==plan.beforeRaw)throw Error('La revisión de biblioteca no coincide con la autoridad.');
  const pending=await snapshot(plan.raw);
  if(!nextRevision(record.committed.raw,pending.raw))throw Error('Revisión de proyección inválida.');
  if(mutation){
   const row=await store.get('operations',mutation.ticket.id);
   if(row?.owner!==mutation.ticket.owner)throw Error('Operación no autorizada.');
   pending.operation=bindMutationReceipt(row,record.committed,pending,mutation.target);
  }
  await put({...record,pending});
 }
 async function finalize(plan,token){
  coordinator.assertHeld(token);
  const record=await validate(await get());
  if(!record.pending||record.pending.raw!==plan.raw||storage.getItem(SHELF_KEY)!==plan.raw)throw Error('No se pudo verificar la proyección.');
  await confirm(record);
 }
 async function confirmed(token){
  coordinator.assertHeld(token);
  const record=await validate(await get());
  if(record.pending||record.committed.raw!==storage.getItem(SHELF_KEY))throw Error('Proyección sin confirmación durable.');
  const state=record.committed.raw===null?{books:[]}:JSON.parse(record.committed.raw);
  return {state,hash:record.committed.hash};
 }
 return Object.freeze({recover,prepare,finalize,confirmed});
}
