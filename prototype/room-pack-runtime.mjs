import {verifyPackManifest} from './pack-manifest.mjs';
import {BASE_PACK_ID,PACK_CATALOG,activatePack,readPackState,activePackItems} from './pack-catalog.mjs';
import {ROOM_LAYOUT} from './scene-layout.mjs';
import {DECOR_ASSETS,DECOR_ITEMS} from './decor-catalog.mjs';
import {roomAssetRefs} from './room-assets.mjs';
import {createRoomBootstrap} from './room-bootstrap.mjs';
const refs=roomAssetRefs(ROOM_LAYOUT.telescope.asset,DECOR_ASSETS);
const libraryNames=['room-clean-candidate.png','cabinet-carcass.png','door-left.png','door-right.png','walnut-side-material.png'];
const partFor=ref=>ref.startsWith('massiel/')?'wardrobe':ref==='backgrounds/exterior'||ref.startsWith('effects/')?'ambience':ref.startsWith('backgrounds/')?'room':'decoration';
const baseAsset=ref=>'../assets/'+ref+'.png';
const configKeys=['motion','fire','window','chair','telescope'];
function validateLayout(layout){
 const h=layout?.telescope?.height;
 if(!Number.isFinite(h)||h<80||h>160)throw Error('Unsupported pack projection');
 // Fixed room/collision geometry. Telescope silhouette height may change within its calibrated range.
 return {...ROOM_LAYOUT,telescope:{...ROOM_LAYOUT.telescope,height:h}};
}
function validateScene(scene,verified,scenePath){
 if(scene?.schema!==1||!verified.parts.room.includes(scenePath))throw Error('Unsupported pack scene');
 if(!refs.every(ref=>verified.parts[partFor(ref)].includes(scene.refs?.[ref])))throw Error('Incomplete room art');
 if(!libraryNames.every(name=>verified.parts.room.includes(scene.library?.[name])))throw Error('Incomplete library art');
 if(!configKeys.every(k=>typeof scene.config?.[k]==='boolean'))throw Error('Incomplete ambient configuration');
 if(!Array.isArray(scene.decorationIds)||new Set(scene.decorationIds).size!==scene.decorationIds.length||!scene.decorationIds.every(id=>DECOR_ITEMS.some(item=>item.id===id)))throw Error('Unsupported decoration');
 if(scene.outfit!=='casual')throw Error('Unsupported static actor outfit');
 return {layout:validateLayout(scene.layout),config:Object.fromEntries(configKeys.map(k=>[k,scene.config[k]]))};
}
function readImage(src){return new Promise((ok,no)=>{const image=new Image();image.onload=()=>ok(image);image.onerror=no;image.src=src;});}
// Stage exact hash-verified bytes before any registration or activation. Blob URLs prevent rereading unverified paths.
export async function stageRoomPack(c,{manifest,scenePath,readAsset}){
 const bytes=new Map(),urls=new Map();
 try{
  const verified=await verifyPackManifest(manifest,async path=>{const data=await readAsset(path);if(!(data instanceof Uint8Array))throw Error('Missing pack data');const copy=Uint8Array.from(data);bytes.set(path,copy);return copy;});
  const scene=JSON.parse(new TextDecoder().decode(bytes.get(scenePath))),spec=validateScene(scene,verified,scenePath);
  for(const part of Object.values(manifest.parts))for(const entry of part){if(entry.mime.startsWith('image/'))urls.set(entry.path,URL.createObjectURL(new Blob([bytes.get(entry.path)],{type:entry.mime})));}
  const assetUrl=ref=>{const url=urls.get(scene.refs[ref]);if(!url)throw Error('Invalid image reference');return url;};
  if(!libraryNames.every(name=>urls.has(scene.library[name])))throw Error('Invalid library image');
  const boot=await createRoomBootstrap(c,{assetUrl,libraryImageLoader:name=>readImage(urls.get(scene.library[name]))});
  const pack={id:verified.id,name:scene.name||verified.id,classification:'bundled',version:verified.version,theme:'original',summary:scene.summary||'Original visual pack',assets:verified.parts,
   wardrobe:[{id:'casual',name:'Atuendo del observatorio',sub:'Conjunto original del pack',picture:assetUrl('massiel/casual-read'),tone:'#4d9a91',playable:true}],decoration:DECOR_ITEMS.filter(item=>scene.decorationIds.includes(item.id))};
  return {pack,boot,assetUrl,layout:spec.layout,config:spec.config,assets:verified.assets};
 }catch(error){for(const u of urls.values())URL.revokeObjectURL(u);throw error;}
}
async function stageDescriptors(c,descriptors){
 const staged=new Map();
 for(const descriptor of descriptors){
  const id=descriptor?.manifest?.id;
  if(staged.has(id)||PACK_CATALOG.some(p=>p.id===id))continue;
  try{const value=await stageRoomPack(c,descriptor);staged.set(value.pack.id,value);}catch{/* Unverified pack never registered. */}
 }
 return staged;
}
export async function prepareRoomPack(c,storage,descriptors=[]){
 const staged=await stageDescriptors(c,descriptors);
 const catalog=[...PACK_CATALOG,...[...staged.values()].map(x=>x.pack)],assets=[...staged.values()].flatMap(x=>x.assets);
 // Atomic display transition occurs on cold bootstrap, after successful storage commit.
 // Adapters only stage the next complete snapshot, never mutate an active scene.
 let pending=BASE_PACK_ID;
 const adapters=Object.fromEntries([BASE_PACK_ID,...staged.keys()].map(id=>[id,{apply(){const previous=pending;pending=id;return ()=>{pending=previous;};}}]));
 const options={catalog,assets,adapters},activeId=readPackState(storage,options).activeId;
 const active=staged.get(activeId),boot=active?.boot??await createRoomBootstrap(c);
 return {activeId,alternate:!!active,boot,layout:active?.layout??ROOM_LAYOUT,assetUrl:active?.assetUrl??baseAsset,defaults:active?.config??{},
  options,items:()=>activePackItems(storage,options),select:id=>activatePack(id,storage,options),outfit:active?.pack.wardrobe[0].id??null};
}
// Alternate static calibration fixtures must not borrow another skin's authored actor clips.
export function packMotion(alternate,base){
 if(!alternate)return base;
 return {hasClip:()=>false,clipInfo:()=>null,clipDuration:(_,fallback=1)=>fallback,pinClips:()=>{},preloadClip:async()=>false,preloadClips:async()=>true,isClipReady:()=>false,drawFlowClip:()=>null,motionStatus:()=>({available:[],ready:[],errors:{}}),hitFlowClip:()=>false};
}
// Preserve approved base room choices when a separate pack is displayed. No alternate config overwrites base.
export function packSettingsProjection(roomPack,baseConfig,config,previous={}){
 previous=previous&&typeof previous==='object'&&!Array.isArray(previous)?previous:{};
 if(!roomPack.alternate)return {...baseConfig,...(Object.keys(previous).length?{packSettings:previous}:{})};
 return {...baseConfig,packSettings:{...previous,[roomPack.activeId]:config}};
}
