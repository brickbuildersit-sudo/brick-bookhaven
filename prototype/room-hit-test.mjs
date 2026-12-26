import {MASSIEL_ANCHOR,MASSIEL_HEIGHT} from './actor-director.mjs';
import {catHeight} from './actor-polish.mjs';
import {MUSHU_FALLBACK} from './room-visual-policy.mjs';
import {depthForCat,perspectiveForCat} from './scene-world.mjs';
// Hit testing uses projected actor pose and actual rendered masks, not UI state.
export function roomObjectAt(x,y,{actors,stats,config,layout,cupVisible,spriteHit,hitFlowClip,decorHit,libraryHit}){
function catHit(x,y){const {cat}=actors;
 const h=perspectiveForCat(cat.y,cat.onChair),rendered=stats.mushuMotion;
 const occluded=depthForCat(cat.y,cat.state,cat.onChair,cat.transfer)==='behind'&&hitFlowClip(stats.massielMotion,x,y,MASSIEL_ANCHOR.x,MASSIEL_ANCHOR.y,MASSIEL_HEIGHT);
 if(occluded)return false;
 if(rendered?.clip?.startsWith('pair/pet47'))return x>cat.x-72&&x<cat.x+102&&y>cat.y-166&&y<cat.y+6;
 return hitFlowClip(rendered,x,y,cat.x,cat.visualY,catHeight(rendered?.clip)*h)||
   (!rendered?.ready&&spriteHit(MUSHU_FALLBACK[cat.state]||'mushu/sit_profile',x,y,cat.x,cat.visualY,catHeight(rendered?.clip)*h,cat.facing==='right'));
}


 // Foreground actor masks are tested before furniture actually behind them.
 if(catHit(x,y))return 'mushu';
 if(cupVisible()&&spriteHit('props/mug_left',x,y,63,407,43))return 'coffee';
 if(hitFlowClip(stats.massielMotion,x,y,MASSIEL_ANCHOR.x,MASSIEL_ANCHOR.y,MASSIEL_HEIGHT))return 'massiel';
 const furniture=hitFurniture();if(furniture)return furniture;
 const fixed=hitFixedObjects();if(fixed)return fixed;
 if(libraryHit(x,y))return 'library';
 return null;
 function hitFurniture(){
 const tel=layout.telescope;if(config.telescope&&spriteHit(tel.asset,x,y,tel.x,tel.y,tel.height,tel.flip))return 'telescope';
 const chair=layout.chair;if(config.chair&&spriteHit('props/chair_front',x,y,chair.x,chair.y,chair.height))return 'chair';
 return null;
 }
 function hitFixedObjects(){
 const artifact=decorHit(x,y);if(artifact)return artifact;
 if(x>=4&&x<=77&&y>=115&&y<=224)return 'fireplace';
 if(config.window&&x>=250&&x<=414&&y>=39&&y<=167)return 'window';
 return null;
 }
}
