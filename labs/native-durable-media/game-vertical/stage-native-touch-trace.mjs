// Diagnostic staging only: no text or content exposed, just event metadata.
import {stageNativeTouchGestures} from './stage-native-touch.mjs';
function sub(source,a,b){if(source.split(a).length!==2)throw Error('Trace anchor');return source.replace(a,b);}
export function stageNativeTouchTrace(source){
 let s=stageNativeTouchGestures(source);
 // Reconstruct the observed v1 hypothesis exactly; current v2 schedules on cancel.
 s=sub(s,"listen(body,'pointercancel',()=>{pointer=null;getCurl()?.cancel();scheduleTouchSelection();});","listen(body,'pointercancel',()=>{pointer=null;getCurl()?.cancel();});");
 s=sub(s,"function scheduleTouchSelection(){if(lastPointerType!=='touch')return;clearTimeout(selectionTimer);selectionTimer=setTimeout(()=>{if(!pointer&&!getCurl())handleSelection(getSelection());},150);}\n listen(body.ownerDocument,'selectionchange',scheduleTouchSelection);","listen(body.ownerDocument,'selectionchange',()=>{if(lastPointerType!=='touch')return;clearTimeout(selectionTimer);selectionTimer=setTimeout(()=>{if(!pointer&&!getCurl())handleSelection(getSelection());},150);});");
 s=sub(s,' let pointer=null,lastPointerType=',` const trace=body.ownerDocument.createElement('p');trace.style.cssText='position:fixed;left:4px;top:175px;background:#38265a;color:white;font:12px sans-serif;pointer-events:none;z-index:100000;max-width:100%';host.append(trace);let count=0,events=[],called=0;
 function report(kind){const sel=getSelection(),a=sel?.anchorNode,block=a?.parentElement?.closest('[data-block]');events.push(kind);if(events.length>5)events.shift();trace.textContent='TOUCH_TRACE '+(++count)+' '+events.join(',')+' type='+lastPointerType+' pointer='+!!pointer+' curl='+!!getCurl()+' collapsed='+sel?.isCollapsed+' len='+(sel?.toString().length||0)+' node='+a?.nodeType+' block='+!!block+' inside='+!!(block&&body.contains(block))+' calls='+called;}
 let pointer=null,lastPointerType=`);
 s=sub(s,'lastPointerType=e.pointerType;pointer=',"lastPointerType=e.pointerType;report('pointerdown');pointer=");
 s=sub(s,"listen(body,'pointercancel',()=>{pointer=null;", "listen(body,'pointercancel',()=>{pointer=null;report('pointercancel');");
 s=sub(s,"listen(body,'pointerup',e=>{", "listen(body,'pointerup',e=>{report('pointerup');");
 s=sub(s,"listen(body.ownerDocument,'selectionchange',()=>{if(lastPointerType!=='touch')return;", "listen(body.ownerDocument,'selectionchange',()=>{report('selectionchange');if(lastPointerType!=='touch')return;");
 s=sub(s,'lastSelectionKey=key;onSelection(',"lastSelectionKey=key;called++;report('onSelection');onSelection(");
 s=sub(s,'listeners.forEach(remove=>remove());','listeners.forEach(remove=>remove());trace.remove();');return s;
}
