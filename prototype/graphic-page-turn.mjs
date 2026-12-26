const el=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n;};
// Owns ephemeral buffers, queued gestures, animation completion and fallback only.
export function startGraphicPageTurn({stage,stageBody,surface,index,currentIndex,physical,token,indicesAt,isActive,makeEffect,onStart,onFinish,onCommit,onFallback,onSound,onPrepared}){
  const {draw,visualBounds,bitmap}=surface;
  const viewport=stageBody.getBoundingClientRect(),owned=new Set();let rect;try{rect=visualBounds(stageBody);}catch{return null;}
  if(rect.width<100||rect.height<100)return null;
  const anchor=el('div','cr2-curl-anchor');anchor.setAttribute('aria-hidden','true');anchor.inert=true;const stageRect=stage.getBoundingClientRect();Object.assign(anchor.style,{width:rect.width+'px',height:rect.height+'px',left:(rect.left-stageRect.left)+'px',top:(rect.top-stageRect.top)+'px'});stage.append(anchor);
  const buffer=el('div','cr2-body cr2-curl-buffer');buffer.setAttribute('aria-hidden','true');buffer.inert=true;
  Object.assign(buffer.style,{width:viewport.width+'px',height:viewport.height+'px',left:(viewport.left-stageRect.left)+'px',top:(viewport.top-stageRect.top)+'px'});
  // Re-render the current source page offscreen at fold size. Copying the live
  // canvas triggers costly compositor readback on mobile after vertical stacks.
  const oldBuffer=buffer.cloneNode(false);stage.append(oldBuffer,buffer);let done=false,effect=null,lastDrag=null,released=null,ready=false,frame=0,deadline=0;
  const cleanup=()=>{oldBuffer.remove();buffer.remove();anchor.remove();for(const u of owned)URL.revokeObjectURL(u);owned.clear();};
  const finish=commit=>{
   if(done)return;done=true;clearTimeout(deadline);cancelAnimationFrame(frame);onFinish();
   if(commit&&ready&&isActive()){onCommit(index,buffer);}
   cleanup();
  };
  // PageFlip's portrait flipPrev/Next shortcut can settle immediately
  // without a visible curl. Drive the very same fold controller from a
  // physical corner before releasing it, even for a toolbar arrow or a
  // fast swipe that released before its adjacent bitmap was ready.
  const animateCommit=()=>{
   const edge=physical>0?rect.right-3:rect.left+3,y=rect.top+Math.max(8,rect.height*.22),start=performance.now(),delta=-physical*rect.width*.35;
   const tick=now=>{if(done||!effect)return;const t=Math.max(.08,Math.min(1,(now-start)/165));const x=edge+delta*t;effect.drag(edge,y,x,y);if(t<1)frame=requestAnimationFrame(tick);else effect.release(x,y,true);};
   frame=requestAnimationFrame(tick);
  };
  const proxy={
   drag(x0,y0,x,y){if(done||released)return;const edge=physical>0?rect.right-3:rect.left+3;lastDrag=[edge,y0,edge+x-x0,y];effect?.drag(...lastDrag);},
   release(x,y,commit){if(done||released)return;released={x,y,commit};if(!effect&&!commit){finish(false);return;}if(effect){if(commit&&!lastDrag)animateCommit();else effect.release(x,y,commit);}},
   cancel(){if(effect)effect.cancel();else finish(false);}
  };
  onStart(proxy);
  // Any failed/slow adjacency must restore navigation, never leave a frozen reader.
  const safeFallback=()=>{if(done)return;const commit=released?.commit;finish(false);if(commit&&isActive())onFallback(index);};
  deadline=setTimeout(safeFallback,7000);
  const stopped=()=>done||!isActive();
  async function drawPages(at,target,message,bounds){
   for(const i of indicesAt(at)){
    if(stopped())return false;
    const drawResult=bounds?await draw(i,target,token,bounds):await draw(i,target,token);
    if(!drawResult)throw Error(message);
   }
   return !stopped();
  }
  function settlePreparedEffect(){
    if(!effect){if(released?.commit)onSound();finish(Boolean(released?.commit));return;}
    if(lastDrag&&!released)effect.drag(...lastDrag);
    if(released){if(released.commit)animateCommit();else effect.release(released.x,released.y,false);}
  }
  (async()=>{
   try{
    if(!await drawPages(index,buffer,'Página adyacente no disponible.')||stopped())return;
    if(!await drawPages(currentIndex,oldBuffer,'Página actual no disponible.',rect)||stopped())return;
    const old=await bitmap(oldBuffer,owned,rect);if(stopped()){cleanup();return;}
    const next=await bitmap(buffer,owned,rect);if(stopped()){cleanup();return;}ready=true;clearTimeout(deadline);
    effect=makeEffect(anchor,old,next,physical,commit=>finish(Boolean(commit&&released?.commit)));
    settlePreparedEffect();
   }catch{if(!done)safeFallback();else cleanup();}finally{onPrepared(proxy);}
  })();
  return proxy;
 }
