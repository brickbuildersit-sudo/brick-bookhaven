import test from 'node:test';
import assert from 'node:assert/strict';
import {PACK_CATALOG,PARTS,BASE_PACK_ID,PACK_STATE_KEY,activatePack,checkPack,readPackState} from '../../prototype/pack-catalog.mjs';
const testPack={id:'test-original',classification:'bundled',version:1,assets:Object.fromEntries(PARTS.map(p=>[p,['/assets/packs/test-original/'+p+'.svg']]))};
const assets=Object.values(testPack.assets).flat();
test('actual prototype pack registry rejects incomplete/unverified assets and never activates marketplace references',()=>{
 assert.equal(checkPack('medieval').reason,'reference-only');
 const options={catalog:[...PACK_CATALOG,testPack],assets,adapters:{}};
 assert.equal(checkPack(testPack.id,options).reason,'no-renderer');
 assert.equal(checkPack(testPack.id,{...options,assets:assets.slice(1)}).reason,'unverified-asset');
});
test('synthetic adapter contract restores theme when storage fails; no live second theme claimed',()=>{
 let active=BASE_PACK_ID;
 const adapter={apply(pack){const previous=active;active=pack.id;return ()=>{active=previous;};}};
 const options={catalog:[...PACK_CATALOG,testPack],assets,adapters:{[testPack.id]:adapter}};
 const blocked={getItem:()=>null,setItem:()=>{throw Error('quota');}};
 assert.equal(activatePack(testPack.id,blocked,options).reason,'storage-unavailable');assert.equal(active,BASE_PACK_ID);
 let value=null;const storage={getItem:()=>value,setItem:(_,next)=>{value=next;}};
 assert.equal(activatePack(testPack.id,storage,options).ok,true);assert.equal(active,testPack.id);assert.equal(readPackState(storage,options).activeId,testPack.id);assert.equal(JSON.parse(value).schema,1);
});
