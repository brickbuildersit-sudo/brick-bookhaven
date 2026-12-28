// Actual staged adapter; transport mock reads verified synthetic spool files.
import assert from 'node:assert/strict';
import {readFileSync,openSync,readSync,closeSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
const [stage,spool]=process.argv.slice(2).map(x=>resolve(x));
const {openNativeCbrPages}=await import(pathToFileURL(join(stage,'assets/prototype/native-cbr-pages.mjs')));
const index=JSON.parse(readFileSync(join(spool,'index.json'),'utf8'));
const pages=index.entries.map((p,i)=>({ordinal:i,name:p.name,mime:'image/png',width:p.width,height:p.height,size:p.bytes,sha:p.sha256,file:p.file}));
const expected={pages:110,indexSha:'a60ab97bab82f19d304a66e2dfb5d0f5c266da5bd132dc9652fa8e140df7084b'};
let active=null,ticket=null,opens=0,closes=0,requests=0,bad='',live=true;
const owner=[1,randomUUID(),randomUUID(),randomUUID()];
function insistOwner(args){assert.deepEqual(args.slice(1,5),owner);assert.equal(args[0],active.handle);assert.equal(args[5],active.pack);}
const secure={async call(op,...args){
 if(op==='libraryCbrOpen'){assert.deepEqual(args,owner);assert.equal(active,null);opens++;active={handle:randomUUID(),pack:randomUUID(),...expected};return active;}
 insistOwner(args);
 if(op==='libraryCbrCatalogue'){const first=args[6];return {rows:pages.slice(first,first+32).map(({file,...p})=>p),next:first+32<pages.length?first+32:-1};}
 if(op==='libraryCbrIssue'){assert.equal(ticket,null);const [ordinal,offset,count]=args.slice(6);const p=pages[ordinal];assert(offset+count<=p.size);ticket={token:randomUUID(),p,offset,count};return {token:ticket.token,size:bad==='ticket'?p.size+1:p.size};}
 if(op==='libraryCbrClose'){closes++;active=null;ticket=null;return true;}
 throw Error('Unknown native op');
}};
async function rangeBytes(route,token,offset,count,total){
 assert.equal(route,'/__native_cbr_page/');assert.equal(token,ticket.token);assert.equal(offset,ticket.offset);assert.equal(count,ticket.count);assert.equal(total,ticket.p.size);assert(count<=4*1024*1024);requests++;
 const bytes=new Uint8Array(count),fd=openSync(join(spool,ticket.p.file),'r');
 try{assert.equal(readSync(fd,bytes,0,count,offset),count);}finally{closeSync(fd);}
 ticket=null;if(bad==='hash')bytes[0]^=1;if(bad==='stale')live=false;return bytes;
}
const adapter=await openNativeCbrPages({secure,access:action=>action(owner,()=>live),rangeBytes,expected});
assert.equal(adapter.pages.length,110);assert.equal(adapter.pages[0].name,'pages/1.png');assert.equal(adapter.pages[109].name,'pages/110.png');assert(adapter.pages.every(p=>!p.blob));
for(const i of [0,1,109]){const result=await adapter.getPage(i);assert.equal(result.name,'pages/'+(i+1)+'.png');assert.equal(result.blob.size,pages.find(p=>p.name===result.name).size);}
for(const mode of ['ticket','hash','stale']){bad=mode;live=true;await assert.rejects(adapter.getPage(0));assert.equal(active,null);}
bad='';live=true;const ac=new AbortController();ac.abort();await assert.rejects(adapter.getPage(0,{signal:ac.signal}));
adapter.close();await assert.rejects(adapter.getPage(0));assert.equal(opens,closes);assert.equal(active,null);
console.log('CBR_LAZY_PORT PASS exact first/second/last, metadata-only, ticket/hash/stale/abort/close, opens='+opens+' requests='+requests);
