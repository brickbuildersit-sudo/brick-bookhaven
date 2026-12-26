// Durable metadata before media writes, no book contents. IDs and on-disk DBs remain compatible.
export const JOURNAL_KEY='bookhaven-import-journal-v1';
import {SHELF_KEY} from './shelf-storage.mjs';
const fields=Object.freeze({pdfKey:'forgetPdf',comicKey:'forgetComic',coverFront:'forgetAssignedCover',coverBack:'forgetAssignedCover',textKey:'forgetBookText'});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function createImportJournal(storage,{clock=Date.now,newKey=()=>crypto.randomUUID()}={}){
 const read=()=>{
  const raw=storage.getItem(JOURNAL_KEY);
  if(raw===null)return [];
  const rows=JSON.parse(raw);
  if(!Array.isArray(rows)||rows.length>100||rows.some(r=>!r||!uuid.test(r.id)||!Number.isFinite(r.createdAt)||!Object.keys(fields).every(f=>uuid.test(r.keys?.[f]))))throw Error('Hay una importación anterior pendiente de revisión.');
  return rows;
 };
 const save=rows=>storage.setItem(JOURNAL_KEY,JSON.stringify(rows));
 function begin(){
  const rows=read();if(rows.length>=100)throw Error('Demasiadas importaciones pendientes de recuperación.');
  const ticket={id:newKey(),createdAt:clock(),keys:Object.fromEntries(Object.keys(fields).map(f=>[f,newKey()]))};
  save([...rows,ticket]);return ticket;
 }
 function finish(ticket){
  if(!ticket)return false;
  try{save(read().filter(r=>r.id!==ticket.id));return true;}catch{return false;}
 }
 function inspect(ticket){
  if(!ticket)return 'unknown';
  try{
   const raw=storage.getItem(SHELF_KEY);
   if(raw===null)return 'unreferenced';
   const shelf=JSON.parse(raw);
   if(!shelf||!Array.isArray(shelf.books)||shelf.books.some(book=>!book||typeof book!=='object'))return 'unknown';
   const keys=new Set(Object.values(ticket.keys));
   return shelf.books.some(book=>Object.keys(fields).some(field=>keys.has(book[field])))?'referenced':'unreferenced';
  }catch{return 'unknown';}
 }
 function retain(){/* Durable row deliberately retained. */}
 async function reconcile(){
  // A timeout is not evidence that another renderer stopped writing.
  // Retain all unresolved tickets until shared locking + GC is available.
  let rows;try{rows=read();}catch{return {recovered:0,blocked:true};}
  return {recovered:0,blocked:rows.length>0};
 }
 return {begin,finish,retain,inspect,reconcile};
}
