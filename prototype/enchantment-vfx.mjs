// R18 cinematic wardrobe compositor; original garments remain unchanged.
// Layers: atmospheric glow, real house emblem, back ribbon/embers, cropped
// costume, reveal matte, front light trail, sparks. One clock and bounded
// particle count; no permanent animation once the panel is removed.
const TAU=Math.PI*2,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x);};
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const color=(c,a)=>`rgba(${c[0]},${c[1]},${c[2]},${clamp(a)})`;
const warm=[255,204,112],white=[255,245,209];
function random(i){const n=Math.sin(i*127.1+311.7)*43758.5453;return n-Math.floor(n);}
function readImage(src){return new Promise((ok,no)=>{const im=new Image();im.onload=()=>ok(im);im.onerror=()=>no(Error('Asset '+src));im.src=src;});}
function alphaBounds(im,area=[0,0,im.naturalWidth,im.naturalHeight]){
 const [x,y,w,h]=area;const s=document.createElement('canvas');s.width=w;s.height=h;const q=s.getContext('2d',{willReadFrequently:true});q.drawImage(im,x,y,w,h,0,0,w,h);const data=q.getImageData(0,0,w,h).data;
 let l=w,t=h,r=-1,b=-1;for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(data[(j*w+i)*4+3]>34){l=Math.min(l,i);t=Math.min(t,j);r=Math.max(r,i);b=Math.max(b,j);}
 return r<l?[x,y,w,h]:[x+l,y+t,r-l+1,b-t+1];
}
const imageCache=new Map();
function garment(o){if(!imageCache.has(o.id))imageCache.set(o.id,readImage(o.picture).then(im=>({im,box:alphaBounds(im)})));return imageCache.get(o.id);}
const crests={'gryffindor-base':0,ravenclaw:1,hufflepuff:2,slytherin:3};
let crestPromise;
function crestAtlas(){return crestPromise??=readImage('/assets/wardrobe/house-emblems.png').then(im=>{const w=Math.floor(im.naturalWidth/2),h=Math.floor(im.naturalHeight/2);return {im,boxes:Array.from({length:4},(_,i)=>alphaBounds(im,[i%2*w,Math.floor(i/2)*h,w,h]))};});}
export function fitMaterial(box,w,h){
 const scale=Math.min(w/box[2],h/box[3]);return {width:box[2]*scale,height:box[3]*scale};
}
function strokeTrail(c,points,tint,alpha,width){
 if(alpha<.005||points.length<2)return;
 c.save();c.globalCompositeOperation='lighter';c.lineJoin='round';c.lineCap='round';
 for(let i=1;i<points.length;i++){
  const f=i/(points.length-1),a=alpha*f*f; const p=points[i-1],n=points[i];
  c.beginPath();c.moveTo(p.x,p.y);c.lineTo(n.x,n.y);
  c.strokeStyle=color(tint,a*.13);c.lineWidth=width*4.8*f+1;c.stroke();
  c.strokeStyle=color(tint,a*.58);c.lineWidth=width*1.4*f+.3;c.stroke();
  c.strokeStyle=color(white,a*.92);c.lineWidth=width*.48*f+.25;c.stroke();
 }
 c.restore();
}
function glow(c,x,y,r,tint,alpha){
 if(alpha<=0||r<=0)return;c.save();c.globalCompositeOperation='lighter';
 const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color(tint,alpha));g.addColorStop(.24,color(tint,alpha*.44));g.addColorStop(1,color(tint,0));c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);c.restore();
}
function sparkle(c,x,y,r,tint,a){
 if(a<=0)return;glow(c,x,y,r*2.9,tint,a*.24);
 c.save();c.globalCompositeOperation='lighter';c.fillStyle=color(white,a);c.beginPath();c.moveTo(x,y-r);c.quadraticCurveTo(x+r*.16,y-r*.18,x+r*.63,y);c.quadraticCurveTo(x+r*.15,y+r*.18,x,y+r);c.quadraticCurveTo(x-r*.14,y+r*.18,x-r*.63,y);c.quadraticCurveTo(x-r*.16,y-r*.18,x,y-r);c.fill();c.restore();
}
let matteCanvas,matteContext;
function garmentLayer(c,entry,cx,cy,w,h,opacity=1,cut=null){
 if(!entry||opacity<=.001)return;
 const {im,box}=entry;const d=fitMaterial(box,w,h),left=cx-d.width/2,top=cy-d.height/2;
 c.save();c.globalAlpha=opacity;
 if(cut!==null&&cut<1){
  if(!matteCanvas){matteCanvas=document.createElement('canvas');matteContext=matteCanvas.getContext('2d');}
  const mw=Math.ceil(d.width*2),mh=Math.ceil(d.height*2);if(matteCanvas.width!==mw||matteCanvas.height!==mh){matteCanvas.width=mw;matteCanvas.height=mh;}
  const m=matteContext;m.globalCompositeOperation='source-over';m.clearRect(0,0,mw,mh);m.drawImage(im,...box,0,0,mw,mh);
  const front=mh*(1-cut),soft=mh*.08;const grad=m.createLinearGradient(0,front-soft,0,front+soft);grad.addColorStop(0,'transparent');grad.addColorStop(.5,'rgba(0,0,0,.6)');grad.addColorStop(1,'black');
  m.globalCompositeOperation='destination-in';m.fillStyle=grad;m.fillRect(0,0,mw,mh);m.globalCompositeOperation='source-over';
  c.drawImage(matteCanvas,left,top,d.width,d.height);
 }else c.drawImage(im,...box,left,top,d.width,d.height);
 c.restore();
 return {...d,left,top};
}
export function mountEnchantment(canvas,initial,{motion=true,onState=()=>{}}={}){
 const c=canvas.getContext('2d',{alpha:true});let current=initial,previous=null,transition=null,atlas=null,frame=0,rafId,epoch=0,disposed=false;
 const items=new Map();let loaded=false;let mountedAt=performance.now();const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 function load(o){return garment(o).then(a=>{items.set(o.id,a);return a;});}
 load(initial).then(()=>{loaded=true;}).catch(()=>{});crestAtlas().then(x=>atlas=x).catch(()=>{});
 const seed=Array.from({length:106},(_,i)=>[random(i+11),random(i+222),random(i+555),random(i+731)]);
 function drawGarments({entry,switching,q,cx,cy,gW,gH,tint,peak}){
  if(transition?.type==='select'&&switching){
   const out=items.get(previous?.id),aOut=1-ease(q/.46);
   garmentLayer(c,out,cx,cy,gW,gH,aOut);
   const cut=ease((q-.30)/.55);const d=garmentLayer(c,entry,cx,cy,gW,gH,ease((q-.25)/.19),cut);
   if(d&&cut>0&&cut<1){
    const y=d.top+d.height*(1-cut);c.save();c.globalCompositeOperation='lighter';
    const l=c.createLinearGradient(d.left,0,d.left+d.width,0);l.addColorStop(0,color(tint,0));l.addColorStop(.18,color(tint,.75*peak));l.addColorStop(.52,color(white,.95*peak));l.addColorStop(.82,color(tint,.75*peak));l.addColorStop(1,color(tint,0));
    c.fillStyle=l;c.fillRect(d.left,y-1,d.width,2);c.restore();glow(c,cx,y,d.width*.45,tint,.26*peak);
   }
  }else garmentLayer(c,entry,cx,cy,gW,gH,1);
 }
 function drawEmblems({W,H,cx,peak}){
  const ci=crests[current.id];
  if(atlas&&ci!==undefined){
   const box=atlas.boxes[ci],d=fitMaterial(box,W*.70,H*.87);c.save();c.globalAlpha=.38+peak*.12;c.drawImage(atlas.im,...box,cx-d.width/2,H*.47-d.height/2,d.width,d.height);c.restore();
   const small=fitMaterial(box,W*.16,H*.22);c.save();c.globalAlpha=.98;c.drawImage(atlas.im,...box,W*.08,H*.075,small.width,small.height);c.restore();
  }
  return ci;
 }
 function beginFrame(now){
  const rect=canvas.getBoundingClientRect();const W=Math.max(1,rect.width),H=Math.max(1,rect.height),D=Math.min(2,devicePixelRatio||1);
  if(canvas.width!==Math.round(W*D)||canvas.height!==Math.round(H*D)){canvas.width=Math.round(W*D);canvas.height=Math.round(H*D);}
  c.setTransform(D,0,0,D,0,0);c.clearRect(0,0,W,H);
  const elapsed=(now-mountedAt)/1000,animate=motion&&!reduced.matches,t=animate?elapsed:0;
  let q=transition?clamp((now-transition.start)/transition.duration):1;
  if(!animate)q=1;
  const switching=!!transition&&q<1;
  const peak=switching?Math.sin(Math.PI*q)**.8:0;
  return {W,H,animate,t,switching,q,peak};
 }
 function draw(now){
  if(!canvas.isConnected||disposed)return;
  const {W,H,animate,t,switching,q,peak}=beginFrame(now);
  const tint=rgb(current.tone),cx=W*.5,cy=H*.48+(animate?Math.sin(t*1.9)*2.4:0),gH=H*.81,gW=W*.72;
  // Layer 1: broad colored atmospheric illumination and staged light columns.
  glow(c,cx,cy,H*.52,tint,.11+peak*.22);
  glow(c,cx,H*.91,W*.35,warm,.06+peak*.15);
  // Emblem is a canonical animal, not a generic sigil. Casual has no house seal.
  const ci=drawEmblems({W,H,cx,peak});
  // Millisecond-based spiral with front/back split by signed depth, continuous
  // trails, weighted glow and warm white cores. No strobe or image stretching.
  function orbit(p,j){
   const turns=1.62,ang=p*TAU*turns+j*Math.PI*.67;
   const spread=Math.sin(Math.PI*clamp(p))*.18+.82;
   return {x:cx+Math.cos(ang)*(W*.36*spread),y:H*(.91-.79*p)+Math.sin(ang)*H*.055,z:Math.sin(ang)};
  }
  function ribbons(front){
   if(!switching)return;
   for(let j=0;j<2;j++){
    const end=clamp(q*1.22-j*.075),points=[];
    for(let i=0;i<38;i++){
     const p=end-(37-i)*.0085;if(p<0)continue;const pos=orbit(p,j);
     if((pos.z>=0)===front)points.push(pos);
     else if(points.length>1){strokeTrail(c,points,j===0?tint:warm,peak,2.1);points.length=0;}
    }
    if(points.length>1)strokeTrail(c,points,j===0?tint:warm,peak,2.1);
    const pos=orbit(end,j);if((pos.z>=0)===front){glow(c,pos.x,pos.y,19,tint,peak*.45);sparkle(c,pos.x,pos.y,4.7,tint,peak);}
   }
  }
  // Specks are advected in an auroral field, not fixed-position CSS dots.
  function paintMote(i,x,y,radius,tint,fade,ang){
    if(i%11===0)sparkle(c,x,y,radius*1.5,tint,fade*.8);else{
     const x2=x-Math.sin(ang)*radius*3,y2=y+radius*2.4;c.save();c.globalCompositeOperation='lighter';c.strokeStyle=color(i%3?tint:warm,fade*.65);c.lineWidth=radius*.7;c.lineCap='round';c.beginPath();c.moveTo(x2,y2);c.lineTo(x,y);c.stroke();c.restore();glow(c,x,y,radius*3,tint,fade*.17);
    }
  }
  function motes(front){
   if(!animate)return;
   for(let i=0;i<seed.length;i++){
    const [a,b,d,e]=seed[i];if((e>.5)!==front)continue;
    if(!switching&&i>21)continue;
    const age=switching?clamp(q*1.22-a*.36):((t*.12+a)%1);
    if(switching&&(age===0||age===1))continue;
    const ang=b*TAU+age*(switching?4.4:.8),r=W*(.12+d*.35)*(switching?(.55+age*.8):.9);
    const x=cx+Math.cos(ang)*r,y=H*(.84-age*.72)+Math.sin(ang)*H*.07;
    const fade=Math.sin(Math.PI*age)*(switching?peak:.19),radius=(.6+d*1.65)*(switching?1.16:.8);
    paintMote(i,x,y,radius,tint,fade,ang);
   }
  }
  motes(false);ribbons(false);
  const entry=items.get(current.id);
  drawGarments({entry,switching,q,cx,cy,gW,gH,tint,peak});
  ribbons(true);motes(true);
  if(transition?.type==='equip'&&switching){const p=ease(q),y=H*(.90-.8*p);glow(c,cx,y,W*.27,tint,peak*.23);glow(c,cx,cy,H*.29,warm,peak*.12);}
  if(transition&&q>=1){transition=null;previous=null;onState('idle');}
  frame++;canvas.dataset.frame=String(frame);canvas.dataset.phase=switching?'enchanting':'idle';canvas.dataset.outfit=current.id;canvas.dataset.crest=ci===undefined?'none':current.id;
  if(entry){const d=fitMaterial(entry.box,gW,gH);canvas.dataset.garmentCenter=JSON.stringify([cx,cy]);canvas.dataset.garmentBounds=JSON.stringify([cx-d.width/2,cy-d.height/2,d.width,d.height]);}
  rafId=requestAnimationFrame(draw);
 }
 rafId=requestAnimationFrame(draw);
 return {
  async select(o){const seq=++epoch;await load(o);if(seq!==epoch||disposed)return false;previous=current;current=o;transition={type:'select',start:performance.now(),duration:1250};onState('select');return true;},
  async cast(){if(disposed)return;transition={type:'equip',start:performance.now(),duration:1250};onState('equip');if(motion&&!reduced.matches)await new Promise(r=>setTimeout(r,540));},
  dispose(){disposed=true;cancelAnimationFrame(rafId);},
  ready:()=>loaded,
 };
}
// Apply content-box centering to thumbnails without changing artwork pixels.
export async function centerThumb(img,o){
 const {box,im}=await garment(o);const visibleCenter=box[0]+box[2]/2;
 const offset=(im.naturalWidth*.5-visibleCenter)/im.naturalHeight;
 img.style.setProperty('--thumb-centre',String(offset));
 img.style.translate=`calc(${offset} * var(--thumb-height)) 0`;
}
