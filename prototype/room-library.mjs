// R24 isolated room art overlay. Preserve the existing five outfit renderers,
// window, casement, floor, hearth, and actor layers. Cabinet uses the very same
// hand-authored carcass and doors as Biblioteca; no title or book is baked in.
const SOURCE_W=1448,SOURCE_H=1086;
const ROOT=new URL('../assets/r24/assets/',import.meta.url);
const loadImage=name=>new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('Room library asset: '+name));image.src=new URL((name==='room-clean-candidate.png'?'scene/':'cabinet/')+name,ROOT).href;});
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
export const BOOK_REMOVAL_PATCHES=Object.freeze([
 [[-20,54],[228,54],[239,231],[-20,199]],
 [[276,174],[385,174],[385,646],[276,646]],
 [[549,450],[730,450],[733,523],[824,548],[825,699],[549,699]],
 [[1278,125],[1468,125],[1468,699],[1198,699],[1198,589],[1278,559]]
]);
export const PROTECTED_AREAS=Object.freeze([
 [736,0,529,513], // window / arch / animated casement
 [0,304,275,371], // entire firebox
 [392,0,212,446], // house banner
 [0,700,1448,386] // floor: original projection unchanged
]);
function polygon(c,points){c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();}
function removalLayer(candidate){
 if(candidate.width!==SOURCE_W||candidate.height!==SOURCE_H)throw Error('Room removal dimensions mismatch');
 const mask=canvas(SOURCE_W,SOURCE_H),m=mask.getContext('2d');
 m.fillStyle='white';
 // Edge only is feathered. Two passes keep all former books fully covered.
 m.filter='blur(5px)';for(const pts of BOOK_REMOVAL_PATCHES){polygon(m,pts);m.fill();}
 m.filter='none';
 m.globalCompositeOperation='destination-out';for(const [x,y,w,h] of PROTECTED_AREAS)m.fillRect(x,y,w,h);
 m.globalCompositeOperation='source-over';
 const layer=canvas(SOURCE_W,SOURCE_H),q=layer.getContext('2d');
 q.drawImage(candidate,0,0);q.globalCompositeOperation='destination-in';q.drawImage(mask,0,0);q.globalCompositeOperation='source-over';return layer;
}
// World plane in 480×570 coordinates. Cabinet sits against the right wall, with
// a 3D foreshortened front and a narrow shadowed side face. Doors stay attached
// to the front plane; perspective is mapped per strip, not squash-and-stretch.
export const CABINET_QUAD=Object.freeze([
 Object.freeze([414,75]),Object.freeze([451,56]),Object.freeze([451,240]),Object.freeze([414,222])
]);
export const CABINET_SIDE=Object.freeze([[451,56],[479,70],[479,250],[451,240]]);
export const CABINET_HIT=Object.freeze({x:414,y:56,width:37,height:184});
export const roomLibraryHit=(x,y)=>x>=CABINET_HIT.x&&x<=CABINET_HIT.x+CABINET_HIT.width&&y>=CABINET_HIT.y&&y<=CABINET_HIT.y+CABINET_HIT.height;
function mapTriangle(c,im,src,dst){
 const [[x0,y0],[x1,y1],[x2,y2]]=src, [[u0,v0],[u1,v1],[u2,v2]]=dst;
 const den=x0*(y1-y2)+x1*(y2-y0)+x2*(y0-y1);
 const coef=(p,q,r)=>[(p*(y1-y2)+q*(y2-y0)+r*(y0-y1))/den,(p*(x2-x1)+q*(x0-x2)+r*(x1-x0))/den,(p*(x1*y2-x2*y1)+q*(x2*y0-x0*y2)+r*(x0*y1-x1*y0))/den];
 const [a,b,e]=coef(u0,u1,u2),[d,f,g]=coef(v0,v1,v2);
 c.save();polygon(c,dst);c.clip();c.transform(a,d,b,f,e,g);c.drawImage(im,0,0);c.restore();
}
// Planar projective transform: interpolate vertical edges and map each narrow
// source strip into its projected quad. No whole-art resize or camera motion.
function plane(c,im,quad){
 const [a,b,d,e]=quad;const n=24;
 const at=(p,q,t)=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
 for(let i=0;i<n;i++){
  const s=i/n,t=(i+1)/n,x=s*im.width,z=t*im.width;
  const l=at(a,b,s),r=at(a,b,t),lb=at(e,d,s),rb=at(e,d,t);
  mapTriangle(c,im,[[x,0],[z,0],[z,im.height]],[l,r,rb]);
  mapTriangle(c,im,[[x,0],[z,im.height],[x,im.height]],[l,rb,lb]);
 }
}
export async function createRoomLibraryRenderer({imageLoader=loadImage}={}){
 const [candidate,carcass,left,right,side]=await Promise.all(['room-clean-candidate.png','cabinet-carcass.png','door-left.png','door-right.png','walnut-side-material.png'].map(imageLoader));
 const patch=removalLayer(candidate),closed=canvas(carcass.width,carcass.height),q=closed.getContext('2d');
 // Populate physical volumes from actual local catalog (no baked dummy titles).
 let bookSignature='';
 // Only a subtle glass reflection, retaining the empty openings and carved doors.

 let lastRoom=null,lastBackdrop=null;
 function backdrop(room){
  if(room===lastRoom)return lastBackdrop;
  if(room.width!==SOURCE_W||room.height!==SOURCE_H)throw Error('Room source dimensions mismatch');
  const out=canvas(SOURCE_W,SOURCE_H),ctx=out.getContext('2d');ctx.drawImage(room,0,0);ctx.drawImage(patch,0,0);lastRoom=room;lastBackdrop=out;return out;
 }
 // Render once at 2× target resolution to avoid repeated triangle clipping cost.
 const cabinetCanvas=canvas(960,1140),c=cabinetCanvas.getContext('2d');c.scale(2,2);
 function syncBooks(books=[]){
  const entries=books.slice(0,12),signature=JSON.stringify(entries.map(b=>[b.title,b.format,b.driveId]));
  if(signature===bookSignature)return;bookSignature=signature;
  q.clearRect(0,0,closed.width,closed.height);q.drawImage(carcass,0,0);
  const tones=['#5a251b','#202c41','#314331','#4a2c22'],bases=[506,786,1073];
  entries.forEach((b,i)=>{
   const x=108+(i%4)*174,y=bases[Math.floor(i/4)],w=135,h=205-((i*29)%30);
   q.fillStyle='rgba(0,0,0,.36)';q.fillRect(x+8,y-h+7,w+12,h-4);
   const g=q.createLinearGradient(x,y-h,x+w,y-h);g.addColorStop(0,'#1e100d');g.addColorStop(.09,tones[i%4]);g.addColorStop(.88,tones[i%4]);g.addColorStop(1,'#150d09');q.fillStyle=g;q.fillRect(x,y-h,w,h);
   q.strokeStyle='#af8754';q.lineWidth=5;q.strokeRect(x+8,y-h+10,w-16,h-20);
   q.font='17px Georgia';q.textAlign='center';q.fillStyle='#e6c68f';const name=String(b.title||'Libro');let words=name.split(/\s+/),line='',dy=y-h+50;
   for(const word of words){if(q.measureText(line+' '+word).width>w-25&&line){q.fillText(line,x+w/2,dy,w-25);line='';dy+=23;if(dy>=y-10)break;}line+=(line?' ':'')+word;}
   if(line&&dy<y-10)q.fillText(line,x+w/2,dy,w-25);
  });
  q.drawImage(left,61,191,390,922);q.drawImage(right,451,191,390,922);
  q.save();q.globalCompositeOperation='source-atop';q.fillStyle='rgba(28,15,12,.17)';q.fillRect(0,0,closed.width,closed.height);q.restore();
  c.clearRect(0,0,480,570);c.save();c.filter='brightness(.76)';plane(c,side,CABINET_SIDE);c.restore();plane(c,closed,CABINET_QUAD);
 }
 syncBooks();
 function draw(ctx){
  // Soft base shadow on original floor; furniture still behind telescope.
  ctx.save();const g=ctx.createRadialGradient(453,235,1,453,235,37);g.addColorStop(0,'rgba(0,0,0,.6)');g.addColorStop(1,'rgba(0,0,0,0)');ctx.translate(453,235);ctx.scale(1,.23);ctx.translate(-453,-235);ctx.fillStyle=g;ctx.fillRect(416,198,74,74);ctx.restore();
  ctx.drawImage(cabinetCanvas,0,0,480,570);
 }
 return Object.freeze({backdrop,draw,syncBooks,hit:roomLibraryHit,patch,closed});
}
