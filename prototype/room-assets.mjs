import {cleanImage} from './scene-sprites.mjs';
// Required references are release-owned. Never load arbitrary user URLs.
export const roomAssetRefs=(telescopeAsset,decorAssets)=>Object.freeze([
 'backgrounds/room','backgrounds/room-wall-clean','backgrounds/house-banners','backgrounds/exterior',
 'effects/snitch_body','effects/snitch_wing_left','effects/snitch_wing_right',
 'massiel/read','massiel/casual-read','massiel/pet','massiel/drink','massiel/close','massiel/pet2','massiel/sip',
 'mushu/sit_front','mushu/sit_profile','mushu/stand_profile','mushu/sleep','mushu/ask_pet','mushu/sit2','mushu/nuzzle',
 'props/chair_front','props/rug',telescopeAsset,'props/table','props/mug_left','props/books_stack','props/quill','props/book_open',
 'effects/clouds','effects/embers','effects/owl_folded','effects/owl_open','effects/magic_swirl','effects/paper_castle','effects/paper_tree',
 ...decorAssets,'props/book_closed'
]);
export async function loadRoomAssets({refs,imageFactory=()=>new Image(),prepare=cleanImage,assetUrl=ref=>'../assets/'+ref+'.png'}={}){
 const art=Object.create(null);
 await Promise.all(refs.map(ref=>new Promise((resolve,reject)=>{
  if(!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)+$/i.test(ref)){reject(Error('Referencia de recurso no válida.'));return;}
  const img=imageFactory();
  img.onload=()=>{try{art[ref]=prepare(img,ref);resolve();}catch(error){reject(error);}};
  img.onerror=()=>reject(Error(ref));
  img.src=assetUrl(ref);
 })));
 return art;
}
