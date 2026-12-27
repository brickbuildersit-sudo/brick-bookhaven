// Synthetic-only compiled lab release, never imported in retail.
import {PARTS} from './pack-catalog.mjs';
import {DECOR_ASSETS} from './decor-catalog.mjs';
import {ROOM_LAYOUT} from './scene-layout.mjs';
import {roomAssetRefs} from './room-assets.mjs';
const encoder=new TextEncoder();
  const refs=roomAssetRefs(ROOM_LAYOUT.telescope.asset,DECOR_ASSETS);
  const libraryNames=['room-clean-candidate.png','cabinet-carcass.png','door-left.png','door-right.png','walnut-side-material.png'];
  const requiredPart=ref=>ref.startsWith('massiel/')?'wardrobe':ref==='backgrounds/exterior'||ref.startsWith('effects/')?'ambience':ref.startsWith('backgrounds/')?'room':'decoration';
  const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  const svg=(w,h,markup)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'">'+markup+'</svg>';
  async function fixture(id,alt){
   const source=new Map(),parts=Object.fromEntries(PARTS.map(p=>[p,[]]));
   const palette=alt?['#225b66','#3b7d75','#f3be57','#de89be']:['#363c58','#49435c','#8cd8a0','#e4a36c'];
   const add=async(part,name,body,mime='image/svg+xml')=>{
    const path='/assets/packs/'+id+'/'+name,bytes=encoder.encode(body);
    source.set(path,bytes);parts[part].push({path,bytes:bytes.length,sha256:await hash(bytes),mime,license:'CC0-1.0',credit:'Original synthetic QA geometry'});return path;
   };
   const map={};
   for(const [i,ref] of refs.entries()){
    const part=requiredPart(ref),color=palette[PARTS.indexOf(part)];
    let graphic;
    if(ref==='backgrounds/room'||ref==='backgrounds/room-wall-clean'){
     graphic=svg(1448,1086,'<rect width="1448" height="700" fill="'+palette[0]+'"/><rect y="700" width="1448" height="386" fill="'+palette[1]+'"/><path d="M0 700H1448 M100 0V700 M720 0V700 M1260 0V700" fill="none" stroke="#ddd" stroke-width="8"/>');
    }else if(ref==='backgrounds/house-banners'){
     graphic=svg(200,200,'<rect x="10" y="10" width="80" height="80" fill="'+palette[1]+'"/><circle cx="150" cy="50" r="35" fill="'+palette[2]+'"/><rect x="10" y="110" width="80" height="80" fill="'+palette[3]+'"/><circle cx="150" cy="150" r="35" fill="'+palette[1]+'"/>');
    }else if(ref==='backgrounds/exterior'){
     graphic=svg(1448,1086,'<rect width="1448" height="1086" fill="'+palette[3]+'"/><circle cx="880" cy="280" r="90" fill="#e8e5b8"/>');
    }else if(ref==='props/telescope_3q'){
     graphic=svg(160,180,'<path d="M12 30L146 58L143 80L10 52Z M82 65V96L20 174H34L86 115L115 174H130L98 95V65Z" fill="'+color+'" stroke="#172b35" stroke-width="5"/>');
    }else if(ref.startsWith('massiel/')){
     graphic=svg(200,240,'<circle cx="100" cy="45" r="32" fill="#e6c1a2"/><path d="M63 76H137L184 202H16Z" fill="'+color+'" stroke="#172b35" stroke-width="4"/><rect x="67" y="118" width="67" height="46" fill="#faf3ce"/>');
    }else{
     graphic=svg(160,180,'<rect x="26" y="26" width="108" height="130" rx="12" fill="'+color+'"/><circle cx="80" cy="85" r="'+(15+i%21)+'" fill="#d9e7dd"/>');
    }
    map[ref]=await add(part,'r'+i+'.svg',graphic);
   }
   const library={};for(const [i,name] of libraryNames.entries()){
    const body=name.startsWith('room')?svg(1448,1086,'<rect width="1448" height="1086" fill="'+palette[0]+'"/>'):svg(900,1300,'<rect width="900" height="1300" fill="'+palette[2]+'"/><rect x="50" y="50" width="800" height="1200" fill="none" stroke="#344455" stroke-width="30"/>');
    library[name]=await add('room','lib'+i+'.svg',body);
   }
   // The floor/footprint stays compatible; change height rather than relocating collision geometry.
   const layout={...ROOM_LAYOUT,telescope:{...ROOM_LAYOUT.telescope,height:alt?118:134}};
   const config={motion:false,fire:false,window:true,chair:!alt,telescope:true,decorItems:{wand:{anchor:'wand-cabinet-side'}}};
   const scene={schema:1,name:'Observatorio original QA',summary:'Original synthetic geometry',decorationIds:['telescope','wand'],refs:map,library,layout,config,outfit:alt?'casual':'gryffindor-base'};
   const scenePath=await add('room','scene.json',JSON.stringify(scene),'application/json');
   return {manifest:{schema:1,id,version:1,parts},source,scenePath,bytes:[...source.values()].reduce((n,b)=>n+b.length,0)};
  }

export async function bundledPackDescriptors(){
 const f=await fixture('original-observatory-game',true);
 const first=f.manifest.parts.room[0].path;
 if(LAB_MODE==='corrupt')f.source.set(first,new Uint8Array(f.source.get(first).length));
 if(LAB_MODE==='missing')f.source.delete(first);
 return [{manifest:f.manifest,scenePath:f.scenePath,readAsset:async path=>f.source.get(path)}];
}
