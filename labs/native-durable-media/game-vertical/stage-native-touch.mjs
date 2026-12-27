// Staging-only Android selection adapter. Product source is not changed by this experiment.
function replaceOnce(source,old,next){if(source.split(old).length!==2)throw Error('Touch selection stage preimage');return source.replace(old,next);}
export function stageNativeTouchGestures(source){
 let out=replaceOnce(source,' let pointer=null;listen(body,\'pointerdown\',e=>{if(getCurl())return;pointer=', ' let pointer=null,lastPointerType="",lastSelectionKey="",selectionTimer=null;listen(body,\'pointerdown\',e=>{if(getCurl())return;lastPointerType=e.pointerType;pointer=');
 out=replaceOnce(out,"  if(!sel||sel.isCollapsed||!sel.toString().trim())return false;","  if(!sel||sel.isCollapsed||!sel.toString().trim()){lastSelectionKey='';return false;}");
 out=replaceOnce(out,'if(anchorNode===focusNode&&anchorNode){','if(anchorNode===focusNode&&anchorNode&&body.contains(anchorNode)){');
 out=replaceOnce(out,'onSelection({block:anchorNode.dataset.block,start,end:start+sel.toString().length});',"const end=start+sel.toString().length,key=JSON.stringify([anchorNode.dataset.block,start,end]);if(lastSelectionKey!==key){lastSelectionKey=key;onSelection({block:anchorNode.dataset.block,start,end});}");
 out=replaceOnce(out,"listen(body,'pointercancel',()=>{pointer=null;getCurl()?.cancel();});","listen(body,'pointercancel',()=>{pointer=null;getCurl()?.cancel();scheduleTouchSelection();});");
 out=replaceOnce(out," listen(host,'keydown'", " // Android native action mode may select after pointercancel; handles bypass body pointerup.\n function scheduleTouchSelection(){if(lastPointerType!=='touch')return;clearTimeout(selectionTimer);selectionTimer=setTimeout(()=>{if(!pointer&&!getCurl())handleSelection(getSelection());},150);}\n listen(body.ownerDocument,'selectionchange',scheduleTouchSelection);\n listen(host,'keydown'");
 return replaceOnce(out,'return ()=>{pointer=null;listeners.forEach(remove=>remove());};','return ()=>{pointer=null;clearTimeout(selectionTimer);listeners.forEach(remove=>remove());};');
}

export function stageNativeNoteReader(source){return replaceOnce(source,"onSelection:value=>{selected=value;setPane('note');},","onSelection:value=>{selected=value;if(pane!=='note')setPane('note');},");}
export function stageNativeNotePanes(source){
 let out=replaceOnce(source,'commands.playSelection(selected);','const current=getSelected();if(current)commands.playSelection(current);');
 out=replaceOnce(out,"commands.saveNote(selected,'');","const current=getSelected();if(current)commands.saveNote(current,'');");
 return replaceOnce(out,'commands.saveNote(selected,field.value);','const current=getSelected();if(current)commands.saveNote(current,field.value);');
}
