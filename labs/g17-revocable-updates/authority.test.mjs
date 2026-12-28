import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {mkdtempSync,readFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import https from 'node:https';import {once} from 'node:events';import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';import {createHash} from 'node:crypto';
import {createRevocableUpdates} from './revocable-router.mjs';import {SqliteGrants} from './sqlite-grants.mjs';
const runChild=promisify(execFile);
const root='/__bookhaven/updates/v1',now=Date.parse('2026-12-26T00:00:00Z'),sha=s=>createHash('sha256').update(s).digest('hex');
const a={key:sha('synthetic-A'),epoch:1,role:'preview'},b={key:sha('synthetic-B'),epoch:1,role:'gift'},race={key:sha('synthetic-race'),epoch:1,role:'preview'};
const manifest={packageName:'org.brick.bookhaven',certificateSha256:'40cc0c167ed2cad09fc87b4b1ee5b81edefc0704e2d6950fbf74daf96e84ca39',versionCode:5055,versionName:'0.50.5',bytes:4,sha256:sha('QAQA'),notes:['Synthetic'],minSdk:26};
const env={BOOKHAVEN_UPDATE_TOKEN_SECRET:'fixture-only-at-least-32-byte-secret',BOOKHAVEN_UPDATE_RELEASE_JSON:JSON.stringify(manifest)};
function call(port,cert,path,headers={},method='GET'){return new Promise((resolve,reject)=>{const req=https.request({host:'127.0.0.1',port,servername:'localhost',path,method,headers:{Host:`localhost:${port}`,...headers},ca:cert,rejectUnauthorized:true,agent:false,timeout:5000},res=>{
 let n=0;const parts=[];res.on('data',d=>{n+=d.length;if(n>64*1024)req.destroy(Error('response cap'));else parts.push(d);});res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(parts)}));res.on('error',reject);
 });req.on('timeout',()=>req.destroy(Error('timeout')));req.on('error',reject);req.end();});}
