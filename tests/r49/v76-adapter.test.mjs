import test from 'node:test';import assert from 'node:assert/strict';
import {serveDriveV2} from '../../backend/drive-v76-adapter.mjs';
const root='RootA',gift='RootB',folder='FolderA',v='2026-12-24T12:00:00.000Z';
const f=(id,name,mimeType,parent)=>({id,name,mimeType,parents:parent?[parent]:[],trashed:false,modifiedTime:v,version:'12',size:'10'});
const folders='application/vnd.google-apps.folder';
const db=new Map([f(root,'Berna',folders),f(gift,'Massiel',folders),f(folder,'Comics',folders,root),f('PdfA','Title.pdf','application/pdf',root),f('RarA','Comic.cbr','application/vnd.rar',folder),f('ZipA','Comic.cbz','application/zip',folder),f('Other','Gift.pdf','application/pdf',gift)].map(x=>[x.id,x]));
let requests=[],media=0;
function fakeFetch(url,init){
 assert.equal(init.redirect,'manual');assert.equal(init.cache,'no-store');assert.match(init.headers.Authorization,/Bearer synthetic-/);const u=new URL(url);assert.equal(u.origin,'https://www.googleapis.com');
 requests.push(u.pathname);
 if(u.pathname==='/drive/v3/files'){
  const parent=u.searchParams.get('q').match(/^'([^']+)' in parents/)[1],all=[...db.values()].filter(x=>x.parents.includes(parent));
  const second=u.searchParams.get('pageToken');return new Response(JSON.stringify({files:second?all.slice(1):all.slice(0,1),...(all.length>1&&!second?{nextPageToken:'nxt'}:{})}));
 }
 const id=u.pathname.split('/').at(-1),entry=db.get(id);
 if(!entry)return new Response(null,{status:404});
 if(u.searchParams.get('alt')==='media'){media++;const m=init.headers.Range.match(/^bytes=(\d+)-(\d+)$/);const [start,end]=m.slice(1).map(Number);return new Response(new Uint8Array(end-start+1),{status:206,headers:{'Content-Range':'bytes '+start+'-'+end+'/10','Content-Type':entry.mimeType}});}
 return new Response(JSON.stringify(entry));
}
const env={BOOKHAVEN_SESSION_SECRET:'synthetic-only-session-material'};
const deps={config:(e,r)=>({folder:r==='preview'?root:gift}),authorize:async(c)=>'synthetic-'+c.folder,fetcher:fakeFetch};
const call=(path,role='preview',headers={})=>serveDriveV2(new Request('https://example.invalid/__bookhaven/'+path,{headers}),env,Date.now(),role,deps);
test('host entry only v2, unauthenticated rejected, no content reads for catalog',async()=>{
 assert.equal(await call('catalog'),null);assert.equal((await call('v2/catalog',false)).status,404);
 const first=await (await call('v2/catalog')).json();assert.equal(first.folders[0].title,'Comics');
 const second=await (await call('v2/catalog?cursor='+first.nextCursor)).json();
 assert.match(second.books[0].legacyId,/^[a-f0-9]{40}$/);assert.match(second.books[0].modifiedTime,/Z\.v12$/);assert.equal(media,0);
 const legacyBytes=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.BOOKHAVEN_SESSION_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const legacyHex=Buffer.from(await crypto.subtle.sign('HMAC',legacyBytes,new TextEncoder().encode(JSON.stringify(['bookhaven-book-v2','preview',root,'PdfA'])))).toString('hex').slice(0,40);
 assert.equal(second.books[0].legacyId,legacyHex);
 const other=await (await call('v2/catalog','gift')).json();assert.equal(other.books[0].title,'Gift.pdf');
 assert.equal((await call('v2/catalog?folder='+first.folders[0].id,'gift')).status,404);
});
test('actual provider path, nested CBR ranged and moved/revision denied',async()=>{
 const first=await (await call('v2/catalog')).json();const nested=await(await call('v2/catalog?folder='+first.folders[0].id)).json();const rar=nested.books[0];assert.equal(rar.format,'cbr');assert.equal(rar.importable,true);
 const path='v2/file/'+rar.id+'?version='+encodeURIComponent(rar.modifiedTime);
 let r=await call(path,'preview',{Range:'bytes=0-3'});assert.equal(r.status,206);assert.equal(r.headers.get('Content-Type'),'application/vnd.comicbook-rar');assert.equal((await r.arrayBuffer()).byteLength,4);assert.equal(media,1);
 const item=db.get('RarA');item.parents=[gift];assert.equal((await call(path,'preview',{Range:'bytes=0-3'})).status,404);item.parents=[folder];item.version='13';
 assert.equal((await call(path,'preview',{Range:'bytes=0-3'})).status,409);assert.equal(media,1);
});
test('one guarded insertion reverses byte-for-byte; fail on changed auth anchor',async()=>{
 const {patchOriginal,restoreOriginal}=await import('../../backend/patch-original.mjs');
 const original='// synthetic module\n  const role = available(env, now) && await session(request, env, url.origin, now);\n  if (!role) return response(null, 404);\n  const driveResponse = await serveServerDrive(request, env, now, role, driveFetch);\n// legacy unchanged';
 const patched=patchOriginal(original);assert.equal(restoreOriginal(patched),original);
 assert.throws(()=>patchOriginal(original.replace('!role','false')));assert.throws(()=>patchOriginal(patched));assert.ok(patched.indexOf('if (!role)')<patched.indexOf('const v2Response'));assert.ok(patched.indexOf('const v2Response')<patched.indexOf('const driveResponse'));
});
