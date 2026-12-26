import {SHELF_KEY} from './shelf-storage.mjs';
export const MUTATION_LEDGER_KEY='bookhaven-mutation-ledger-v2';
export const MEDIA_FIELDS=Object.freeze(['pdfKey','comicKey','coverFront','coverBack','textKey']);
const PHASES=Object.freeze(['prepared','metadataCommitted','cleanupPending','done']);
const KINDS=Object.freeze(['import','remove','cover']);
export const mutationUuid=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const validKey=value=>typeof value==='string'&&value.length>0&&value.length<=512;
const validFieldMap=map=>map&&typeof map==='object'&&!Array.isArray(map)&&Object.entries(map).every(([field,key])=>MEDIA_FIELDS.includes(field)&&validKey(key));
export const mediaKind=field=>({pdfKey:'pdf',comicKey:'comic',textKey:'text',coverFront:'cover',coverBack:'cover'})[field];
export function validCleanupRecord(proof,key){
 return proof&&proof.key===key&&mutationUuid(key)&&mutationUuid(proof.ownerId)&&/^[a-f0-9]{64}$/.test(proof.revision)&&['pending','deleted'].includes(proof.status);
}
function validCleanupState(row){
 if(row.cleanupState===undefined)return true;
 if(!row.cleanupState||typeof row.cleanupState!=='object'||Array.isArray(row.cleanupState))return false;
 return Object.entries(row.cleanupState).every(([field,proof])=>validCleanupRecord(proof,row.cleanup[field]));
}
function validReceipt(row){
 const r=row.receipt;
 if(r===undefined)return true;
 return r?.mutationId===row.id&&r.kind===row.kind&&r.entryId===row.entryId&&r.incarnation===row.incarnation&&mutationUuid(r.entryId)&&mutationUuid(r.incarnation)&&['done','cleanupPending'].includes(row.phase)&&/^[a-f0-9]{64}$/.test(r.beforeHash)&&/^[a-f0-9]{64}$/.test(r.afterHash)&&r.beforeHash!==r.afterHash;
}
export function validMutationRow(row){
 return row&&mutationUuid(row.id)&&mutationUuid(row.owner)&&KINDS.includes(row.kind)&&PHASES.includes(row.phase)&&
  Number.isFinite(row.createdAt)&&validFieldMap(row.keys)&&validFieldMap(row.written)&&
  validFieldMap(row.cleanup)&&validCleanupState(row)&&validReceipt(row)&&(!row.entryId||mutationUuid(row.entryId))&&(!row.incarnation||mutationUuid(row.incarnation));
}
export function readDurableShelf(storage){
 const raw=storage.getItem(SHELF_KEY);
 if(raw===null)return {books:[]};
 const value=JSON.parse(raw);
 if(!value||!Array.isArray(value.books)||value.books.some(b=>!b||typeof b!=='object'))throw Error('Biblioteca dañada; limpieza bloqueada.');
 return value;
}
export function hasMediaReference(books,keys){
 const values=new Set(Object.values(keys));
 return books.some(book=>MEDIA_FIELDS.some(field=>values.has(book[field])));
}
export function mediaReferences(book){
 return Object.fromEntries(MEDIA_FIELDS.filter(field=>validKey(book[field])).map(field=>[field,book[field]]));
}
export function createMutationLedger(storage,coordinator,{newId=()=>crypto.randomUUID(),clock=Date.now}={}){
 const owner=newId();
 function read(){
  const raw=storage.getItem(MUTATION_LEDGER_KEY);
  const rows=raw===null?[]:JSON.parse(raw);
  if(!Array.isArray(rows)||rows.length>1000||!rows.every(validMutationRow)||new Set(rows.map(row=>row.id)).size!==rows.length)throw Error('Registro de mutaciones pendiente de recuperación.');
  return rows;
 }
 function save(rows,token){coordinator.assertHeld(token);storage.setItem(MUTATION_LEDGER_KEY,JSON.stringify(rows));}
 function prepare(kind,{book={},keys={},cleanup={}}={},token){
  coordinator.assertHeld(token);
  const rows=read();
  if(rows.length>=1000)throw Error('Demasiadas mutaciones pendientes de recuperación.');
  const row={id:newId(),owner,kind,phase:'prepared',createdAt:clock(),keys,written:{},cleanup,entryId:book.entryId,incarnation:book.incarnation};
  const reserved=Object.values(keys);
  const existing=new Set(rows.flatMap(r=>Object.values(r.keys)));
  if(!validMutationRow(row)||rows.some(r=>r.id===row.id)||reserved.some(key=>!mutationUuid(key)||existing.has(key))||new Set(reserved).size!==reserved.length)throw Error('Identidad de mutación inválida.');
  save([...rows,row],token);return row;
 }
 function patch(ticket,updates,token){
  coordinator.assertHeld(token);
  const rows=read();
  const index=rows.findIndex(row=>row.id===ticket.id&&row.owner===owner);
  if(index<0)throw Error('Mutación sin propiedad verificable.');
  const row={...rows[index],...updates};
  if(!validMutationRow(row))throw Error('Mutación inválida.');
  rows[index]=row;save(rows,token);return row;
 }
 function markWritten(ticket,book,token){
  // Only returned keys matching reserved UUIDs are known to be written.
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
 function committed(ticket,token,{retain=false,book}={}){
  const row=markCommitted(ticket,token,book);
  if(retain||Object.keys(row.cleanup).length){patch(row,{phase:'cleanupPending'},token);return false;}
  const done=patch(row,{phase:'done'},token);
  save(read().filter(r=>r.id!==done.id),token);return true;
 }
 function beginImport(token){
  const keys=Object.fromEntries(MEDIA_FIELDS.map(field=>[field,newId()]));
  return prepare('import',{keys},token);
 }
 function reconcile(token){
  coordinator.assertHeld(token);
  // All unresolved entries remain quarantined until every writer participates.
  // A timestamp is never proof of ownership or permission to collect.
  try{return {recovered:0,blocked:read().length>0};}catch{return {recovered:0,blocked:true};}
 }
 return Object.freeze({prepare,markWritten,markCommitted,committed,inspect,beginImport,reconcile,read});
}
