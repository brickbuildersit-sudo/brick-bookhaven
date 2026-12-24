// Independent effects in design coordinates (1024 x 1536). The raster plate
// deliberately contains no baked flame, floating steam, or falling snow.
import {GLASS_APERTURES} from './window-layers.mjs';
export const effectsScript = String.raw`
(function(){
const canvas=document.querySelector('.effects'),snowCanvas=document.querySelector('.snow'),stage=document.querySelector('.stage'),btn=document.querySelector('.pause');
if(!canvas||!snowCanvas||!stage||!btn)return;
const ctx=canvas.getContext('2d'),snowCtx=snowCanvas.getContext('2d');if(!ctx||!snowCtx)return;
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
let manualPause=false,raf=0,elapsed=0,last=0, painted=-Infinity, sizeScale=1,frames=0;
const W=1024,H=1536, tau=Math.PI*2;
const rects=${JSON.stringify(GLASS_APERTURES)};
let textClearance=[];
function measureTextClearance(){
 const box=stage.getBoundingClientRect(),scale=1024/box.width;
 textClearance=[...stage.querySelectorAll('.header p,.header h1')].flatMap(el=>{
  const range=document.createRange();range.selectNodeContents(el);
  return [...range.getClientRects()].map(r=>[(r.left-box.left)*scale-14,(r.top-box.top)*scale-11,r.width*scale+28,r.height*scale+22]);
 });
}
function rand(seed){let x=Math.sin(seed*127.1+311.7)*43758.5453;return x-Math.floor(x)}
const flakes=Array.from({length:120},(_,i)=>({u:rand(i+1),v:rand(i+91),z:rand(i+182),phase:rand(i+273)*tau}));
function drawSnow(t){
 const c=snowCtx;
 c.save();c.beginPath();for(const [x,y,w,h] of rects)c.rect(x,y,w,h);c.clip();
 for(const f of flakes){
  const z=f.z,x=510+((f.u*540+t*(3+z*5)+Math.sin(t*.65+f.phase)*7)%540+540)%540;
  const y=((f.v*366+t*(10+z*19))%366+366)%366-25;
  c.globalAlpha=.22+z*.40;c.fillStyle='#e6edff';c.beginPath();c.ellipse(x,y,1.2+1.7*z,1.2+1.8*z,0,0,tau);c.fill();
 }
 c.restore();
 // UI text is in the room, in front of the window; keep the exterior
 // particles out of its actual measured glyph-line bounds at every viewport.
 for(const [x,y,w,h] of textClearance)c.clearRect(x,y,w,h);
}
function flameShape(h,w,sway,phase){
 ctx.beginPath();ctx.moveTo(114,331);
 ctx.bezierCurveTo(114-w*.65,329,114-w*.82,310,114-w*.62,292);
 ctx.bezierCurveTo(114-w*.37,269,114+sway*.8-w*.20,249,114+sway,331-h);
 ctx.bezierCurveTo(114+sway+w*.26,256,114+w*.55+Math.sin(phase)*2,279,114+w*.67,299);
 ctx.bezierCurveTo(114+w*.88,318,114+w*.48,331,114,331);ctx.closePath();
}
function drawFlame(t){
 const phase=t*6.2, sw=4.2*Math.sin(t*2.8)+2.4*Math.sin(t*6.4),h=111+4*Math.sin(t*5.3)+3*Math.sin(t*8.7),w=24+2.8*Math.sin(t*4.5);
 ctx.save();
 const halo=ctx.createRadialGradient(114+sw*.2,281,1,114+sw*.2,281,79);
 halo.addColorStop(0,'rgba(255,168,47,'+(.21+.035*Math.sin(phase))+')');halo.addColorStop(.38,'rgba(255,131,22,.12)');halo.addColorStop(1,'rgba(255,109,9,0)');
 ctx.fillStyle=halo;ctx.fillRect(34,202,160,160);
 const grad=ctx.createLinearGradient(114,331-h,114,331);
 grad.addColorStop(0,'rgba(255,171,39,.75)');grad.addColorStop(.18,'#ffb83e');grad.addColorStop(.49,'#fff0a1');grad.addColorStop(.77,'#fff5bf');grad.addColorStop(.94,'#fbaa3b');grad.addColorStop(1,'rgba(66,67,155,.67)');
 ctx.shadowColor='rgba(255,132,25,.66)';ctx.shadowBlur=16;flameShape(h,w,sw,phase);ctx.fillStyle=grad;ctx.fill();ctx.shadowBlur=0;
 ctx.beginPath();ctx.moveTo(114,326);ctx.bezierCurveTo(104,318,108,297,115+sw*.5,268+6*Math.sin(t*2.6));ctx.bezierCurveTo(124,298,123,318,114,326);ctx.closePath();
 const core=ctx.createLinearGradient(114,275,114,328);core.addColorStop(0,'rgba(255,247,202,0)');core.addColorStop(.42,'rgba(255,255,228,.9)');core.addColorStop(1,'rgba(255,224,119,.62)');ctx.fillStyle=core;ctx.fill();
 // dark wick tip sits in front of the base, exactly on the original wick.
 ctx.strokeStyle='#4c2c20';ctx.lineWidth=2.0;ctx.beginPath();ctx.moveTo(114,345);ctx.lineTo(114,329);ctx.stroke();ctx.restore();
}
function drawSteam(t){
 ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
 for(let i=0;i<5;i++){
  const age=(t*.19+i*.205)%1,base=847+i*6, alpha=Math.sin(age*Math.PI)*(.17+i*.011);
  if(alpha<=.003)continue;
  const rise=79+78*age, width=10+18*age;
  ctx.beginPath();
  for(let j=0;j<=34;j++){
   const v=j/34, y=398-rise*v, drift=15*Math.sin(t*1.2+v*5+i*.8)*v+24*age*v;
   const x=base+drift+width*Math.sin(v*5.7+t*.66+i*1.5)*v;
   if(j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)
  }
  const g=ctx.createLinearGradient(0,398,0,398-rise);
  g.addColorStop(0,'rgba(255,248,227,0)');g.addColorStop(.18,'rgba(240,226,207,'+alpha*.65+')');g.addColorStop(.55,'rgba(229,225,221,'+alpha+')');g.addColorStop(1,'rgba(232,234,237,0)');
  ctx.strokeStyle=g;ctx.lineWidth=3.6+7*age;ctx.shadowColor='rgba(237,232,222,'+alpha*.6+')';ctx.shadowBlur=8+9*age;ctx.stroke();
 }
 ctx.restore();
}
function paint(t){canvas.dataset.frames=String(++frames);canvas.dataset.elapsed=t.toFixed(4);ctx.setTransform(sizeScale,0,0,sizeScale,0,0);ctx.clearRect(0,0,W,H);snowCtx.setTransform(sizeScale,0,0,sizeScale,0,0);snowCtx.clearRect(0,0,W,H);drawSnow(t);drawFlame(t);drawSteam(t);}
function resize(){sizeScale=Math.min(1,Math.max(.38,stage.clientWidth/1024*Math.min(window.devicePixelRatio||1,2)));canvas.width=Math.floor(W*sizeScale);canvas.height=Math.floor(H*sizeScale);snowCanvas.width=canvas.width;snowCanvas.height=canvas.height;measureTextClearance();paint(elapsed);}
function stopped(){return manualPause||reduced.matches||document.hidden}
function tick(ms){if(stopped()){raf=0;last=0;return}if(last)elapsed+=Math.min(.066,(ms-last)/1000);last=ms;if(ms-painted>=32){paint(elapsed);painted=ms}raf=requestAnimationFrame(tick)}
function update(){canvas.dataset.motion=stopped()?'paused':'active';btn.setAttribute('aria-pressed',String(manualPause||reduced.matches));btn.setAttribute('aria-label',manualPause?'Reanudar animación':'Pausar animación');if(stopped()){if(raf)cancelAnimationFrame(raf);raf=0;last=0;paint(elapsed)}else if(!raf){last=0;raf=requestAnimationFrame(tick)}}
btn.addEventListener('click',()=>{manualPause=!manualPause;update()});
document.addEventListener('visibilitychange',update);reduced.addEventListener('change',update);
new ResizeObserver(resize).observe(stage);resize();update();
})();
`;
