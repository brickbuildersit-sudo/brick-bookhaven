// Staged LAB bridge adapter. No original archive or pack byte array.
import {orderComicPages} from './comic-library.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
const MAX_PAGE=22*1024*1024, WINDOW=4*1024*1024;
const need=(value,message)=>{if(!value)throw Error(message);};
const int=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
function checkedPage(page,ordinal){
 need(page&&page.ordinal===ordinal&&typeof page.name==='string'&&new TextEncoder().encode(page.name).length<=512&&page.name.length>0,'Invalid page identity');
 need(['image/png','image/jpeg','image/webp'].includes(page.mime)&&HASH.test(page.sha)&&int(page.size,MAX_PAGE)&&page.size>0,'Invalid page receipt');
 need(int(page.width,40000000)&&page.width>0&&int(page.height,40000000)&&page.height>0&&page.width*page.height<=40000000,'Invalid page dimensions');
 return Object.freeze({...page});
}
export async function openNativeCbrPages({secure,access,rangeBytes,expected,signal}){
 const ownerAbort=new AbortController();let queue=Promise.resolve();
 const check=extra=>need(!ownerAbort.signal.aborted&&!signal?.aborted&&!extra?.aborted,'CBR page closed');
 async function withLease(action,extra){
  check(extra);
  return access(async(owner,current)=>{
   check(extra);const grant=await secure.call('libraryCbrOpen',...owner);
   need(UUID.test(grant?.handle)&&UUID.test(grant.pack)&&grant.pages===expected.pages&&grant.indexSha===expected.indexSha,'CBR exact pack receipt');
   const args=[grant.handle,...owner,grant.pack];
   try{need(current(),'CBR owner changed');return await action(args,current);}
   finally{await secure.call('libraryCbrClose',...args);}
  });
 }
 const catalogue=await withLease(async(args,current)=>{
  const result=[];
  for(let first=0;first<expected.pages;first+=32){
   check();need(current(),'CBR owner changed');const answer=await secure.call('libraryCbrCatalogue',...args,first);
   const count=Math.min(32,expected.pages-first);need(Array.isArray(answer?.rows)&&answer.rows.length===count&&answer.next===(first+count===expected.pages?-1:first+count),'CBR index page');
   result.push(...answer.rows.map((p,i)=>checkedPage(p,first+i)));
  }
  need(new Set(result.map(p=>p.name)).size===result.length,'Duplicate page name');
  const byName=new Map(result.map(p=>[p.name,p]));return orderComicPages(result.map(p=>p.name)).map(name=>byName.get(name));
 });
 async function read(index,extra){
  check(extra);need(int(index,catalogue.length-1),'CBR page index');const p=catalogue[index];
  return withLease(async(args,current)=>{
   const bytes=new Uint8Array(p.size);
   for(let offset=0;offset<p.size;offset+=WINDOW){
    check(extra);need(current(),'CBR owner changed');const count=Math.min(WINDOW,p.size-offset);
    const grant=await secure.call('libraryCbrIssue',...args,p.ordinal,offset,count);
    need(UUID.test(grant?.token)&&grant.size===p.size,'CBR page range ticket');
    const block=await rangeBytes('/__native_cbr_page/',grant.token,offset,count,p.size,extra||ownerAbort.signal);
    need(block.byteLength===count&&current(),'CBR page bytes');bytes.set(block,offset);
   }
   const digest=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
   check(extra);need(digest===p.sha&&current(),'CBR page digest');
   return {name:p.name,width:p.width,height:p.height,blob:new Blob([bytes],{type:p.mime})};
  },extra);
 }
 return Object.freeze({pages:Object.freeze(catalogue.map(({name,width,height})=>Object.freeze({name,width,height}))),getPage(i,{signal:extra}={}){const task=queue.then(()=>read(i,extra));queue=task.catch(()=>{});return task;},close(){ownerAbort.abort();}});
}