const bearer=token=>({Authorization:'Bearer '+token});
const check=(r,status)=>{assert.equal(r.status,status);assert.match(r.headers['cache-control'],/no-store/);assert.equal(r.headers['access-control-allow-origin'],undefined);assert.doesNotMatch(r.body.toString(),/fixture-only-at-least/);return r;};
test('real TLS + SQLite revocable grant overlay, same existing update contract',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'bh-g17-grants-'));let server,store,other;
 try{
  const db=join(dir,'synthetic.sqlite');store=new SqliteGrants(db);other=new SqliteGrants(db);for(const x of [a,b,race])assert(store.createSession(x.key,x.role));
  let clock=now,enabled=true,media=0,origin;
  const sessionIdentity=req=>{const cookie=req.headers.get('Cookie');if(cookie==='qa-race'){assert(other.revokeSession(race.key,race.epoch));return race;}return cookie==='qa-a'?a:cookie==='qa-b'?b:null;};
  const make=()=>createRevocableUpdates({previewOnly:false,available:()=>enabled,clock:()=>clock,release:now-1,config:()=>{throw Error('no real provider')},authorize:()=>{throw Error('no real credentials')},serve:async()=>{media++;return new Response('QAQA',{headers:{'Cache-Control':'private, no-store'}})}},{sessionIdentity,grants:store});
  let router=make();execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-days','1','-nodes','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem')],{stdio:'ignore'});
  const cert=readFileSync(join(dir,'cert.pem'));server=https.createServer({key:readFileSync(join(dir,'key.pem')),cert,minVersion:'TLSv1.2'},async(req,res)=>{
   try{const u=new URL(req.url,origin);assert.equal(u.origin,origin);const r=await router(new Request(u,{method:req.method,headers:req.headers}),env);res.writeHead(r.status,Object.fromEntries(r.headers));res.end(r.body?Buffer.from(await r.arrayBuffer()):undefined);}catch{res.writeHead(500).end();}
  });server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;origin='https://localhost:'+port;
  const request=(p,h={},method='GET')=>call(port,cert,root+p,h,method);
  const enroll=async cookie=>JSON.parse(check(await request('/enroll',{Cookie:cookie,Origin:origin},'POST'),200).body).token;
  const one=await enroll('qa-a'),two=await enroll('qa-a'),three=await enroll('qa-b');assert(one!==two&&two!==three);
  check(await request('/latest',bearer(one)),200);check(await request('/latest',{...bearer(one),Origin:'https://wrong.invalid'}),404);
  check(await request('/latest',bearer('A.B'.padEnd(45,'C'))),401);check(await request('/enroll',{Cookie:'qa-race',Origin:origin},'POST'),503);
  check(await request('/revoke',bearer(one),'GET'),405);check(await request('/revoke',{...bearer(one),Origin:'https://wrong.invalid'},'POST'),404);
  check(await request('/revoke',bearer(one),'POST'),204);check(await request('/revoke',bearer(one),'POST'),401);check(await request('/apk/5055',bearer(one)),401);assert.equal(media,0);
  check(await request('/latest',bearer(two)),200);check(await request('/latest',bearer(three)),200);
  assert(other.revokeSession(a.key,1));assert(!store.createSession(a.key,a.role));assert(!store.register({key:sha('late'),identity:a,now,expiresAt:now+1000}));
  check(await request('/latest',bearer(two)),401);check(await request('/apk/5055',bearer(two)),401);assert.equal(media,0);check(await request('/latest',bearer(three)),200);
  // Exact digest is stored, not raw credential. New connections see both revocations.
  const inspect=new DatabaseSync(db);const rows=inspect.prepare('SELECT key,session_key,revoked FROM grants ORDER BY key').all();inspect.close();assert(rows.some(x=>x.key===sha(one)&&x.revoked===1));assert(!JSON.stringify(rows).includes(one));
  store.close();other.close();store=new SqliteGrants(db);other=new SqliteGrants(db);router=make();
  check(await request('/latest',bearer(one)),401);check(await request('/latest',bearer(two)),401);check(await request('/latest',bearer(three)),200);
  assert.equal(check(await request('/apk/5055',bearer(three)),200).body.toString(),'QAQA');assert.equal(media,1);
  const secret=env.BOOKHAVEN_UPDATE_TOKEN_SECRET;env.BOOKHAVEN_UPDATE_TOKEN_SECRET='rotated-fixture-only-at-least-32-bytes';check(await request('/latest',bearer(three)),401);env.BOOKHAVEN_UPDATE_TOKEN_SECRET=secret;
  enabled=false;check(await request('/latest',bearer(three)),404);enabled=true;clock+=91*86400e3;check(await request('/latest',bearer(three)),401);assert.equal(media,1);
  store.close();store=null;check(await request('/latest',bearer(three)),503);
  console.log('PASS actual HTTPS + persisted SQLite: token-specific and session-epoch revoke, cross-role isolation, stale mint denial, cold recovery, origin and key/expiry, storage failure closed.');
 }finally{if(server)await new Promise(resolve=>server.close(resolve));if(store)store.close();if(other)other.close();rmSync(dir,{recursive:true,force:true});}
});
test('atomic conditional registration, bounded active grant count, stale and collision denied across two real connections',()=>{
 const dir=mkdtempSync(join(tmpdir(),'bh-g17-grants-cas-'));const path=join(dir,'test.sqlite'),x=new SqliteGrants(path),y=new SqliteGrants(path);
 try{assert(x.createSession(a.key,a.role));for(let i=0;i<8;i++)assert((i%2?x:y).register({key:sha('k'+i),identity:a,now,expiresAt:now+1000}));assert(!x.register({key:sha('overflow'),identity:a,now,expiresAt:now+1000}));assert(y.revokeToken(sha('k0'),now));assert(!x.register({key:sha('k1'),identity:a,now,expiresAt:now+1000}));assert(x.register({key:sha('replacement'),identity:a,now,expiresAt:now+1000}));assert(!y.register({key:sha('wrong-role'),identity:{...a,role:'gift'},now,expiresAt:now+1000}));assert(y.revokeSession(a.key,1));assert(!x.active(sha('replacement'),now));assert(!x.register({key:sha('stale'),identity:a,now,expiresAt:now+1000}));}finally{x.close();y.close();rmSync(dir,{recursive:true,force:true});}
});

