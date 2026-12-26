// Geometry independent of DOM, scene size and theme. Coordinates are CSS px.
export const RADIAL_THEMES=Object.freeze({
 'gryffindor-base':Object.freeze({accent:'#e39a65',edge:'#e2b479',face:'#742c30',dark:'#38171b',ink:'#ffe3bb'}),
 ravenclaw:Object.freeze({accent:'#7bb9f5',edge:'#d6b883',face:'#224d80',dark:'#14273e',ink:'#e2eefe'}),
 hufflepuff:Object.freeze({accent:'#ffd171',edge:'#d9ad55',face:'#816017',dark:'#34291a',ink:'#fff0be'}),
 slytherin:Object.freeze({accent:'#83d2aa',edge:'#bdcbbf',face:'#2d654b',dark:'#18382d',ink:'#ddf3df'}),
 casual:Object.freeze({accent:'#d2b191',edge:'#9c826d',face:'#625345',dark:'#322820',ink:'#f3e2cb'})
});
export const themeFor=id=>RADIAL_THEMES[id]??RADIAL_THEMES.casual;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),deg=Math.PI/180;
function candidateArcs(count){return count===1?[0]:count===2?[70,90,120]:count===3?[120,150,180]:count===4?[165,210,240]:[Math.min(300,(count-1)*58),Math.min(330,(count-1)*70)];}
function fits(points,width,height,margin,minDist){
 if(points.some(p=>p.x<margin||p.x>width-margin||p.y<margin||p.y>height-margin))return false;
 return !points.some((p,i)=>points.slice(0,i).some(q=>Math.hypot(p.x-q.x,p.y-q.y)<minDist));
}
function fallbackRing({center,margin,width,height,count,preferred}){
 // Only very narrow/clipped scenes fall back to a center with room for a ring.
 const safe={x:clamp(center.x,margin+62,width-margin-62),y:clamp(center.y,margin+62,height-margin-62)};
 const points=Array.from({length:count},(_,i)=>{const a=(preferred+i*360/count)*deg;return {x:safe.x+62*Math.cos(a),y:safe.y+62*Math.sin(a),angle:a};});
 return {center:safe,points,radius:62};
}
function bestAtRadius(best,{radius,arcs,degrees,count,center,width,height,margin,minDist,preferred}){
  for(const arc of arcs)for(const mid of degrees){
   const points=Array.from({length:count},(_,i)=>{const a=(mid+(count===1?0:(i/(count-1)-.5)*arc))*deg;return {x:center.x+Math.cos(a)*radius,y:center.y+Math.sin(a)*radius,angle:a};});
   if(!fits(points,width,height,margin,minDist))continue;
   const turn=Math.abs(((mid-preferred+540)%360)-180);
   const score=radius*.8+turn*.15+(arc-arcs[0])*.05;
   if(!best||score<best.score)best={center,points,radius,score};
  }
 return best;
}
export function radialLayout({width,height,x,y,count,preferred=-90,diameter=44,radii=[54,62,70,80],arcChoices=null}){
 const margin=diameter/2+3;
 const center={x:clamp(x,margin,width-margin),y:clamp(y,margin,height-margin)};
 if(!count)return {center,points:[],radius:0};
 const minDist=diameter+2;
 const arcs=arcChoices??candidateArcs(count);
 let best=null;
 const degrees=Array.from({length:24},(_,i)=>preferred+(i%2?1:-1)*Math.ceil(i/2)*15);
 for(const radius of radii){
  best=bestAtRadius(best,{radius,arcs,degrees,count,center,width,height,margin,minDist,preferred});
  if(best&&radius>=best.radius+8)break;
 }
 if(best)return best;
 return fallbackRing({center,margin,width,height,count,preferred});
}

// The cabinet is centered under a reserved 58px crown, unlike free-form room
// targets. Keep its fan symmetric: shrink radius before rotating the sector.
// Its three/four actions remain above the first shelf and outside the moon.
export function cabinetRadialLayout({width,height,x,y,count,diameter=44,offset=58}){
 const margin=diameter/2+3,center={x,y};
 if(!count)return {center,points:[],radius:0};
 const arc=count===1?0:count===2?80:count===3?130:170;
 const half=arc*deg/2,axis=width/2-margin;
 const maxR=Math.min(66,y+offset-margin,half>0?axis/Math.sin(half):Infinity);
 const minR=count>1?(diameter+2)/(2*Math.sin((arc/(count-1))*deg/2)):0;
 // Normal supported cabinet dimensions permit the required radius. For
 // atypical extra actions/very tight containers use the general safe solver.
 if(count>4||maxR<Math.max(minR,diameter+2)){
  const plan=radialLayout({width,height:height+offset,x,y:y+offset,count,diameter,preferred:-90,radii:[Math.max(46,maxR),54,62],arcChoices:[arc||0]});
  plan.center.y-=offset;for(const p of plan.points)p.y-=offset;return plan;
 }
 const radius=maxR,points=Array.from({length:count},(_,i)=>{const a=(-90+(count===1?0:(i/(count-1)-.5)*arc))*deg;return{x:x+Math.cos(a)*radius,y:y+Math.sin(a)*radius,angle:a};});
 return {center,points,radius};
}
