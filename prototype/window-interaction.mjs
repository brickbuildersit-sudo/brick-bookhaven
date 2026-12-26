// R22: one physical hinged casement, one independent flying snitch.
// Pure state machine uses simulation seconds; no DOM timers or clip resets.
export const PORTAL=Object.freeze({x:294,y:39,w:40,h:126,entryX:315,entryY:102});
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
const lerp=(a,b,u)=>a+(b-a)*u;
const point=(x,y)=>({x,y});
const GATE=0.85, WINDOW_SECONDS=.85, ENTRY_SECONDS=2.1, EXIT_SECONDS=3.4, COOLDOWN=28, LAP_SECONDS=18.5;
const route=[point(318,125),point(370,80),point(410,114),point(365,163),point(280,148),point(231,93),point(165,135),point(245,178),point(318,125)];
function catmull(a,b,c,d,u){return .5*((2*b)+(-a+c)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u*u*u);}
function routeAt(time){
 const n=route.length-1,phase=(time%LAP_SECONDS+LAP_SECONDS)%LAP_SECONDS/LAP_SECONDS*n,j=Math.floor(phase),u=phase-j;
 const a=route[(j-1+n)%n],b=route[j%n],c=route[(j+1)%n],d=route[(j+2)%n];
 return {x:clamp(catmull(a.x,b.x,c.x,d.x,u),142,420),y:clamp(catmull(a.y,b.y,c.y,d.y,u),65,185)};
}
function bezier(a,b,c,d,u){const v=1-u;return {x:v*v*v*a.x+3*v*v*u*b.x+3*v*u*u*c.x+u*u*u*d.x,y:v*v*v*a.y+3*v*v*u*b.y+3*v*u*u*c.y+u*u*u*d.y};}
export function createWindowInteraction({initialOpen=false,emit=()=>{}}={}){
 let amount=initialOpen?1:0,target=amount,flight='outside',flightTime=0,insideTime=0,clock=0,cooldown=-1,admitAt=-1,exitFrom=null,closePending=false,flightPoint=null,spin=0,exitRequested=false;
 function begin(next){flight=next;flightTime=0;emit('snitch:'+next);}
 const gate=()=>amount>=GATE;
 function toggle(){
  if(target===0){target=1;closePending=false;emit('window:opening');if(flight==='outside'&&clock>=cooldown)admitAt=clock+.9;return true;}
  admitAt=-1;
  if(flight==='entering'||flight==='exiting'){closePending=true;emit('window:close-deferred');return true;}
  target=0;exitRequested=false;emit('window:closing');return true;
 }
 function release(){
  if(flight!=='inside'||target!==1||!gate()||closePending||exitRequested)return false;
  exitRequested=true;emit('snitch:release-requested');return true;
 }
 function stepEntering(){
   const u=clamp(flightTime/ENTRY_SECONDS);
   flightPoint=bezier(point(PORTAL.entryX,PORTAL.entryY),point(313,111),point(309,125),routeAt(0),u);
   if(u===1){begin('inside');insideTime=0;flightPoint=routeAt(0);if(closePending){closePending=false;target=0;exitRequested=false;emit('window:closing');}}
 }
 function stepInside(dt){
   insideTime+=dt;flightPoint=routeAt(insideTime);
   if(target===1&&gate()&&exitRequested){const next=routeAt(insideTime+.55);exitFrom={...flightPoint,control:point(flightPoint.x+(next.x-flightPoint.x)*2,flightPoint.y+(next.y-flightPoint.y)*2)};exitRequested=false;begin('exiting');}
 }
 function stepExiting(){
   const u=clamp(flightTime/EXIT_SECONDS),p=point(PORTAL.entryX,PORTAL.entryY);
   const tangent=exitFrom.control;
   flightPoint=bezier(exitFrom,tangent,point(317,105),p,u);
   if(u===1){begin('outside');flightPoint=null;cooldown=clock+COOLDOWN;if(closePending){closePending=false;target=0;emit('window:closing');}}
 }
 function stepCasement(dt){
  const was=amount;amount=clamp(amount+Math.sign(target-amount)*Math.min(Math.abs(target-amount),dt/WINDOW_SECONDS));
  if(was!==amount&&amount===target)emit(amount?'window:open':'window:closed');
  if(flight==='outside'&&gate()&&target===1&&admitAt>=0&&clock>=admitAt){admitAt=-1;insideTime=0;begin('entering');}
 }
 function step(dt,enabled=true){
  dt=clamp(dt,0,.05);clock+=dt;
  if(!enabled){amount=target=0;admitAt=-1;closePending=false;flight='outside';flightPoint=null;exitRequested=false;return;}
  stepCasement(dt);
  const prev=flightPoint;flightTime+=dt;
  switch(flight){
   case 'entering':stepEntering();break;
   case 'inside':stepInside(dt);break;
   case 'exiting':stepExiting();break;
   default:flightPoint=null;
  }
  if(prev&&flightPoint){const dx=flightPoint.x-prev.x,dy=flightPoint.y-prev.y;if(Math.hypot(dx,dy)>.006)spin=Math.atan2(dy,dx);}
 }
 function snapshot(){
  const transit=flight==='entering'?clamp(flightTime/ENTRY_SECONDS):flight==='exiting'?1-clamp(flightTime/EXIT_SECONDS):flight==='inside'?1:0;
  return {amount,target,phase:amount===0?'closed':amount===1?'open':target?'opening':'closing',flight,flightPoint:flightPoint?{...flightPoint}:null,transit,clock,spin,closePending,canToggle:!closePending,moving:amount!==target,openForView:amount>=GATE,canRelease:flight==='inside'&&target===1&&gate()&&!closePending&&!exitRequested};
 }
 return {toggle,release,step,snapshot};
}

