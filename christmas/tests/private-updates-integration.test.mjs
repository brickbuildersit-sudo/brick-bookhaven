import test from 'node:test';import assert from 'node:assert/strict';
import {createGiftRouter} from '../gift-router.mjs';import {CHRISTMAS_RELEASE} from '../clock.mjs';
const origin='https://gift.example',root='/__bookhaven/updates/v1',data=new TextEncoder().encode('synthetic APK fixture'),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
const env={BOOKHAVEN_UPDATE_TOKEN_SECRET:'fixture-secret-'+'a'.repeat(45),BOOKHAVEN_UPDATE_RELEASE_JSON:JSON.stringify({packageName:'org.brick.bookhaven',certificateSha256:'40cc0c167ed2cad09fc87b4b1ee5b81edefc0704e2d6950fbf74daf96e84ca39',versionCode:4960,versionName:'0.49.6',bytes:data.length,sha256:hash,notes:['Prueba'],minSdk:26})};
test('router → private enrollment → versioned APK verified against fixed Drive metadata',async()=>{
 let calls=0,invalid=false;const fake=async(raw,opts)=>{calls++;const u=new URL(raw);assert.equal(u.hostname,'www.googleapis.com');assert.equal(opts.headers.Authorization,'Bearer fixture-google-token');
 if(u.pathname.endsWith('/massiel'))return Response.json({id:'massiel',name:'Massiel',trashed:false,mimeType:'application/vnd.google-apps.folder'});
 if(u.pathname.endsWith('/files')){assert.match(u.searchParams.get('q'),/BookHaven-4960\.apk/);return Response.json({files:[{id:'fixture',name:'BookHaven-4960.apk',mimeType:'application/vnd.android.package-archive',parents:['massiel'],trashed:false,size:String(data.length),sha256Checksum:invalid?'f'.repeat(64):hash,capabilities:{canDownload:true}}]});}
 assert.equal(u.pathname,'/drive/v3/files/fixture');assert.equal(u.searchParams.get('alt'),'media');return new Response(data,{headers:{'Content-Type':'application/vnd.android.package-archive','Content-Length':String(data.length)}});
 };
 const router=createGiftRouter({handle:async req=>new Response(null,{status:req.headers.get('Cookie')==='fixture-cookie'?200:404}),available:()=>true,session:req=>req.headers.get('Cookie')==='fixture-cookie'?'preview':false,config:(_,role)=>{assert.equal(role,'gift');return {folder:'massiel'};},authorize:async()=> 'fixture-google-token',clock:()=>CHRISTMAS_RELEASE+1000,release:CHRISTMAS_RELEASE,fetcher:fake});
 const call=(path,opts={})=>router(new Request(origin+path,opts),env);
 assert.equal((await call(root+'/apk/4960')).status,401);assert.equal(calls,0);
 const grant=await call(root+'/enroll',{method:'POST',headers:{Origin:origin,Cookie:'fixture-cookie'}});assert.equal(grant.status,200);const token=(await grant.json()).token;
 const headers={Authorization:'Bearer '+token};const manifest=await (await call(root+'/latest',{headers})).json();assert.equal(manifest.downloadPath,root+'/apk/4960');
 const response=await call(manifest.downloadPath,{headers});assert.equal(response.status,200);assert.match(response.headers.get('Cache-Control'),/no-store/);assert.deepEqual(new Uint8Array(await response.arrayBuffer()),data);assert.equal(calls,3);
 invalid=true;assert.equal((await call(manifest.downloadPath,{headers})).status,404);assert.equal(calls,5);
 assert.equal((await call('/__bookhaven/catalog',{headers})).status,404);assert.equal(calls,5); // simulated upstream still requires original cookie; production verification pending
});
