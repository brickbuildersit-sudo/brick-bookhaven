// DOM input adapter; all semantic navigation and page-turn effects are commands.
export function mountTextReaderGestures({body,host,page,fixedSource,getCurl,startCurl,turn,magicAdvance,toggleChrome,onSelection,dismissHint,getSelection,createRange}){
 const listeners=[];
 function listen(target,event,handler){target.addEventListener(event,handler);listeners.push(()=>target.removeEventListener(event,handler));}
 let pointer=null,lastPointerType="",lastSelectionKey="",selectionTimer=null;listen(body,'pointerdown',e=>{if(getCurl())return;lastPointerType=e.pointerType;pointer={x:e.clientX,y:e.clientY,id:e.pointerId,drag:false};});
 listen(body,'pointermove',e=>{if(!pointer||pointer.id!==e.pointerId)return;const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
  if(!pointer.drag&&Math.abs(dx)>16&&Math.abs(dx)>Math.abs(dy)*1.5&&!getSelection()?.toString()){const direction=dx<0?1:-1;const effect=startCurl(direction);if(effect){pointer.drag=true;pointer.direction=direction;try{body.setPointerCapture(e.pointerId);}catch{}}}
  if(pointer.drag){if(e.cancelable)e.preventDefault();getCurl()?.drag(pointer.x,pointer.y,e.clientX,e.clientY);}
 });
 listen(body,'pointercancel',()=>{pointer=null;getCurl()?.cancel();scheduleTouchSelection();});
 function handleSelection(sel){
  if(!sel||sel.isCollapsed||!sel.toString().trim()){lastSelectionKey='';return false;}
  const anchorNode=sel.anchorNode?.parentElement?.closest('[data-block]'),focusNode=sel.focusNode?.parentElement?.closest('[data-block]');
  if(anchorNode===focusNode&&anchorNode&&body.contains(anchorNode)){const range=sel.getRangeAt(0),before=createRange();before.selectNodeContents(anchorNode);before.setEnd(range.startContainer,range.startOffset);const start=Number(anchorNode.dataset.start)+before.toString().length;const end=start+sel.toString().length,key=JSON.stringify([anchorNode.dataset.block,start,end]);if(lastSelectionKey!==key){lastSelectionKey=key;onSelection({block:anchorNode.dataset.block,start,end});}}
  return true;
 }
 function handleTap(e){
  const rect=body.getBoundingClientRect(),rel=(e.clientX-rect.left)/rect.width;
  dismissHint();if(fixedSource){toggleChrome();}else if(rel<.13)magicAdvance(-1);else if(rel>.87)magicAdvance(1);else toggleChrome();
 }
 listen(body,'pointerup',e=>{
  if(!pointer)return;const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y,drag=pointer.drag;pointer=null;if(drag){const rect=page.getBoundingClientRect();getCurl()?.release(e.clientX,e.clientY,Math.abs(dx)>rect.width*.42);return;}
  if(Math.abs(dx)>(fixedSource?page.getBoundingClientRect().width*.42:45)&&Math.abs(dx)>Math.abs(dy)*1.4&&!getSelection()?.toString()){turn(dx<0?1:-1);return;}
  if(handleSelection(getSelection()))return;
  if(Math.abs(dx)<12&&Math.abs(dy)<12)handleTap(e);
 });
 // Android native action mode may select after pointercancel; handles bypass body pointerup.
 function scheduleTouchSelection(){if(lastPointerType!=='touch')return;clearTimeout(selectionTimer);selectionTimer=setTimeout(()=>{if(!pointer&&!getCurl())handleSelection(getSelection());},150);}
 listen(body.ownerDocument,'selectionchange',scheduleTouchSelection);
 const textEditingKey=e=>e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||Boolean(getSelection()?.toString());
 listen(body,'keydown',e=>{
  const readingTarget=e.target===body||(e.target.parentElement===body&&e.target.matches('.rv2-block[data-block]'));
  if(!readingTarget||e.repeat||textEditingKey(e))return;
  if(e.key==='Enter'||e.key===' '){dismissHint();toggleChrome(true);e.preventDefault();}
 });
 listen(host,'keydown',e=>{if(e.target.matches('input,textarea')||textEditingKey(e))return;if(e.key==='ArrowRight'){turn(1);e.preventDefault();}if(e.key==='ArrowLeft'){turn(-1);e.preventDefault();}});
 return ()=>{pointer=null;clearTimeout(selectionTimer);listeners.forEach(remove=>remove());};
}