test('revocation during asynchronous provider response or streaming denies subsequent bytes',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'bh-g17-grants-stream-'));const db=join(dir,'qa.sqlite'),x=new SqliteGrants(db),y=new SqliteGrants(db);let cancelled=0,entered=0;
 try{
  assert(x.createSession(a.key,a.role));let releaseProvider,providerStarted;
  const waiting=new Promise(r=>releaseProvider=r),started=new Promise(r=>providerStarted=r);let delayed=true;
  const router=createRevocableUpdates({previewOnly:false,available:()=>true,clock:()=>now,release:now-1,serve:async()=>{
   if(delayed){providerStarted();await waiting;}
   return new Response(new ReadableStream({pull(c){entered++;c.enqueue(new Uint8Array([entered]));},cancel(){cancelled++;}},{highWaterMark:0}));
  }},{sessionIdentity:()=>a,grants:x});
  const origin='https://synthetic.invalid',call=(p,h={},method='GET')=>router(new Request(origin+root+p,{method,headers:h}),env);
  const enroll=async()=>{const r=await call('/enroll',{Origin:origin},'POST');assert.equal(r.status,200);return (await r.json()).token;};
  const first=await enroll(),pending=call('/apk/5055',bearer(first));await started;assert(y.revokeToken(sha(first),now));releaseProvider();assert.equal((await pending).status,401);assert.equal(entered,0);assert.equal(cancelled,1);
  delayed=false;const second=await enroll(),r=await call('/apk/5055',bearer(second));assert.equal(r.status,200);const reader=r.body.getReader();assert.deepEqual((await reader.read()).value,new Uint8Array([1]));assert(y.revokeToken(sha(second),now));await assert.rejects(reader.read(),/UPDATE_GRANT_REVOKED/);assert.equal(entered,1);assert.equal(cancelled,2);
 }finally{x.close();y.close();rmSync(dir,{recursive:true,force:true});}
});

test('independent processes race duplicate grant and session revocation on same SQLite file',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'bh-g17-process-grants-')),db=join(dir,'process.sqlite'),x=new SqliteGrants(db);
 try{
  assert(x.createSession(a.key,a.role));const key=sha('shared-key');
  const code=`import {SqliteGrants} from ${JSON.stringify(new URL('./sqlite-grants.mjs',import.meta.url).href)};const [path,op,value]=process.argv.slice(1);const d=new SqliteGrants(path);try{const v=JSON.parse(value);console.log(op==='register'?d.register(v):d.revokeSession(v.key,v.epoch));}finally{d.close();}`;
  const child=async(op,value)=>(await runChild(process.execPath,['--input-type=module','-e',code,db,op,JSON.stringify(value)],{timeout:10000,maxBuffer:4096})).stdout.trim();
  const grant={key,identity:a,expiresAt:now+1000,now};const results=await Promise.all([child('register',grant),child('register',grant)]);assert.deepEqual(results.sort(),['false','true']);assert(x.active(key,now));
  const late={...grant,key:sha('late-key')};const [,revoked]=await Promise.all([child('register',late),child('revoke',{key:a.key,epoch:1})]);assert.equal(revoked,'true');assert(!x.active(key,now));assert(!x.active(late.key,now));assert(!x.register({...grant,key:sha('stale-after') }));
  console.log('PASS actual independent Node processes: one duplicate grant winner, session revocation dominates all later access.');
 }finally{x.close();rmSync(dir,{recursive:true,force:true});}
});

test('real asynchronous enrollment clock and mutable callback identity cannot bind a minted grant to another session',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'bh-g17-grants-time-'));const db=new SqliteGrants(join(dir,'time.sqlite'));
 try{
  assert(db.createSession(a.key,a.role));assert(db.createSession(b.key,b.role));let clock=now;const mutable={...a};
  const router=createRevocableUpdates({previewOnly:false,available:()=>true,clock:()=>clock,release:now-1},{sessionIdentity:async()=>{clock+=11;return mutable;},grants:{
   register(value){Object.assign(mutable,b);assert(Object.isFrozen(value.identity));assert.deepEqual(value.identity,a);return db.register(value);},active:(...args)=>db.active(...args),revokeToken:(...args)=>db.revokeToken(...args)
  }});
  const origin='https://synthetic.invalid';const r=await router(new Request(origin+root+'/enroll',{method:'POST',headers:{Origin:origin}}),env);assert.equal(r.status,200);const grant=await r.json();assert.equal(grant.expiresAt,now+11+90*86400e3);
  Object.assign(mutable,b);assert(db.revokeSession(a.key,1));assert.equal((await router(new Request(origin+root+'/latest',{headers:bearer(grant.token)}),env)).status,401);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
