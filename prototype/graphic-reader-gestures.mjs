// Input adapter owns pointer tracking, pinch, gesture thresholds and scroll debounce.
export function mountGraphicReaderGestures({stageBody,p,pdfMode,surface,isPreparing,isReopening,isFoldLoading,isDead,getTurn,startPdfCurl,setZoom,step,toggleChrome,max,onPageVisible}){
 const listeners=[];
 function listen(event,handler){stageBody.addEventListener(event,handler);listeners.push(()=>stageBody.removeEventListener(event,handler));}
 const pointers=new Map();let gesture=null,multiTouch=false,pinch=null;
 listen('pointerdown',e=>{
  if(isPreparing()||isReopening()||surface.isRendering()||(isFoldLoading()&&!getTurn()))return;
  if(getTurn()&&!gesture)return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===1){gesture={id:e.pointerId,x:e.clientX,y:e.clientY,drag:false};multiTouch=false;}
  if(pointers.size===2){multiTouch=true;getTurn()?.cancel();gesture=null;if(p.mode!=='vertical'){const v=[...pointers.values()];pinch={distance:Math.hypot(v[0].x-v[1].x,v[0].y-v[1].y),zoom:p.zoom};}}
 });
 function updatePinch(){const v=[...pointers.values()],distance=Math.hypot(v[0].x-v[1].x,v[0].y-v[1].y);setZoom(Math.max(1,Math.min(4,pinch.zoom*distance/Math.max(1,pinch.distance))));for(const w of stageBody.querySelectorAll('.cr2-page')){w.dataset.zoom=String(p.zoom>1);w.style.setProperty('--scale',String(p.zoom));}}
 function beginDrag(e,dx,dy){
  if(!gesture.drag&&Math.abs(dx)>16&&Math.abs(dx)>Math.abs(dy)*1.5){const dir=(dx<0?1:-1)*(p.mode==='rtl'?-1:1),fold=startPdfCurl(dir);if(fold){gesture.drag=true;gesture.physical=dx<0?1:-1;gesture.fold=fold;try{stageBody.setPointerCapture(e.pointerId);}catch{}}}
 }
 listen('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch&&pointers.size===2){updatePinch();return;}
  if(multiTouch||!gesture||gesture.id!==e.pointerId)return;
  const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
  beginDrag(e,dx,dy);
  if(gesture.drag){if(e.cancelable)e.preventDefault();gesture.fold.drag(gesture.x,gesture.y,e.clientX,e.clientY);}
 });
 listen('pointercancel',e=>{pointers.delete(e.pointerId);if(gesture?.id===e.pointerId){gesture.fold?.cancel();gesture=null;}if(!pointers.size){pinch=null;multiTouch=false;}});
 function completeSwipe(dx,dy){
  const threshold=pdfMode&&p.panel<0?stageBody.clientWidth*.42:45;
  if(Math.abs(dx)>threshold&&Math.abs(dx)>Math.abs(dy)&&p.mode!=='vertical'&&p.zoom===1)step((dx<0?1:-1)*(p.mode==='rtl'?-1:1));else if(Math.abs(dx)<10&&Math.abs(dy)<10){toggleChrome();}
 }
 listen('pointerup',e=>{
  pointers.delete(e.pointerId);if(multiTouch||pinch){if(!pointers.size){pinch=null;multiTouch=false;}gesture=null;return;}if(!gesture||gesture.id!==e.pointerId)return;const g=gesture;gesture=null;const dx=e.clientX-g.x,dy=e.clientY-g.y;
  if(g.drag){g.fold.release(e.clientX,e.clientY,Math.abs(dx)>stageBody.clientWidth*.42&&g.physical===(dx<0?1:-1));return;}
  completeSwipe(dx,dy);
 });
 let scrollTimer=0,ignoreScrollUntil=0;
 function captureVisible(){clearTimeout(scrollTimer);if(isDead()||p.mode!=='vertical'||surface.isRendering()||getTurn())return;
  const items=[...stageBody.querySelectorAll('.cr2-page')],middle=stageBody.getBoundingClientRect().top+stageBody.clientHeight*.4;
  const distance=n=>{const r=n.getBoundingClientRect();return middle<r.top?r.top-middle:middle>=r.bottom?middle-r.bottom:0;};
  const near=items.reduce((best,n)=>!best||distance(n)<distance(best)?n:best,null);if(near){const i=Number(near.dataset.index);if(i!==p.index)onPageVisible(i,i>=Number(items.at(-1)?.dataset.index)-1&&i<max()-1);}
 }
 listen('scroll',()=>{if(p.mode!=='vertical'||surface.isRendering()||getTurn()||performance.now()<ignoreScrollUntil)return;clearTimeout(scrollTimer);const token=surface.token();scrollTimer=setTimeout(()=>{if(token===surface.token())captureVisible();},180);});
 return Object.freeze({captureVisible,beforeRender:()=>clearTimeout(scrollTimer),scrollAdjusted:value=>{ignoreScrollUntil=value;},destroy:()=>{clearTimeout(scrollTimer);pointers.clear();gesture=null;listeners.forEach(remove=>remove());}});
}
