import test from 'node:test';import assert from 'node:assert/strict';
import {createPrivateUpdates,parseRelease} from '../private-updates.mjs';
const origin='https://synthetic.invalid',base='/__bookhaven/updates/v1',cert='40cc0c167ed2cad09fc87b4b1ee5b81edefc0704e2d6950fbf74daf96e84ca39';
const now=Date.parse('2026-12-26T12:00:00Z');
const manifest={packageName:'org.brick.bookhaven',certificateSha256:cert,versionCode:5055,versionName:'0.50.5',bytes:16,sha256:'a'.repeat(64),notes:['Prueba sintética'],minSdk:26};
function fixture(){
 let time=now,enabled=true,role='preview',requests=0;
 const env={BOOKHAVEN_UPDATE_TOKEN_SECRET:'synthetic-update-secret-32-bytes-minimum',BOOKHAVEN_UPDATE_RELEASE_JSON:JSON.stringify(manifest)};
 const handle=createPrivateUpdates({previewOnly:false,available:()=>enabled,session:r=>r.headers.get('Cookie')==='synthetic-session'?role:null,config:()=>{throw Error('no real provider')},authorize:()=>{throw Error('no real auth')},clock:()=>time,release:now-1,serve:async(req,opts,artifact)=>{requests++;assert.ok(['preview','gift'].includes(opts.role));assert.equal(artifact.name,'BookHaven-'+JSON.parse(env.BOOKHAVEN_UPDATE_RELEASE_JSON).versionCode+'.apk');return new Response('synthetic')}});
 const call=(path,opts={})=>handle(new Request(origin+base+path,opts),env);
 const enroll=async()=>{const r=await call('/enroll',{method:'POST',headers:{Origin:origin,Cookie:'synthetic-session'}});assert.equal(r.status,200);return (await r.json()).token;};
 return {call,enroll,env,disable:()=>enabled=false,advance:()=>time+=91*86400e3,role:r=>role=r,requests:()=>requests};
}
test('G17-UP01 session enroll, forged/mixed auth, origin, expiry, key rotation',async()=>{
 const f=fixture();assert.equal((await f.call('/enroll',{method:'POST',headers:{Origin:'https://not-authorized.invalid',Cookie:'synthetic-session'}})).status,404);
 assert.equal((await f.call('/enroll',{method:'POST',headers:{Origin:origin,'X-Role':'gift'}})).status,404);
 const token=await f.enroll(),headers={Authorization:'Bearer '+token};
 assert.equal((await f.call('/enroll',{method:'POST',headers:{...headers,Origin:origin,Cookie:'synthetic-session'}})).status,404);
 let fake=token.split('.')[0]+'.'+'A'.repeat(43);assert.equal((await f.call('/latest',{headers:{Authorization:'Bearer '+fake}})).status,401);
 assert.equal((await f.call('/latest',{headers})).status,200);f.advance();assert.equal((await f.call('/latest',{headers})).status,401);assert.equal(f.requests(),0);
 const x=fixture(),t=await x.enroll();x.env.BOOKHAVEN_UPDATE_TOKEN_SECRET='rotated-fixture-secret-32-bytes-minimum';assert.equal((await x.call('/latest',{headers:{Authorization:'Bearer '+t}})).status,401);
});
test('G17-UP02 manifest replay/path injection/method restrictions fail closed',async()=>{
 const f=fixture(),token=await f.enroll(),headers={Authorization:'Bearer '+token};const old=await(await f.call('/latest',{headers})).json();
 assert.equal(old.downloadPath,base+'/apk/5055');assert.equal((await f.call('/apk/5055?fileId=untrusted',{headers})).status,404);
 assert.equal((await f.call('/latest',{headers,method:'POST'})).status,405);assert.equal((await f.call('/apk/5055',{headers,method:'POST'})).status,405);
 f.env.BOOKHAVEN_UPDATE_RELEASE_JSON=JSON.stringify({...manifest,versionCode:5056,versionName:'0.50.6'});
 assert.equal((await f.call('/apk/5055',{headers})).status,404);assert.equal(f.requests(),0);const newManifest=await(await f.call('/latest',{headers})).json();assert.equal(newManifest.versionCode,5056);
 f.env.BOOKHAVEN_UPDATE_RELEASE_JSON=JSON.stringify({...manifest,bytes:150*1024*1024+1});assert.equal((await f.call('/latest',{headers})).status,503);assert.equal(f.requests(),0);
 for(const patch of [{certificateSha256:'f'.repeat(64)},{versionCode:-1},{notes:['x'.repeat(281)]},{packageName:'unexpected.package'},{sha256:'invalid'}])assert.equal(parseRelease(JSON.stringify({...manifest,...patch})),null);
});
test('G17-UP03 characterization: enrolled bearer remains valid after session loss until expiry/rotation; not a revocation guarantee',async()=>{
 const f=fixture(),token=await f.enroll(),headers={Authorization:'Bearer '+token};f.role(null);
 assert.equal((await f.call('/latest',{headers})).status,200); // intentional durable update access; report residual
 f.disable();assert.equal((await f.call('/latest',{headers})).status,404);assert.equal(f.requests(),0);
});
