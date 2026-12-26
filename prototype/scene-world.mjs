import {decorFootprints} from './decor-catalog.mjs';
// Deterministic navigation plane in existing 480x570 room coordinates.
// Rects are solid ground footprints, not graphic silhouette rectangles.
// Every walking segment is swept against expanded footprints. A cat jumping
// onto a reserved chair uses one explicit elevated route; depth is behind Massiel.
export const W=480,H=570;
export const POINTS=Object.freeze({
  catHome:{x:386,y:456},pet:{x:386,y:456},rightFloor:{x:370,y:450},
  rightMid:{x:354,y:391},rightBack:{x:354,y:318},chairLaunch:{x:239,y:318},
  chair:{x:121,y:345}
});
export const RADIUS=18;
export const FOOTPRINTS=Object.freeze([
  {name:'massiel',x1:81,y1:425,x2:294,y2:477},
  {name:'chair',x1:30,y1:374,x2:193,y2:410,config:'chair'},
  {name:'telescope',x1:375,y1:270,x2:438,y2:307,config:'telescope'},
  {name:'table',x1:23,y1:429,x2:92,y2:479}
]);
const EPS=.001;
export const point=(p)=>typeof p==='string'?POINTS[p]:p;
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function obstacles(config={}){return [...FOOTPRINTS.filter(r=>!r.config||config[r.config]!==false),...decorFootprints(config.decorItems)];}
export function collisionAt(x,y,config={},radius=RADIUS){
 if(x<24||x>W-24||y<288||y>H-58)return 'outside-room';
 for(const r of obstacles(config))if(x>=r.x1-radius&&x<=r.x2+radius&&y>=r.y1-radius&&y<=r.y2+radius)return r.name;
 return null;
}
export function segmentCollision(a,b,config={}){
 a=point(a);b=point(b);const count=Math.max(1,Math.ceil(distance(a,b)/2));
 for(let i=0;i<=count;i++){const k=i/count;let hit=collisionAt(a.x+(b.x-a.x)*k,a.y+(b.y-a.y)*k,config);if(hit)return hit;}
 return null;
}
const GRAPH=['catHome','pet','rightFloor','rightMid','rightBack','chairLaunch'];
// Deterministic shortest unobstructed path using fixed safe waypoints plus start/end.
function nextNode(nodes,d,visited){
  let best=-1;for(let i=0;i<nodes.length;i++)if(!visited.has(i)&&(best<0||d[i]<d[best]))best=i;
 return best;
}
function relaxEdges(best,nodes,d,prev,visited,config){
  for(let j=1;j<nodes.length;j++){if(visited.has(j)||j===best)continue;
   if(segmentCollision(nodes[best],nodes[j],config))continue;
   const cost=d[best]+distance(nodes[best],nodes[j]);if(cost+EPS<d[j]){d[j]=cost;prev[j]=best;}
  }
}
export function findGroundPath(from,to,config={}){
 from=point(from);to=point(to);
 if(collisionAt(from.x,from.y,config)||collisionAt(to.x,to.y,config))return null;
 if(distance(from,to)<EPS)return [];
 const nodes=[{x:from.x,y:from.y},{x:to.x,y:to.y},...GRAPH.map(k=>POINTS[k])];
 const d=Array(nodes.length).fill(Infinity),prev=Array(nodes.length).fill(-1),visited=new Set();d[0]=0;
 while(visited.size<nodes.length){
  const best=nextNode(nodes,d,visited);
  if(best<0||!Number.isFinite(d[best]))break;if(best===1)break;visited.add(best);
  relaxEdges(best,nodes,d,prev,visited,config);
 }
 if(!Number.isFinite(d[1]))return null;
 let path=[],i=1;while(i>0){path.unshift({...nodes[i]});i=prev[i];}
 return path.filter((p,i)=>distance(p,i?path[i-1]:from)>EPS);
}
export function walkSegments(from,to,config={}){
 from=point(from);to=point(to);if(!from||!to)return null;
 if(config.chair!==false&&(distance(from,POINTS.chair)<EPS||distance(to,POINTS.chair)<EPS))return null;
 // Never diagonal-cut across Massiel at the draw-order boundary. Cross from
 // foreground to rear strip exclusively on her right-side corridor.
 const targets=(from.y>=407)!==(to.y>=407)?[POINTS.rightMid,to]:[to];
 let all=[],cur=from;for(const dest of targets){const p=findGroundPath(cur,dest,config);if(!p)return null;all.push(...p);cur=dest;}
 return all.map(to=>({kind:'walk',to}));
}
export function chairRoute(from,config={}){
 if(config.chair===false)return null;
 const walk=walkSegments(from,'chairLaunch',config);if(!walk)return null;
 return [...walk,{kind:'jump',to:{...POINTS.chair},chair:true,direction:'up'},{kind:'land',chair:true,to:{...POINTS.chair}}];
}
export function exitChairRoute(to,config={}){
 if(config.chair===false)return null;
 const walk=walkSegments('chairLaunch',to,config);if(!walk)return null;
 return [{kind:'jump',to:{...POINTS.chairLaunch},chair:true,direction:'down'},{kind:'land',chair:false,to:{...POINTS.chairLaunch}},...walk];
}
export function depthForCat(y,state,onChair=false,chairTransfer=false){return (onChair||chairTransfer||state==='chair'||y<407)?'behind':'front';}
export function perspectiveForCat(y,onChair=false){return onChair?.68:Math.min(1,Math.max(.72,.72+(y-318)/(454-318)*.28));}
