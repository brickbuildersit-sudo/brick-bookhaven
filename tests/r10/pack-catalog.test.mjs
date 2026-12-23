import test from 'node:test';
import assert from 'node:assert/strict';
import {activatePack,readPackState,checkPack,PARTS,PACK_STATE_KEY,BASE_PACK_ID} from '../../legacy/assets/pack-catalog.mjs';
const memory=()=>{const map=new Map();return {getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)}};
const fake={id:'synthetic-pack',classification:'bundled',version:1,assets:Object.fromEntries(PARTS.map(k=>[k,['/assets/packs/synthetic-pack/'+k+'.webp']]))};
const all=Object.values(fake.assets).flat();
test('production: upcoming theme cannot be activated or forged in storage',()=>{
 const s=memory();
 s.setItem('bookhaven.v1',JSON.stringify({unlocked:['torre-de-los-magos']}));
 const library=s.getItem('bookhaven.v1');
 assert.equal(readPackState(s).activeId,BASE_PACK_ID);
 assert.equal(activatePack('medieval',s).reason,'reference-only');
 assert.equal(s.getItem(PACK_STATE_KEY),null);
 assert.equal(s.getItem('bookhaven.v1'),library);
 s.setItem(PACK_STATE_KEY,JSON.stringify({schema:1,activeId:'medieval',version:1}));
 assert.equal(readPackState(s).activeId,BASE_PACK_ID);
 assert.equal(activatePack(BASE_PACK_ID,s).unchanged,true);
});
test('future slot contract rejects missing parts, unverified files, external/traversal paths and missing renderer',()=>{
 const adapters={[fake.id]:{apply:()=>()=>{}}};
 assert.equal(checkPack(fake.id,{catalog:[fake],assets:all,adapters:{}}).reason,'no-renderer');
 assert.equal(checkPack(fake.id,{catalog:[fake],assets:all.slice(1),adapters}).reason,'unverified-asset');
 const incomplete={...fake,assets:{...fake.assets,ambience:[]}};
 assert.equal(checkPack(fake.id,{catalog:[incomplete],assets:all,adapters}).reason,'missing-part');
 for(const path of ['https://invalid.example/wardrobe.webp','/assets/packs/synthetic-pack/../other.webp','/assets/packs/foreign/wardrobe.webp']){
  const unsafe={...fake,assets:{...fake.assets,wardrobe:[path]}};
  assert.equal(checkPack(fake.id,{catalog:[unsafe],assets:[...all,path],adapters}).reason,'unverified-asset');
 }
});
test('synthetic adapter only: activate atomically, persist exact revision, undo if storage fails',()=>{
 let scene=BASE_PACK_ID;
 const s=memory(), options={catalog:[fake],assets:all,adapters:{[fake.id]:{apply:pack=>{const old=scene; scene=pack.id;return ()=>{scene=old;};}}}};
 const blocked={getItem:()=>null,setItem:()=>{throw Error('simulated storage failure')}};
 assert.deepEqual(activatePack(fake.id,blocked,options),{ok:false,reason:'storage-unavailable'});
 assert.equal(scene,BASE_PACK_ID);
 assert.deepEqual(activatePack(fake.id,s,options),{ok:true,activeId:fake.id});
 assert.equal(scene,fake.id);
 assert.equal(readPackState(s,options).activeId,fake.id);
 assert.equal(readPackState(s,{...options,catalog:[{...fake,version:2}]}).activeId,BASE_PACK_ID);
});
