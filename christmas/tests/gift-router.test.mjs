import test from 'node:test';import assert from 'node:assert/strict';
import {createGiftRouter,CARD,VIDEO,POSTER,PAPER,GIFT_ART} from '../gift-router.mjs';
import {APK_PATH} from '../secure-apk.mjs';
import {CHRISTMAS_RELEASE as release} from '../clock.mjs';
const uri='data:image/webp;base64,AA==',deniedArt={deniedSceneUrl:uri,hatRestUrl:uri,hatMotionUrl:'data:video/webm;base64,AA==',hatMotionMp4Url:'data:video/mp4;base64,AA=='};
const origin='https://gift.example', req=(path,options={})=>new Request(origin+path,options);
test('protected card, media and download require gift session at release',async()=>{
 let time=release-1, upstream=0, google=0;
 const fetch=createGiftRouter({handle:async()=>{upstream++;return new Response('original')},available:()=>true,session:async r=>r.headers.get('X-Test-Role'),config:()=>{google++;return null},authorize:()=>{throw Error('unexpected')},sceneUrl:uri,deniedArt,clock:()=>time,cardDetails:()=>({recipient:'Fixture only',message:'A personal message'}),media:{[VIDEO]:{data:new Uint8Array([1,2]).buffer,type:'video/mp4'},[POSTER]:{data:new Uint8Array([3]).buffer,type:'image/jpeg'},[PAPER]:{data:new Uint8Array([4]).buffer,type:'image/webp'},[GIFT_ART]:{data:new Uint8Array([5]).buffer,type:'image/webp'}},requireLimiter:true});
 const gift={headers:{'X-Test-Role':'gift'}},preview={headers:{'X-Test-Role':'preview'}};
 for(const path of [CARD,VIDEO,POSTER,PAPER,GIFT_ART,APK_PATH])assert.equal((await fetch(req(path,gift),{})).status,404);
 time=release;
 for(const path of [CARD,VIDEO,POSTER,PAPER,GIFT_ART,APK_PATH]){assert.equal((await fetch(req(path,preview),{})).status,404);assert.equal((await fetch(req(path),{})).status,404)}
 assert.equal(google,1); // preview is allowed to resolve only the pinned APK; fixture has no configured Drive
 const root=await fetch(req('/',gift),{});assert.equal(root.status,200);const body=await root.text();assert.match(body,/Fixture only/);assert.match(body,/id="showGuide"/);assert.ok(body.includes(APK_PATH));assert.match(root.headers.get('Content-Security-Policy'),/script-src 'nonce-[a-f0-9]+'/);assert.doesNotMatch(body,/BOOKHAVEN_GIFT_PASSWORD|private_key/);assert.match(root.headers.get('Cache-Control'),/no-store/);
 assert.equal((await fetch(req(CARD+'?x=1',gift),{})).status,404);
 assert.equal((await fetch(req('/index.html',gift),{})).status,303);
 assert.match(await (await fetch(req('/',preview),{})).text(),/id="showGuide"/);
 assert.deepEqual(new Uint8Array(await (await fetch(req(VIDEO,gift),{})).arrayBuffer()),new Uint8Array([1,2]));
 assert.equal((await fetch(req(POSTER,{...gift,method:'HEAD'}),{})).headers.get('Content-Length'),'1');assert.equal((await fetch(req(PAPER,gift),{})).headers.get('Content-Type'),'image/webp');assert.equal((await fetch(req(GIFT_ART,gift),{})).headers.get('Cache-Control'),'private, no-store, max-age=0');
 assert.equal((await fetch(req(APK_PATH,gift),{})).status,404);assert.equal(google,2);
 const login=req('/__bookhaven/login',{method:'POST',body:'password=fixture'});
 assert.equal((await fetch(login,{})).status,503);assert.equal((await fetch(login,{GIFT_LOGIN_LIMIT:{limit:async()=>({success:false})}})).status,429);
 assert.equal(await (await fetch(login,{GIFT_LOGIN_LIMIT:{limit:async()=>({success:true})}})).text(),'original');
 assert.equal(upstream,1);
});