// Capture the physical leaf before revealing the exterior. Only that pane
// moves; the stone, arch, neighboring mullions and existing sky stay intact.
export function createCasementRenderer(){
 const leaf=document.createElement('canvas');leaf.width=120;leaf.height=378;const lc=leaf.getContext('2d');
 function draw(ctx,amount,drawExterior){
  if(amount<=0)return;
  const {x,y,w,h}=PORTAL,u=ease(amount);
  const sx=ctx.canvas.width/480,sy=ctx.canvas.height/570;
  lc.clearRect(0,0,leaf.width,leaf.height);lc.drawImage(ctx.canvas,x*sx,y*sy,w*sx,h*sy,0,0,leaf.width,leaf.height);
  ctx.save();ctx.beginPath();ctx.rect(x+.7,y+.5,w-1.4,h-1);ctx.clip();drawExterior();
  // Dark inner jamb as genuine depth where the sash left its recess.
  const jamb=ctx.createLinearGradient(x,y,x+w,y);jamb.addColorStop(0,'#151311a0');jamb.addColorStop(.11,'#15131100');jamb.addColorStop(.91,'#15131100');jamb.addColorStop(1,'#151311b0');ctx.fillStyle=jamb;ctx.fillRect(x,y,w,h);ctx.restore();
  // Hinge at the left. Project the same rigid frame with vertical depth.
  // Strip projection maps the actual leaf pixels, not an invented texture.
  const width=w*Math.max(.095,Math.cos(u*1.22)),depth=8*u,n=24;
  for(let i=0;i<n;i++){
   const a=i/n,b=(i+1)/n,dx=x+width*a,dw=width*(b-a)+.32,top=y-depth*a*.55,bottom=y+h+depth*a*.65;
   ctx.drawImage(leaf,a*leaf.width,0,b*leaf.width-a*leaf.width,leaf.height,dx,top,dw,bottom-top);
  }
  ctx.strokeStyle='rgba(158,113,62,'+(.35+.35*u)+')';ctx.lineWidth=.65;ctx.beginPath();ctx.moveTo(x+width,y-depth*.55);ctx.lineTo(x+width,y+h+depth*.65);ctx.stroke();
 }
 return {draw};
}

// Draw independent rigid, hinged wings and the generated golden orb. The
// changing foreshortening belongs to wing joints alone, not the body's scale.
export function drawSnitch(ctx,pose,assets){
 if(!pose.flightPoint||pose.transit<=0)return false;
 const {x,y}=pose.flightPoint,q=pose.transit,clock=pose.clock;
 const f=.28+.72*q,opacity=clamp(q*4);
 const ball=assets.ball,left=assets.left,right=assets.right;
 if(!ball||!left||!right)return false;
 // The orb grows in perspective entering the room, not rhythmically.
 let body=18*f,wingLength=22*f,wingHeight=8.0*f;
 const speed=pose.flight==='inside'?4.2:5.5;
 const flap=Math.sin(clock*Math.PI*2*speed);
 const fold=(pose.flight==='inside'?1:Math.max(.18,q));
 const projected=(.20+.80*Math.abs(Math.cos(clock*Math.PI*2*speed)))*fold;
 ctx.save();ctx.translate(x,y);ctx.globalAlpha=opacity;
 // No particle trail: the resolved silhouette should read as a golden ball, not an insect.
 // Amber reflected light is small and deliberately local.
 let g=ctx.createRadialGradient(0,0,body*.1,0,0,body*1.4);g.addColorStop(0,'rgba(245,187,69,.25)');g.addColorStop(1,'rgba(245,187,69,0)');ctx.fillStyle=g;ctx.fillRect(-body*1.4,-body*1.4,body*2.8,body*2.8);
 // Both wings rotate from their actual attachment points.
 for(const side of [-1,1]){
   ctx.save();ctx.translate(side*body*.38,-body*.13);ctx.rotate(side*(.13+flap*.40));
   ctx.scale(side,1);
   // both supplied textures face away from the hinge in their own crop.
   const img=side<0?left:right;
   if(side<0){ctx.scale(-1,1);ctx.drawImage(img,-wingLength*projected,-wingHeight*.50,wingLength*projected,wingHeight);}
   else ctx.drawImage(img,0,-wingHeight*.50,wingLength*projected,wingHeight);
   ctx.restore();
 }
 ctx.save();ctx.rotate(.20*Math.sin(clock*5)+pose.spin*.14);ctx.drawImage(ball,-body/2,-body/2,body,body);ctx.restore();ctx.restore();return true;
}
