import test from 'node:test';
import assert from 'node:assert/strict';
import {loadRoomAssets,roomAssetRefs} from '../../prototype/room-assets.mjs';
const ROOM_ASSET_REFS=roomAssetRefs('props/telescope_3q',['props/example']);
test('release-owned room bootstrap retrieves only declared local assets and preserves keys',async()=>{
 const urls=[];
 const imageFactory=()=>({set src(value){urls.push(value);queueMicrotask(this.onload);}});
 const art=await loadRoomAssets({refs:ROOM_ASSET_REFS,imageFactory,prepare:(img,ref)=>({ref})});
 assert.ok(ROOM_ASSET_REFS.includes('backgrounds/room'));assert.ok(ROOM_ASSET_REFS.includes('massiel/read'));
 assert.deepEqual(urls,ROOM_ASSET_REFS.map(ref=>'../assets/'+ref+'.png'));
 assert.equal(art['massiel/read'].ref,'massiel/read');
 await assert.rejects(loadRoomAssets({refs:['../external'],imageFactory}),/Referencia/);
});
test('failed required image rejects bootstrap rather than silently drawing a missing prop',async()=>{
 await assert.rejects(loadRoomAssets({refs:['props/example'],imageFactory:()=>({set src(value){queueMicrotask(this.onerror);}})}),/props\/example/);
});
