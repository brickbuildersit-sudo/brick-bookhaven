import {searchDocument,locate} from './reader-document.mjs';
// Pane owner: search cancellation and DOM are local; navigation/persistence use commands.
export function createReaderPanes({overlay,doc,blocks,sourceMeta,onJumpSource,onSearch,getPane,getAudio,getSelected,record,close,go,el,ico,item,commands,renderSettings,isActive=()=>true,onAnnotationConfirmed=()=>{},onAnnotationFailure=()=>{}}){
 let searchAbort=null,busy=false,generation=0,controls=[];
 function cancelSearch(){searchAbort?.abort();searchAbort=null;}
 function annotationControl(node){node.disabled=busy;controls.push(node);return node;}
 function setBusy(value){busy=value;for(const node of controls)node.disabled=value;}
 function submit(action,after){
  if(busy||!isActive())return false;
  const owner=generation,pane=getPane();
  function finish(ok){
   if(!isActive()){busy=false;return false;}
   setBusy(false);
   if(ok===false){onAnnotationFailure();return false;}
   onAnnotationConfirmed();
   if(owner===generation&&pane===getPane())after();
   else if(getPane()==='marks')render();
   return true;
  }
  let receipt;try{receipt=action();}catch{return finish(false);}
  if(receipt&&typeof receipt.then==='function'){setBusy(true);return Promise.resolve(receipt).then(finish,()=>finish(false));}
  return finish(receipt);
 }
 function renderIndex(){if(sourceMeta&&onJumpSource){const page=el('input','rv2-query');page.type='number';page.min=1;page.max=sourceMeta.total;page.value=sourceMeta.page;page.setAttribute('aria-label','Ir a página original');const jumpPage=ico('right','Ir a página original',()=>{close();onJumpSource(Math.max(1,Math.min(sourceMeta.total,Number(page.value)||1)),{audio:getAudio()});});overlay.append(el('p',null,'Página original de '+sourceMeta.total),page,jumpPage);if(sourceMeta.emptyPages)overlay.append(el('small',null,sourceMeta.emptyPages+' páginas sin texto extraíble. Para leerlas usa el PDF original.'));}const rows=doc.chapters.length?doc.chapters:blocks.filter((b,i)=>i===0||b.sourcePage&&b.sourcePage!==blocks[i-1]?.sourcePage).map(b=>({id:b.id,title:b.sourcePage?'Página '+b.sourcePage:'Comienzo'}));for(const ch of rows)overlay.append(item(ch.title,()=>go({block:ch.id,offset:0})));}
 function renderSearch(){const q=el('input','rv2-query');q.type='search';q.placeholder='Buscar en el libro';q.setAttribute('aria-label','Buscar en el libro');const results=el('div');q.oninput=async()=>{searchAbort?.abort();const ac=new AbortController();searchAbort=ac;const query=q.value;results.replaceChildren();if(!query.trim())return;if(onSearch)results.append(el('p',null,'Buscando en el documento…'));try{const matches=onSearch?await onSearch(query,{signal:ac.signal}):searchDocument(doc,query);if(ac.signal.aborted||getPane()!=='search')return;results.replaceChildren();for(const x of matches)results.append(item(x.snippet,()=>go({block:x.block,offset:x.start}),x.sourcePage?'Pág. '+x.sourcePage:''));if(!results.childElementCount)results.append(el('p',null,'Sin resultados'));}catch{if(!ac.signal.aborted)results.replaceChildren(el('p',null,'No se pudo buscar en todas las páginas.'));}};overlay.append(q,results);q.focus();}
 function renderMarks(){overlay.append(annotationControl(ico('confirm','Guardar marcador aquí',()=>submit(commands.addMark,render))));for(const x of [...(record.marks||[]),...(record.notes||[])]){const b=locate(doc,x);overlay.append(item(x.text||b?.text.slice(x.offset||x.start||0,(x.offset||x.start||0)+70)||'Marcador',()=>go({block:x.block,offset:x.offset??x.start??0}),b?.sourcePage?'Pág. '+b.sourcePage:''));}}
 function renderNote(){const selected=getSelected();if(!selected)return;const actions=el('div','rv2-pref-icons');const save=text=>{const current=getSelected();if(current)return submit(()=>commands.saveNote(current,text),()=>{if(getSelected()===current)close();});};
 actions.append(annotationControl(ico('audio','Escuchar desde selección',()=>{const current=getSelected();if(!busy&&current)commands.playSelection(current);})),annotationControl(ico('bookmark','Subrayar selección',()=>save(''))));overlay.append(actions);const field=el('textarea','rv2-query');field.placeholder='Escribe una nota';field.setAttribute('aria-label','Nota personal');overlay.append(annotationControl(field),annotationControl(ico('confirm','Guardar nota',()=>save(field.value))));}
 const renderers={index:renderIndex,search:renderSearch,marks:renderMarks,note:renderNote,settings:renderSettings};
 function render(){
  const pane=getPane();generation++;controls=[];
  overlay.replaceChildren();const title=el('div','rv2-pane-head');
  title.append(el('strong',null,({index:'Índice',search:'Buscar',marks:'Mis marcas',settings:'Ajustes',note:'Anotación'})[pane]||''),ico('close','Ocultar panel',close));
  overlay.append(title);renderers[pane]?.();
 }
 return {render,cancelSearch};
}
