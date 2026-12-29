import test from 'node:test';import assert from 'node:assert/strict';
import https from 'node:https';import http from 'node:http';import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';import {execFileSync,spawn} from 'node:child_process';import {once} from 'node:events';
import {createHash} from 'node:crypto';import {createProductionRouter} from '../../christmas/production-entry.mjs';
import {serveDriveV2} from '../../backend/drive-v76-adapter.mjs';
const F='application/vnd.google-apps.folder',M='application/vnd.android.package-archive',base='/__bookhaven',up=base+'/updates/v1';
const epoch=Date.parse('2026-12-26T12:00:00Z'),version='2026-12-26T12:00:00Z',sha=x=>createHash('sha256').update(x).digest('hex');
const apk=Buffer.from('synthetic distribution bytes only'),book=Buffer.from('PK\x03\x04synthetic-CBZ'),cert='40cc0c167ed2cad09fc87b4b1ee5b81edefc0704e2d6950fbf74daf96e84ca39';
const release={packageName:'org.brick.bookhaven',certificateSha256:cert,versionCode:5055,versionName:'0.50.5',bytes:apk.length,sha256:sha(apk),notes:['Synthetic QA'],minSdk:26};
const env={BOOKHAVEN_SESSION_SECRET:'test-only-drive-secret-at-least-32-bytes',BOOKHAVEN_UPDATE_TOKEN_SECRET:'test-only-update-secret-at-least-32-bytes',BOOKHAVEN_UPDATE_RELEASE_JSON:JSON.stringify(release)};
const meta=(id,name,mimeType,parent,size=0)=>({id,name,mimeType,parents:parent?[parent]:[],trashed:false,size:String(size),modifiedTime:version,version:'7'});
const entries=new Map([meta('RoleA','Berna',F),meta('RoleB','Massiel',F),meta('AComic','A.cbz','application/zip','RoleA',book.length),meta('BComic','B.cbz','application/zip','RoleB',book.length)].map(m=>[m.id,m]));
const sessions=new Map([['qa-a','preview'],['qa-b','gift']]);let clock=epoch,enabled=true,upstreamCalls=0,mediaCalls=0,providerMode='ok';
const role=req=>sessions.get(req.headers.get('Cookie'))||null;
const nativeCookie='__Host-bookhaven=fixture-native';let nativeRequests=0,nativeLogout=0,nativePhase=false,nativeMediaBefore=0,nativeFailure=null;const nativeStatuses=[],nativeModes=[];
const config=(_,r)=>({folder:r==='preview'?'RoleA':'RoleB'}),authorize=async c=>'fixture-only-'+c.folder;
function rangeReply(item,bytes,opts){
 mediaCalls++;if(nativePhase)nativeModes.push(providerMode);const m=/^bytes=(\d+)-(\d+)$/.exec(opts.headers.Range);assert(m);const a=+m[1],b=+m[2],chunk=bytes.subarray(a,b+1);
 if(providerMode==='redirect')return new Response(null,{status:302,headers:{Location:'https://never-contact.invalid'}});
 const h={'Content-Type':item.mimeType,'Content-Range':`bytes ${a}-${b}/${bytes.length}`,'Content-Length':String(chunk.length)};
 if(providerMode==='encoding')h['Content-Encoding']='gzip';if(providerMode==='length')h['Content-Length']=String(chunk.length+1);
 if(providerMode==='range')h['Content-Range']='bytes 0-1/999';if(providerMode==='mime')h['Content-Type']='text/html';
 if(providerMode==='changed')item.version='8';
 return new Response(providerMode==='short'?chunk.subarray(1):chunk,{status:206,headers:h});
}
async function fakeProvider(raw,opts){
 upstreamCalls++;const u=new URL(raw);assert.equal(u.origin,'https://www.googleapis.com');assert.equal(opts.redirect,'manual');assert.equal(opts.cache,'no-store');assert.match(opts.headers.Authorization,/^Bearer fixture-only-Role[AB]$/);
 const folder=opts.headers.Authorization.endsWith('RoleA')?'RoleA':'RoleB';
 const item={id:'QAAPK',name:'BookHaven-'+JSON.parse(env.BOOKHAVEN_UPDATE_RELEASE_JSON).versionCode+'.apk',mimeType:M,parents:['RoleB'],size:String(apk.length),sha256Checksum:providerMode==='badmeta'?'a'.repeat(64):sha(apk),trashed:false,capabilities:{canDownload:true}};
 if(u.pathname==='/drive/v3/files'){
  const q=u.searchParams.get('q');assert(q.startsWith("'"+folder+"' in parents"));
  return Response.json({files:q.includes('BookHaven-')?[item]:[...entries.values()].filter(f=>f.parents.includes(folder))});
 }
 const id=u.pathname.split('/').at(-1);if(id==='QAAPK'){assert.equal(folder,'RoleB');assert.equal(u.searchParams.get('alt'),'media');return rangeReply(item,apk,opts);}
 const f=entries.get(id);if(!f)return new Response(null,{status:404});return u.searchParams.has('alt')?rangeReply(f,book,opts):Response.json(f);
}
const router=createProductionRouter({requireLimiter:true,deniedArt:{deniedSceneUrl:'/christmas/assets/denied-scene.webp',hatRestUrl:'/christmas/assets/hat-rest.webp',hatMotionUrl:'/christmas/assets/hat-reaction.webm',hatMotionMp4Url:'/christmas/assets/hat-reaction.mp4'},available:()=>enabled,session:role,config,authorize,clock:()=>clock,release:epoch-1,fetcher:fakeProvider,handle:async(req,e,now,fetcher)=>{
 if(nativePhase&&req.method==='POST'&&new URL(req.url).pathname===base+'/login'){
  assert.equal(req.headers.get('Origin'),'https://brick-bookhaven.brick-ai-os.workers.dev');
  assert.equal(req.headers.get('Cookie'),null);
  const body=await req.text(),m=/^password=fixture-password-(ok|encoding|redirect|range|length|short|mime)$/.exec(body);
  if(!m)return new Response(null,{status:404});providerMode=m[1];sessions.set(nativeCookie,'preview');
  return new Response(null,{status:303,headers:{Location:'/', 'Set-Cookie':nativeCookie+'; Path=/; Secure; HttpOnly; SameSite=Strict'}});
 }
 if(nativePhase&&req.method==='POST'&&new URL(req.url).pathname===base+'/logout'&&req.headers.get('Cookie')===nativeCookie){
  sessions.delete(nativeCookie);nativeLogout++;providerMode='ok';return new Response(null,{status:200});
 }
 const current=enabled&&role(req);if(!current)return new Response(null,{status:404});
 return await serveDriveV2(req,e,now,current,{config,authorize,fetcher})||new Response(null,{status:404});
}});
function listener(origin){return async (req,res)=>{
 try{
  if(!req.url.startsWith('/')||req.url.startsWith('//')||req.headers.host!==new URL(origin()).host){res.writeHead(400).end();return;}
  const url=new URL(req.url,origin());const options={method:req.method,headers:req.headers};
  if(req.method==='POST'){let size=0;const data=[];for await(const chunk of req){size+=chunk.length;if(size>4096){res.writeHead(413).end();return;}data.push(chunk);}options.body=Buffer.concat(data);}
  if(nativePhase){nativeRequests++;assert.equal(req.headers.origin,'https://brick-bookhaven.brick-ai-os.workers.dev');assert.equal(req.headers['accept-encoding'],'identity');assert(url.pathname.startsWith(base+'/'));}
  const r=await router(new Request(url,options),env);if(nativePhase)nativeStatuses.push(r.status);
  res.writeHead(r.status,Object.fromEntries(r.headers));if(req.method==='HEAD'||!r.body){res.end();return;}
  for await (const data of r.body){if(!res.write(data))await once(res,'drain');}res.end();
 }catch(error){if(nativePhase)nativeFailure=error;if(!res.headersSent)res.writeHead(500);res.end();}
};}
async function listen(server){server.listen(0,'127.0.0.1');await once(server,'listening');return server.address().port;}
function call(port,ca,path,headers={},method='GET',transport=https){return new Promise((resolve,reject)=>{
 const req=transport.request({host:'127.0.0.1',port,path,method,headers:{Host:`localhost:${port}`,...headers},servername:'localhost',ca,rejectUnauthorized:true,agent:false,timeout:5000},res=>{
  let n=0;const chunks=[];res.on('data',d=>{n+=d.length;if(n>1024*1024)req.destroy(Error('QA response cap'));else chunks.push(d);});res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));res.on('error',reject);
 });req.on('timeout',()=>req.destroy(Error('QA timeout')));req.on('error',reject);req.end();
});}
const json=r=>JSON.parse(r.body.toString('utf8'));const privacy=r=>{assert.match(r.headers['cache-control'],/no-store/);assert.equal(r.headers['x-content-type-options'],'nosniff');assert.equal(r.headers['access-control-allow-origin'],undefined);};
function noSecret(r){assert.doesNotMatch(JSON.stringify(r.headers)+r.body.toString('utf8'),/test-only-drive-secret|test-only-update-secret|fixture-only-Role|QAAPK/);}
let statusChecks=0;
function status(r,want){statusChecks++;assert.equal(r.status,want);noSecret(r);return r;}
test('G17 actual loopback TLS Worker-router traffic (fixture auth/provider, not Cloudflare host)',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'bh-g17-tls-'));let secure,plain;
 try{
  execFileSync(process.env.BOOKHAVEN_OPENSSL||'openssl',['req','-x509','-newkey','rsa:2048','-sha256','-days','1','-nodes','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost','-keyout',join(tmp,'key.pem'),'-out',join(tmp,'cert.pem')],{stdio:'ignore'});
  const ca=readFileSync(join(tmp,'cert.pem')),key=readFileSync(join(tmp,'key.pem'));let origin,plainOrigin;
  secure=https.createServer({key,cert:ca,minVersion:'TLSv1.2'},listener(()=>origin));const port=await listen(secure);origin=`https://localhost:${port}`;
  plain=http.createServer(listener(()=>plainOrigin));const hp=await listen(plain);plainOrigin=`http://localhost:${hp}`;
  const request=(path,h={},method='GET')=>call(port,ca,path,h,method),A={Cookie:'qa-a'},B={Cookie:'qa-b'};
  await assert.rejects(call(port,undefined,up+'/latest'),/self-signed|certificate/i);
  status(await call(hp,null,up+'/latest',{},'GET',http),404);status(await request(up+'/latest',{Host:'wrong.invalid'}),400);
  const before=upstreamCalls;
  status(await request(base+'/login',{},'POST'),503);env.GIFT_LOGIN_LIMIT={limit:async()=>({success:false})};
  const limited=status(await request(base+'/login',{},'POST'),429);privacy(limited);assert.equal(limited.headers['retry-after'],'60');assert.match(limited.headers['content-security-policy'],/frame-ancestors 'none'/);
  env.GIFT_LOGIN_LIMIT={limit:async()=>{throw Error('synthetic limiter unavailable');}};status(await request(base+'/login',{},'POST'),503);
  delete env.GIFT_LOGIN_LIMIT;

  for(const h of [{},{'X-Role':'gift'},{Cookie:'untrusted'}])status(await request(base+'/v2/catalog',h),404);
  status(await request(up+'/enroll',{...A,Origin:'https://wrong.invalid'},'POST'),404);status(await request(up+'/enroll',{...A,Origin:origin,Authorization:'Bearer forged'},'POST'),404);
  status(await request(up+'/latest'),401);status(await request(up+'/enroll',{Origin:origin},'POST'),404);assert.equal(upstreamCalls,before);
  const grant=status(await request(up+'/enroll',{...A,Origin:origin},'POST'),200);privacy(grant);const token=json(grant).token,auth={Authorization:'Bearer '+token};assert.equal(typeof token,'string');
  const forged=token.split('.')[0]+'.'+'A'.repeat(43);status(await request(up+'/latest',{Authorization:'Bearer '+forged}),401);
  const latest=status(await request(up+'/latest',auth),200);privacy(latest);assert.equal(json(latest).sha256,sha(apk));const path=json(latest).downloadPath;
  const foreign=status(await request(up+'/latest',{...auth,Origin:'https://wrong.invalid'}),200);privacy(foreign);console.log('RESIDUAL: bearer-authenticated latest is not origin-bound; no permissive CORS header.');
  const head=status(await request(path,auth,'HEAD'),200);privacy(head);assert.equal(head.body.length,0);assert.equal(+head.headers['content-length'],apk.length);
  const bytes=status(await request(path,{...auth,Range:'bytes=2-7'}),206);privacy(bytes);assert.equal(bytes.headers['content-range'],`bytes 2-7/${apk.length}`);assert.deepEqual(bytes.body,apk.subarray(2,8));
  assert.deepEqual(status(await request(path,auth),200).body,apk);
  let n=upstreamCalls;status(await request(path+'?id=QAAPK',auth),404);status(await request(path,auth,'POST'),405);status(await request(path,{...auth,Range:'bytes=0-1,4-5'}),416);assert.equal(upstreamCalls,n);
  providerMode='badmeta';status(await request(path,auth),404);providerMode='ok';
  for(const mode of ['redirect','encoding','range','length','short','mime']){providerMode=mode;const bad=status(await request(path,auth),502);assert.equal(bad.body.length,0);}
  providerMode='ok';env.BOOKHAVEN_UPDATE_RELEASE_JSON=JSON.stringify({...release,versionCode:5056});n=upstreamCalls;status(await request(path,auth),404);assert.equal(upstreamCalls,n);env.BOOKHAVEN_UPDATE_RELEASE_JSON=JSON.stringify(release);
  const cat=status(await request(base+'/v2/catalog',A),200);privacy(cat);const row=json(cat).books[0];assert.equal(row.title,'A.cbz');const file=base+'/v2/file/'+row.id+'?version='+encodeURIComponent(row.modifiedTime);
  const r=status(await request(file,{...A,Range:'bytes=0-3'}),206);privacy(r);assert.deepEqual(r.body,book.subarray(0,4));
  const other=status(await request(base+'/v2/catalog',B),200);privacy(other);const brow=json(other).books[0];assert.equal(brow.title,'B.cbz');assert.notEqual(brow.id,row.id);const bpath=base+'/v2/file/'+brow.id+'?version='+encodeURIComponent(brow.modifiedTime);status(await request(bpath,{...A,Range:'bytes=0-3'}),404);assert.deepEqual(status(await request(bpath,{...B,Range:'bytes=0-3'}),206).body,book.subarray(0,4));
  n=mediaCalls;status(await request(file,{...B,Range:'bytes=0-3'}),404);status(await request(file,{Range:'bytes=0-3'}),404);status(await request(file+'&version=duplicate',{...A,Range:'bytes=0-3'}),400);
  for(const Range of ['bytes=-4','bytes=1-','bytes=0-1,4-5','bytes=999-1000'])status(await request(file,{...A,Range}),416);assert.equal(mediaCalls,n);
  for(const mode of ['redirect','encoding','range','length','short','mime']){providerMode=mode;status(await request(file,{...A,Range:'bytes=0-3'}),502);}
  providerMode='changed';status(await request(file,{...A,Range:'bytes=0-3'}),409);providerMode='ok';entries.get('AComic').version='7';entries.get('AComic').parents=['RoleB'];n=mediaCalls;status(await request(file,{...A,Range:'bytes=0-3'}),404);assert.equal(mediaCalls,n);entries.get('AComic').parents=['RoleA'];
  if(process.env.BOOKHAVEN_NATIVE_WORKER_TLS_CLASSPATH){
   nativePhase=true;nativeMediaBefore=mediaCalls;env.GIFT_LOGIN_LIMIT={limit:async()=>({success:true})};
   const child=spawn(process.env.BOOKHAVEN_NATIVE_WORKER_TLS_JAVA||'java',['-Dsun.net.http.allowRestrictedHeaders=true','-cp',process.env.BOOKHAVEN_NATIVE_WORKER_TLS_CLASSPATH,'org.brick.bookhaven.r13.OriginalDriveWorkerTlsTest',String(port),join(tmp,'cert.pem'),brow.id,brow.modifiedTime],{stdio:['ignore','inherit','inherit']});
   const timer=setTimeout(()=>child.kill(),60000);let code;try{[code]=await once(child,'exit');}finally{clearTimeout(timer);nativePhase=false;providerMode='ok';delete env.GIFT_LOGIN_LIMIT;entries.get('AComic').version='7';}
   assert.equal(code,0,'native JVM loopback child');assert.equal(nativeLogout,7);assert.equal(sessions.has(nativeCookie),false);assert.equal(nativeFailure,null,'actual native listener failure');assert.equal(nativeRequests,37);assert.equal(mediaCalls-nativeMediaBefore,13);assert.deepEqual(nativeModes,['ok',...['encoding','redirect','range','length','short','mime'].flatMap(m=>[m,m])]);assert.equal(nativeStatuses.filter(s=>s===206).length,1);assert.equal(nativeStatuses.filter(s=>s===404).length,1);assert.equal(nativeStatuses.filter(s=>s===502).length,12);assert.equal(nativeStatuses.filter(s=>s===303).length,8);assert.equal(nativeStatuses.filter(s=>s===200).length,15);
   console.log('PASS native JVM actual router socket requests='+nativeRequests+' logout='+nativeLogout+' provider media='+String(mediaCalls-nativeMediaBefore));
  }
  sessions.delete('qa-a');n=upstreamCalls;status(await request(file,{...A,Range:'bytes=0-3'}),404);status(await request(base+'/v2/catalog',A),404);assert.equal(upstreamCalls,n);
  // Deliberate current design: a durable update bearer is not tied to the fixture session.
  status(await request(up+'/latest',auth),200);console.log('RESIDUAL: update bearer survives session logout until expiry/global rotation; no per-token revocation.');
  enabled=false;status(await request(up+'/latest',auth),404);enabled=true;
  const originalSecret=env.BOOKHAVEN_UPDATE_TOKEN_SECRET;env.BOOKHAVEN_UPDATE_TOKEN_SECRET='rotated-fixture-secret-at-least-32-bytes';status(await request(up+'/latest',auth),401);env.BOOKHAVEN_UPDATE_TOKEN_SECRET=originalSecret;
  clock+=91*86400e3;status(await request(up+'/latest',auth),401);assert.equal(upstreamCalls,n);
  console.log('PASS '+statusChecks+' HTTP status-oracle checks plus certificate rejection; authenticated TLS, untrusted certificate, HTTP denial, host/origin/session/bearer negatives, cross-role Drive, exact byte range, hostile provider, metadata/version and key/expiry controls.');
 }finally{for(const server of [secure,plain])if(server)await new Promise(resolve=>server.close(resolve));rmSync(tmp,{recursive:true,force:true});}
});
