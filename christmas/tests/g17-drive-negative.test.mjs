import test from 'node:test';import assert from 'node:assert/strict';
import {serveDriveV2} from '../../backend/drive-v76-adapter.mjs';
const F='application/vnd.google-apps.folder',V='2026-12-26T12:00:00Z';
function fixture(){
 const meta=(id,name,mimeType,parent,size=12)=>({id,name,mimeType,parents:parent?[parent]:[],trashed:false,size:String(size),modifiedTime:V,version:'7'});
 const db=new Map([meta('RoleA','Berna',F),meta('RoleB','Massiel',F),meta('ShelfA','Ficción',F,'RoleA'),meta('AComic','A.cbz','application/zip','RoleA'),meta('BComic','B.cbr','application/vnd.rar','RoleB')].map(x=>[x.id,x]));
 let clock=Date.parse(V),media=0,calls=0,mode='ok',role='preview',authCalls=0;
 const fake=async(raw,init)=>{
  calls++;const u=new URL(raw);assert.equal(u.origin,'https://www.googleapis.com');assert.equal(init.redirect,'manual');assert.equal(init.cache,'no-store');
  const root=init.headers.Authorization==='Bearer fixture-a'?'RoleA':'RoleB';
  if(u.pathname==='/drive/v3/files'){
   const parent=u.searchParams.get('q').match(/^'([^']+)' in parents/)[1];const all=[...db.values()].filter(x=>x.parents.includes(parent));
   assert.equal(u.searchParams.get('pageSize'),'50');return Response.json({files:u.searchParams.has('pageToken')?all.slice(1):all.slice(0,1),...(!u.searchParams.has('pageToken')&&all.length>1?{nextPageToken:'page2'}:{})});
  }
  const item=db.get(u.pathname.split('/').at(-1));if(!item)return new Response(null,{status:404});
  if(u.searchParams.has('alt')){
   media++;let [start,end]=init.headers.Range.match(/^bytes=(\d+)-(\d+)$/).slice(1).map(Number),size=+item.size,count=end-start+1;
   if(mode==='redirect')return new Response(null,{status:302,headers:{Location:'https://external.invalid/file'}});
   if(mode==='changed'){item.version='8';}
   const range=mode==='range'?'bytes 0-1/999':'bytes '+start+'-'+end+'/'+size;
   return new Response(new Uint8Array(mode==='long'?count+1:mode==='short'?count-1:count),{status:mode==='full'?200:206,headers:{'Content-Type':mode==='mime'?'text/html':item.mimeType,'Content-Range':range,...(mode==='encoding'?{'Content-Encoding':'gzip'}:{}),...(mode==='length'?{'Content-Length':String(count+1)}:{})}});
  }
  return Response.json(item);
 };
 const env={BOOKHAVEN_SESSION_SECRET:'synthetic-never-production-secret'};
 const deps={config:(_,r)=>({folder:r==='preview'?'RoleA':'RoleB'}),authorize:async c=>{authCalls++;return c.folder==='RoleA'?'fixture-a':'fixture-b'},fetcher:fake};
 const call=(path,headers={},method='GET')=>serveDriveV2(new Request('https://synthetic.invalid/__bookhaven/'+path,{method,headers}),env,clock,role,deps);
 const catalog=async()=>{const p=await(await call('v2/catalog')).json(),q=await(await call('v2/catalog?cursor='+p.nextCursor)).json();return {p,q,id:q.books[0],path:'v2/file/'+q.books[0].id+'?version='+encodeURIComponent(q.books[0].modifiedTime)};};
 return {call,catalog,db,setRole:r=>role=r,setMode:m=>mode=m,advance:()=>clock+=16*60_000,stats:()=>({media,calls,authCalls})};
}
test('G17-DR01 no-auth and methods rejected; v1 delegation intact; catalog does not transfer books',async()=>{
 const f=fixture();f.setRole(null);assert.equal((await f.call('v2/catalog')).status,404);assert.equal(f.stats().authCalls,0);
 f.setRole('preview');assert.equal((await f.call('v2/catalog',{},'POST')).status,405);assert.equal(f.stats().authCalls,0);assert.equal(await f.call('catalog'),null);
 const {p,q}=await f.catalog();assert.equal(p.folders[0].title,'Ficción');assert.equal(q.books[0].format,'cbz');assert.equal(f.stats().media,0);
});
test('G17-DR02 opaque handle, role, cursor expiry, query multiplicity, ancestry',async()=>{
 const f=fixture(),{p,id,path}=await f.catalog();
 const cursor=p.nextCursor;assert.equal((await f.call('v2/catalog?cursor='+cursor+'&cursor='+cursor)).status,400);
 assert.equal((await f.call('v2/catalog?folder='+p.folders[0].id+'&cursor='+cursor)).status,400);
 const tampered=id.id.slice(0,8)+(id.id[8]==='A'?'B':'A')+id.id.slice(9);
 assert.equal((await f.call('v2/file/'+tampered+'?version='+id.modifiedTime,{Range:'bytes=0-3'})).status,404);
 f.setRole('gift');assert.equal((await f.call(path,{Range:'bytes=0-3'})).status,404);assert.equal((await f.call('v2/catalog?cursor='+cursor)).status,404);
 f.setRole('preview');f.advance();assert.equal((await f.call('v2/catalog?cursor='+cursor)).status,400);
 for(const parents of [['RoleB'],['RoleA','RoleB'],['AComic']]){f.db.get('AComic').parents=parents;assert.equal((await f.call(path,{Range:'bytes=0-3'})).status,404);}
 f.db.get('AComic').parents=['RoleA'];f.db.get('AComic').trashed=true;assert.equal((await f.call(path,{Range:'bytes=0-3'})).status,404);assert.equal(f.stats().media,0);
});
test('G17-DR03 byte cap, malformed range, wrong upstream media, redirect and revision',async()=>{
 const f=fixture(),{path}=await f.catalog();
 for(const Range of ['bytes=-4','bytes=1-','bytes=0-12','bytes=0-1,4-5','bytes=9-2','bytes=999999999999999999-999999999999999999'])assert.equal((await f.call(path,{Range})).status,416);
 assert.equal((await f.call(path)).status,416);assert.equal(f.stats().media,0);
 for(const mode of ['redirect','range','full','mime','long','short']){f.setMode(mode);assert.equal((await f.call(path,{Range:'bytes=0-3'})).status,502,mode);}
 f.setMode('ok');const r=await f.call(path,{Range:'bytes=0-3'});assert.equal(r.status,206);assert.equal((await r.arrayBuffer()).byteLength,4);assert.match(r.headers.get('Cache-Control'),/no-store/);
 f.setMode('changed');assert.equal((await f.call(path,{Range:'bytes=0-3'})).status,409);
 const before=f.stats().media;assert.equal((await f.call(path,{Range:'bytes=0-3'})).status,409);assert.equal(f.stats().media,before);
});

test('G17-DR04 encoded or mismatched upstream length rejected (proposed hardening)',async()=>{
 const f=fixture(),{path}=await f.catalog();
 for(const mode of ['encoding','length']){f.setMode(mode);assert.equal((await f.call(path,{Range:'bytes=0-3'})).status,502,mode);}
});
