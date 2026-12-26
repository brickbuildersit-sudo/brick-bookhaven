// Palette variants modify only pre-authored robe-trim material. Geometry,
// frame timing, alpha, hands, face, book and cup remain the original Flow cels.
// The original wardrobe illustrations are unchanged. Full garment geometry
// changes (e.g. the sweater) need separate authored pose/gesture clips.
let active='gryffindor-base';
const hues={ravenclaw:213,hufflepuff:37,slytherin:151};
export const getRobe=()=>active;
export function setRobe(id){active=id==='casual'||Object.hasOwn(hues,id)?id:'gryffindor-base';cache.clear();}
const cache=new Map(),LIMIT=24;
let maskCanvas,maskCtx,celCanvas,celCtx;
const drinkPolygons=[
 [[143,130],[163,115],[187,118],[209,137],[199,159],[174,155],[152,147]],
 [[257,108],[285,112],[305,128],[290,147],[265,164],[255,151]],
 [[226,137],[251,135],[260,157],[253,190],[243,199],[229,184],[222,157]],
 [[90,209],[136,207],[153,236],[155,277],[137,301],[124,334],[122,355],[109,379],[72,383],[47,372],[88,345],[93,297],[105,263]],
 [[355,298],[375,309],[389,342],[409,372],[391,383],[365,379],[348,353]]
];
const polygons=[
 [[101,129],[123,114],[145,111],[167,124],[179,147],[160,160],[138,144],[111,149]],
 [[236,105],[256,107],[268,129],[246,154],[226,167],[224,148]],
 [[194,129],[219,128],[225,170],[205,178],[198,156]],
 [[140,230],[170,227],[177,239],[141,254],[121,273],[109,306],[108,342],[124,378],[88,385],[37,383],[13,374],[81,348],[81,312],[90,276],[114,243]],
 [[327,298],[346,307],[356,340],[376,368],[359,379],[328,373],[308,355]]
];
// R47: dedicated pair mask, reviewed at cels 0/44/72/119. Keep the moving book,
// skin and cat outside the mask; only stable shoulder/outer garment trim.
const pairPolygons=[
 [[104,138],[123,126],[141,128],[154,141],[146,153],[131,150],[111,148]],
 [[242,108],[257,111],[269,129],[261,148],[240,154],[234,133]],
 [[204,139],[224,139],[228,154],[211,158]],
 [[93,268],[107,262],[105,291],[99,321],[114,356],[121,375],[91,381],[35,379],[20,367],[73,347],[78,310]],
 [[332,321],[350,330],[360,361],[360,376],[340,378],[325,369]]
];
function maskFor(key,info){
 const isDrink=key==='massiel/drink',isPair=key==='pair/pet47';
 const dx=info.anchor[0]-192.37,dy=info.anchor[1]-388.29;
 if(!maskCanvas){maskCanvas=document.createElement('canvas');maskCtx=maskCanvas.getContext('2d',{willReadFrequently:true});}
 maskCanvas.width=info.w;maskCanvas.height=info.h;
 maskCtx.clearRect(0,0,info.w,info.h);maskCtx.fillStyle='#fff';
 maskCtx.save();if(isPair){maskCtx.beginPath();maskCtx.rect(0,0,360,info.h);maskCtx.clip();maskCtx.translate(info.anchor[0]-196.218181818,info.anchor[1]-391.054545455);}else if(!isDrink)maskCtx.translate(dx,dy);
 for(const [i,points] of (isPair?pairPolygons:isDrink?drinkPolygons:polygons).entries()){
  // Coffee moves the head, book and hands; only fixed hem and outer shoulder
  // are accepted for that gesture, keeping the moving cup/skin protected.

  maskCtx.beginPath();points.forEach(([x,y],i)=>i?maskCtx.lineTo(x,y):maskCtx.moveTo(x,y));maskCtx.closePath();maskCtx.fill();
 }
 maskCtx.restore();
 return maskCtx.getImageData(0,0,info.w,info.h).data;
}
const masks=new Map();
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function rgbHue(h,s,v){
 const chroma=v*s,t=chroma*(1-Math.abs((h/60)%2-1)),m=v-chroma;
 let r=0,g=0,b=0;
 if(h<60){r=chroma;g=t;}else if(h<120){r=t;g=chroma;}else if(h<180){g=chroma;b=t;}else if(h<240){g=t;b=chroma;}else if(h<300){r=t;b=chroma;}else{r=chroma;b=t;}
 return [r+m,g+m,b+m];
}
function protectedContactPixel(k,info){
  const x=k/4%info.w,y=Math.floor(k/4/info.w);return (x>=360||y<106||(x>=180&&x<235&&y<135)||(x>=348&&y>=200&&y<=285)||(x>=140&&x<=315&&y>=160&&y<=290) );
}
function tintRobePixel(d,k,mask,target){
  const r=d[k],g=d[k+1],b=d[k+2],v=Math.max(r,g,b),min=Math.min(r,g,b),delta=v-min;
  if(v<22||delta<10||r!==v)return;
  let hue=60*((g-b)/delta);if(hue<0)hue+=360;
  // Red/burgundy material only. Orange skin, leather, gold, and hair
  // highlights are not a tint source; luminance texture stays in the cloth.
  const redAngle=hue>330?hue-360:hue;
  if(redAngle>27||redAngle< -20||r-g<10)return;
  const weight=clamp((27-redAngle)/9,0,1)*clamp((r-g-10)/14,0,1)*(mask[k+3]/255);
  if(weight<.01)return;
  const saturation=clamp(delta/v*(target===37?1.3:.78),.15,.79);
  const [rr,gg,bb]=rgbHue(target,saturation,clamp(v*(target===37?1.47:1.04),0,255));
  d[k]=r+(rr-r)*weight;d[k+1]=g+(gg-g)*weight;d[k+2]=b+(bb-b)*weight;
}
export function materialCel(key,info,im,frame,sx,sy,robe=active){
 if((!key.startsWith('massiel/')&&key!=='pair/pet47')||!Object.hasOwn(hues,robe))return null;
 const id=robe+':'+key+':'+frame;
 if(cache.has(id)){const data=cache.get(id);cache.delete(id);cache.set(id,data);return data;}
 if(!masks.has(key))masks.set(key,maskFor(key,info));
 const mask=masks.get(key);
 if(!celCanvas){celCanvas=document.createElement('canvas');celCtx=celCanvas.getContext('2d',{willReadFrequently:true});}
 celCanvas.width=info.w;celCanvas.height=info.h;
 celCtx.drawImage(im,sx,sy,info.w,info.h,0,0,info.w,info.h);
 const data=celCtx.getImageData(0,0,info.w,info.h),d=data.data;
 const target=hues[robe];
 for(let k=0;k<d.length;k+=4){
  if(d[k+3]<12||mask[k+3]<1)continue;
  if(key==='pair/pet47'&&protectedContactPixel(k,info))continue;
  tintRobePixel(d,k,mask,target);
 }
 celCtx.putImageData(data,0,0);
 const rendered=document.createElement('canvas');rendered.width=info.w;rendered.height=info.h;rendered.getContext('2d').drawImage(celCanvas,0,0);
 cache.set(id,rendered);while(cache.size>LIMIT)cache.delete(cache.keys().next().value);
 return rendered;
}
