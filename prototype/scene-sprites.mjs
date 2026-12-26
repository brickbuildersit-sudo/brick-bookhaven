// Canvas-only primitives: no actor locations, user state, or timing.
export function cleanImage(img,path){
 const o=document.createElement('canvas');o.width=img.width;o.height=img.height;const x=o.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
 if(path.startsWith('backgrounds/'))return {im:o,box:[0,0,o.width,o.height]};
 const data=x.getImageData(0,0,o.width,o.height),a=data.data;let l=o.width,t=o.height,r=0,b=0;
 for(let y=0;y<o.height;y++)for(let q=0;q<o.width;q++){let k=(y*o.width+q)*4+3,alpha=a[k]; if(!path.startsWith('effects/'))a[k]=alpha<60?0:Math.min(255,Math.round((alpha-60)*255/195));if(a[k]>100){l=Math.min(l,q);r=Math.max(r,q+1);t=Math.min(t,y);b=Math.max(b,y+1);}}
 x.putImageData(data,0,0);return {im:o,box:[Math.max(0,l-2),Math.max(0,t-2),Math.min(o.width,r+2)-Math.max(0,l-2),Math.min(o.height,b+2)-Math.max(0,t-2)]};
}
export function createSceneSprites(c,art){
function sprite(path,x,y,h,opt={}){let {im,box:[a,b,w,d]}=art[path];let sw=h*w/d;c.save();c.translate(x,y);if(opt.flip)c.scale(-1,1);if(opt.rot)c.rotate(opt.rot);c.globalAlpha=opt.alpha??1;c.drawImage(im,a,b,w,d,-sw/2,-h,sw,h);c.restore();}
function shade(x,y,rx,ry,color){c.save();c.translate(x,y);c.scale(rx,ry);const g=c.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,color);g.addColorStop(1,'transparent');c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();}
function poly(points,w,h){c.moveTo(points[0][0]*w,points[0][1]*h);for(let i=1;i<points.length;i++)c.lineTo(points[i][0]*w,points[i][1]*h);c.closePath();}
function spriteHit(path,px,py,x,y,h,flip=false,tolerance=3){
 const obj=art[path];if(!obj)return false;const {im,box:[a,b,w,d]}=obj,s=h/d;
 const sx=a+w/2+(px-x)/s*(flip?-1:1),sy=b+(py-y+h)/s;
 const ctx=im.getContext('2d',{willReadFrequently:true});
 for(const [dx,dy] of [[0,0],[-tolerance,0],[tolerance,0],[0,-tolerance],[0,tolerance]]){
  const u=Math.floor(sx+dx/s),v=Math.floor(sy+dy/s);
  if(u>=a&&u<a+w&&v>=b&&v<b+d&&ctx.getImageData(u,v,1,1).data[3]>70)return true;
 }
 return false;
}
 return {sprite,shade,poly,spriteHit};
}
