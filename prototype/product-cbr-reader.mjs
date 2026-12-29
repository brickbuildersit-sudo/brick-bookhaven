import {hashProductBlob} from './product-sha256-stream.mjs';
const need=(v,m)=>{if(!v)throw Error(m);};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const sha=/^[a-f0-9]{64}$/;
const same=(a,b)=>a.entryId===b.entryId&&a.incarnation===b.incarnation&&a.source.id===b.source.id&&a.source.sha===b.source.sha&&a.source.size===b.source.size;
function validatePage(p,ordinal){
 need(p.ordinal===ordinal&&typeof p.name==='string'&&['image/png','image/jpeg','image/webp'].includes(p.mime)&&Number.isInteger(p.width)&&p.width>0&&Number.isInteger(p.height)&&p.height>0&&p.width*p.height<=40000000&&Number.isInteger(p.size)&&p.size>0&&p.size<=22*1024*1024&&sha.test(p.sha),'Índice CBR inválido.');
}
/** Actual native CBR page source: existing verified pack, page-specific handle only.
 * Future range requests after confirmed native revision rebind exact owner; no stale replay. */
export async function openProductCbr({host,book,resolveCurrent}){
 let owner=book,bound,rows,closed=false,tail=Promise.resolve();
 async function readIndex(next){
  const index=[];let from=0;
  while(from!==-1){const page=await host.call('catalogCbrList',next.handle,from);
   need(Array.isArray(page.rows)&&page.rows.length>0&&page.rows.length<=32,'Índice CBR vacío.');page.rows.forEach((p,i)=>validatePage(p,from+i));
   index.push(...page.rows);need(index.length<=next.pages&&Number.isInteger(page.next)&&(page.next===-1||page.next===from+page.rows.length),'Orden CBR inválido.');from=page.next;
  }
  need(index.length===next.pages,'Páginas CBR incompletas.');return index;
 }
 async function bind(){
  need(!closed,'Cómic cerrado.');const current=resolveCurrent();need(current?.book&&same(owner,current.book),'Fuente CBR cambió.');
  if(bound&&bound.revision===current.revision)return;
  const next=await host.call('catalogOpenCbr',current.revision,owner.entryId,owner.incarnation,owner.source.id);
  need(uuid.test(next.handle)&&next.revision===current.revision&&Number.isInteger(next.pages)&&next.pages>=1&&next.pages<=1000&&sha.test(next.indexSha),'Recibo CBR inválido.');
  const index=await readIndex(next);if(rows)need(bound.indexSha===next.indexSha&&JSON.stringify(rows)===JSON.stringify(index),'Índice CBR cambió.');
  rows=index;bound=next;
 }
 await bind();
 return {pages:Object.freeze(rows.map(({name,width,height})=>Object.freeze({name,width,height}))),
  getPage(index,{signal}={}){const result=tail.then(async()=>{
   need(!signal?.aborted&&Number.isInteger(index)&&index>=0&&index<rows.length,'Página CBR inválida.');await bind();const p=rows[index],r=bound.revision;
   const ticket=await host.call('catalogCbrPage',bound.handle,index,r);
   need(uuid.test(ticket.handle)&&ticket.revision===r&&ticket.ordinal===index&&ticket.size===p.size,'Recibo de página CBR inválido.');
   const bytes=new Uint8Array(p.size);for(let offset=0;offset<p.size;offset+=524288){need(!closed&&!signal?.aborted,'Lectura cancelada.');const count=Math.min(524288,p.size-offset),part=await host.readRange({purpose:'comicPage',handle:ticket.handle,revision:r,offset,count,signal});need(part instanceof Uint8Array&&part.length===count,'Página CBR incompleta.');bytes.set(part,offset);}
   need(resolveCurrent().revision===r,'Página CBR obsoleta.');const blob=new Blob([bytes],{type:p.mime});need(await hashProductBlob(blob,{signal})===p.sha,'Página CBR alterada.');return {name:p.name,width:p.width,height:p.height,blob};
  });tail=result.catch(()=>{});return result;},
  close(){closed=true;if(bound&&resolveCurrent()?.revision===bound.revision)void host.call('catalogCloseCbr',bound.handle).catch(()=>{});}
 };
}
