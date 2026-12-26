// Durable metadata before media writes, no book contents. IDs and on-disk DBs remain compatible.
export const JOURNAL_KEY='bookhaven-import-journal-v1';
import {SHELF_KEY} from './shelf-storage.mjs';
const fields=Object.freeze({pdfKey:'forgetPdf',comicKey:'forgetComic',coverFront:'forgetAssignedCover',coverBack:'forgetAssignedCover',textKey:'forgetBookText'});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function createImportJournal(storage,{clock=Date.now,newKey=()=>crypto.randomUUID(),staleMs=30*60*1000}={}){
 const active=new Set();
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
  save([...rows,ticket]);active.add(ticket.id);return ticket;
 }
 function finish(ticket){
  if(!ticket)return false;
  active.delete(ticket.id);
  try{save(read().filter(r=>r.id!==ticket.id));return true;}catch{return false;}
 }
 async function reconcile(books,services){
  // Recent rows are retained to avoid touching another live instance.
  // Caller must not reconcile a damaged shelf; no book references are dropped.
  let rows;try{rows=read();}catch{return {recovered:0,blocked:true};}
  let recovered=0;
  for(const row of rows){
   if(active.has(row.id)||clock()-row.createdAt<staleMs)continue;
   // Re-read the persisted shelf before touching media. A newly committed
   // import in another instance is protected even if the startup snapshot is old.
   let live=books;
   try{
    const raw=storage.getItem(SHELF_KEY);
    if(raw!==null){const shelf=JSON.parse(raw);if(!shelf||typeof shelf!=='object'||!Array.isArray(shelf.books))return {recovered,blocked:true};live=[...books,...shelf.books];}
   }catch{return {recovered,blocked:true};}
   const retained=new Set(live.flatMap(b=>Object.keys(fields).map(f=>b?.[f]).filter(Boolean)));
   const jobs=Object.entries(fields).filter(([field])=>!retained.has(row.keys[field])).map(([field,remove])=>Promise.resolve().then(()=>services[remove](row.keys[field])));
   const result=await Promise.allSettled(jobs);
   if(result.every(r=>r.status==='fulfilled')&&finish(row))recovered++;
  }
  return {recovered,blocked:false};
 }
 return {begin,finish,reconcile};
}
