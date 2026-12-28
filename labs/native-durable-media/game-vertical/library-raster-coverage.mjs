// Strict fail-open drawing policy: any unknown visual state keeps room raster.
export function fullyCoveredLibrary({panel,canvas,style,animating,ancestorsOpaque}){
 if(!panel||!canvas||!style||animating||ancestorsOpaque!==true)return false;
 if(style.borderRadius!=='0px'||style.opacity!=='1'||style.backgroundColor!=='rgb(23, 16, 14)'||!['none','brightness(1)'].includes(style.filter)||style.backdropFilter!=='none'||style.clipPath!=='none'||style.maskImage!=='none'||style.mixBlendMode!=='normal')return false;
 const coords=[panel.left,panel.right,panel.top,panel.bottom,canvas.left,canvas.right,canvas.top,canvas.bottom];
 return coords.every(Number.isFinite)&&canvas.right>canvas.left&&canvas.bottom>canvas.top&&panel.left<=canvas.left&&panel.right>=canvas.right&&panel.top<=canvas.top&&panel.bottom>=canvas.bottom;
}
export function canSkipRoomRaster(panel,canvas){
 if(!panel||!canvas||panel.hidden||panel.dataset.panel!=='library')return false;
 try{
  const style=getComputedStyle(panel);
  const ancestorsOpaque=(()=>{for(let e=panel.parentElement;e;e=e.parentElement){const s=getComputedStyle(e);if(s.opacity!=='1'||s.filter!=='none'||s.mixBlendMode!=='normal'||s.clipPath!=='none'||s.maskImage!=='none')return false;}return true;})();
  return fullyCoveredLibrary({panel:panel.getBoundingClientRect(),canvas:canvas.getBoundingClientRect(),style,ancestorsOpaque,animating:panel.getAnimations().some(a=>a.playState!=='finished'||a.pending)});
 }catch{return false;}
}
