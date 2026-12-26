import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {validatePackManifest,verifyPackManifest} from '../../prototype/pack-manifest.mjs';
import {checkPack,activatePack,BASE_PACK_ID,PACK_STATE_KEY} from '../../prototype/pack-catalog.mjs';
function fixture(){
 const parts={},files=new Map();
 for(const [part,color] of [['room','#645'],['wardrobe','#a72'],['decoration','#126'],['ambience','#e8a']]){
   const path='/assets/packs/original-lab/'+part+'.svg';
   const data=new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="'+color+'"/></svg>');
   files.set(path,data);parts[part]=[{path,sha256:createHash('sha256').update(data).digest('hex'),bytes:data.byteLength,mime:'image/svg+xml',license:'CC0-1.0',credit:'Original synthetic QA tile'}];
 }
 return {manifest:{schema:1,id:'original-lab',version:1,parts},files};
}
test('original synthetic pack verifies all four parts and registers only with renderer',async()=>{
 const {manifest,files}=fixture(),result=await verifyPackManifest(manifest,path=>files.get(path));
 const pack={id:result.id,version:result.version,classification:'bundled',assets:result.parts};
 const base={id:BASE_PACK_ID,classification:'base'};
 let active=BASE_PACK_ID,value=null;
 const storage={getItem:()=>value,setItem:(key,next)=>{assert.equal(key,PACK_STATE_KEY);value=next;}};
 assert.equal(checkPack(pack.id,{catalog:[base,pack],assets:result.assets,adapters:{}}).ready,false);
 const adapters={[pack.id]:{apply(){const previous=active;active=pack.id;return ()=>{active=previous;};}},
 [BASE_PACK_ID]:{apply(){const previous=active;active=BASE_PACK_ID;return ()=>{active=previous;};}}};
 assert.equal(activatePack(pack.id,storage,{catalog:[base,pack],assets:result.assets,adapters}).ok,true);
 assert.equal(active,pack.id);
 assert.equal(activatePack(BASE_PACK_ID,storage,{catalog:[base,pack],assets:result.assets,adapters}).ok,true);
 assert.equal(active,BASE_PACK_ID);
});
test('manifest rejects escapes, missing parts, duplicate paths, oversize and altered bytes',async()=>{
 const {manifest,files}=fixture();
 const clone=()=>structuredClone(manifest);
 let x=clone();x.parts.room[0].path='/assets/packs/original-lab/../escape.svg';assert.throws(()=>validatePackManifest(x),/inválido/);
 x=clone();delete x.parts.ambience;assert.throws(()=>validatePackManifest(x),/incompleto/);
 x=clone();x.parts.wardrobe[0]=x.parts.room[0];assert.throws(()=>validatePackManifest(x),/duplicado/);
 x=clone();x.parts.room[0].bytes=33*1024*1024;assert.throws(()=>validatePackManifest(x),/inválido/);
 const key=manifest.parts.room[0].path,data=files.get(key).slice();data[0]^=1;files.set(key,data);
 await assert.rejects(verifyPackManifest(manifest,path=>files.get(path)),/Hash/);
});
