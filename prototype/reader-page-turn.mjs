import {emitSound} from './sound-mixer.mjs';
// StPageFlip is a visual-only layer. Live text stays in the semantic reader.
// Two local clones: no capture, transfer, or persistence of book text.
import {PageFlip} from './vendor/page-flip/page-flip.mjs';
export function makePageTurn(host,page,oldPage,newPage,direction,onDone){
 const rect=page.getBoundingClientRect(),w=Math.round(rect.width),h=Math.round(rect.height);
 if(w<100||h<100)return null;
 const box=document.createElement('div');box.className='rv2-curl';box.setAttribute('aria-hidden','true');box.inert=true;box.dataset.bhReverse=String(direction<0);
 const bounds=host.getBoundingClientRect();Object.assign(box.style,{left:(rect.left-bounds.left)+'px',top:(rect.top-bounds.top)+'px',width:w+'px',height:h+'px'});
 host.append(box);
 // Portrait reverse in StPageFlip paints its previous page as the front of
 // the moving sheet, with no bottom page. Mirror the forward geometry instead
 // (counter-mirror the leaf contents in CSS) so both turns expose the genuine
 // target behind a paper-only verso. Progress still commits once in the caller.
 const pages=[oldPage,newPage],start=0;
 const wrappers=pages.map(node=>{const wrapper=document.createElement('div');wrapper.className='rv2-curl-leaf';wrapper.dataset.bhBlankVerso='true';node.removeAttribute('aria-label');for(const n of node.querySelectorAll('[tabindex]'))n.removeAttribute('tabindex');wrapper.append(node);box.append(wrapper);return wrapper;});
 let flip,done=false,timer=0,ready=false,queued=null;
 function finish(commit){if(done)return;done=true;clearTimeout(timer);try{flip?.destroy();}catch{}box.remove();onDone(commit);}
 try{
   flip=new PageFlip(box,{width:w,height:h,size:'fixed',usePortrait:true,autoSize:false,startPage:start,useMouseEvents:false,showPageCorners:false,drawShadow:true,maxShadowOpacity:.45,flippingTime:480});
   flip.on('init',()=>{if(done)return;ready=true;if(queued)queued();});
   flip.on('changeState',e=>{if(ready&&e.data==='read'&&settling)finish(flip.getCurrentPageIndex()!==start);});
   flip.loadFromHTML(wrappers);
 }catch{try{flip?.destroy();}catch{}box.remove();return null;}
 let settling=false; const at=(x,y)=>({x:Math.max(1,Math.min(w-1,direction<0?w-(x-rect.left):x-rect.left)),y:Math.max(1,Math.min(h-1,y-rect.top))});
 const whenReady=fn=>{if(ready)fn();else queued=fn;};
 return {
   drag(x0,y0,x,y){if(done||settling)return;whenReady(()=>{if(!this.started){this.started=true;flip.startUserTouch(at(x0,y0));}flip.userMove(at(x,y),true);});},
   release(x,y,commit){if(done||settling)return;settling=true;whenReady(()=>{if(commit)emitSound('reader:page');if(this.started){flip.userStop(at(x,y),true);flip.getFlipController().stopMove(commit);}else if(commit){flip.flipNext('top');}else finish(false);});timer=setTimeout(()=>finish(flip.getCurrentPageIndex()!==start),850);},
   cancel(){finish(false);}
 };
}
