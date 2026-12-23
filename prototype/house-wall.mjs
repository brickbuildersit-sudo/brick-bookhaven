// Only the former pennant area changes. Original Gryffindor room is returned
// pixel-identical; alternatives use a patched wall and one discrete textile.
export const HOUSE_WALLS=Object.freeze({
 'gryffindor-base':Object.freeze({id:'gryffindor-base',label:'TORRE DEL LEÓN',tile:null}),
 ravenclaw:Object.freeze({id:'ravenclaw',label:'RAVENCLAW',tile:0}),
 hufflepuff:Object.freeze({id:'hufflepuff',label:'HUFFLEPUFF',tile:1}),
 slytherin:Object.freeze({id:'slytherin',label:'SLYTHERIN',tile:2}),
 casual:Object.freeze({id:'casual',label:'RINCÓN DE LECTURA',tile:3})
});
export function houseWall(id){return HOUSE_WALLS[id]??HOUSE_WALLS.casual;}
export const BANNER_PATCH=Object.freeze({x:369,y:0,w:310,h:470,feather:17});
export const BANNER_HANG=Object.freeze({x:500,y:-4,w:158,h:404});
function canvas(w,h){const el=document.createElement('canvas');el.width=w;el.height=h;return el;}
function bounds(im,tile){
 const w=Math.floor(im.width/2),h=Math.floor(im.height/2),ox=tile%2*w,oy=Math.floor(tile/2)*h;
 const s=canvas(w,h),q=s.getContext('2d',{willReadFrequently:true});q.drawImage(im,ox,oy,w,h,0,0,w,h);const d=q.getImageData(0,0,w,h).data;
 let l=w,r=-1,t=h,b=-1;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(d[(y*w+x)*4+3]>44){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
 if(r<l)throw Error('Empty banner atlas tile '+tile);
 return [ox+l,oy+t,r-l+1,b-t+1];
}
function featherPatch(clean,baseW,baseH){
 const {x,y,w,h,feather}=BANNER_PATCH,layer=canvas(w,h),c=layer.getContext('2d');
 const sx=clean.width/baseW,sy=clean.height/baseH;c.drawImage(clean,x*sx,y*sy,w*sx,h*sy,0,0,w,h);
 // Alpha is full over the old cloth; only masonry perimeter blends.
 c.globalCompositeOperation='destination-in';const horizontal=c.createLinearGradient(0,0,w,0);
 horizontal.addColorStop(0,'transparent');horizontal.addColorStop(feather/w,'black');horizontal.addColorStop(1-feather/w,'black');horizontal.addColorStop(1,'transparent');c.fillStyle=horizontal;c.fillRect(0,0,w,h);
 const vertical=c.createLinearGradient(0,0,0,h);vertical.addColorStop(0,'black');vertical.addColorStop(1-feather/h,'black');vertical.addColorStop(1,'transparent');c.fillStyle=vertical;c.fillRect(0,0,w,h);c.globalCompositeOperation='source-over';
 return layer;
}
export function createHouseWallRenderer(room,clean,atlas){
 const patch=featherPatch(clean,room.width,room.height);
 const crops=[0,1,2,3].map(i=>bounds(atlas,i));
 const cache=new Map();
 function paint(id){
  const theme=houseWall(id);
  if(cache.has(theme.id))return {image:cache.get(theme.id),theme};
  // Pre-compose only the rendered upper room. Canvas full background size
  // retains every original pixel outside the localized patch.
  const out=canvas(room.width,room.height),c=out.getContext('2d');c.drawImage(room,0,0);
  const p=BANNER_PATCH;c.drawImage(patch,p.x,p.y);
  const b=BANNER_HANG,src=theme.tile===null?null:crops[theme.tile];
  // Texture fits the original banner's apparent dimensions. Original window,
  // fireplace and shelf layers are deliberately untouched.
  // Tone the new textile to the room's warm dark illumination, confined to
  // the new sprite itself by an offscreen alpha composite.
  const cloth=canvas(b.w,b.h),q=cloth.getContext('2d');
  if(src)q.drawImage(atlas,...src,0,0,b.w,b.h);
  else{
   // Original lion textile, preserve the actual emblem and pointed fringe.
   // Extract its true silhouette before projecting the narrower cloth.
   const srcCloth=canvas(214,446),g=srcCloth.getContext('2d');
   g.beginPath();[[1,0],[212,0],[212,340],[109,443],[1,337]].forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.clip();g.drawImage(room,392,0,214,446,0,0,214,446);
   q.drawImage(srcCloth,0,0,b.w,b.h);
  }
  q.globalCompositeOperation='source-atop';q.fillStyle='rgba(35,20,16,.19)';q.fillRect(0,0,b.w,b.h);q.globalCompositeOperation='source-over';
  c.drawImage(cloth,b.x,b.y);
  // Retain only currently chosen wallpaper to bound decoded memory.
  cache.clear();cache.set(theme.id,out);return {image:out,theme};
 }
 return {paint};
}
