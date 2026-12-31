// Presentation derives from import state; transport and shelf do not depend on DOM.
export function progressKey(s){return [s.source,s.busy,s.total,s.done,s.message,s.failed,s.cancelled,s.lastError].join('|');}
function busyLabel(s){
 if(s.cancelRequested)return 'Finalizando importación…';
 if(s.paused)return s.networkPaused?s.message:'Importación en pausa';
 if(s.pauseRequested)return 'Pausando después de este libro…';
 if(s.phase==='selecting')return 'Seleccionando archivo…';
 if(s.phase==='connecting')return 'Conectando Drive…';
 if(s.phase==='refreshing')return 'Buscando libros nuevos…';
 return s.total?'Importando '+s.done+' de '+s.total:'Preparando biblioteca…';
}
function controlsFor(s){
 if(!s.busy||!(s.total>0))return [];
 const stop=!!s.cancelRequested;
 return [{id:s.paused?'resume':'pause',label:s.paused?'Reanudar importación':'Pausar importación',
  icon:s.paused?'play':'pause',disabled:stop||(!s.paused&&s.pauseRequested)},
 {id:'cancel',label:'Cancelar importación',icon:'stop',disabled:stop}];
}
function completed(s){
 return !s.busy&&!s.failed&&!s.cancelled&&s.total>0&&s.done>=s.total;
}
function hiddenByState(s,complete,elapsed){
 return (s.source==='drive'&&!s.total)||(!s.busy&&!s.message&&!s.total)||(complete&&elapsed>=3000);
}
function meter(s,complete){
 return {maximum:Math.max(1,s.total||0),value:s.total?Math.min(s.done,s.total):s.busy?null:0,
  percent:s.total&&!complete?Math.floor(100*s.done/s.total)+'%':''};
}
function detailFor(s){
 return s.busy?(s.currentTitle||'Sin duplicados'):(s.failed&&s.lastError?s.lastError:'');
}
export function progressPresentation(s,elapsed){
 const complete=completed(s),hidden=hiddenByState(s,complete,elapsed);
 return {complete,hidden,timeout:complete&&!hidden?Math.max(1,3000-elapsed):null,
  icon:s.source==='local'?'local':'drive',label:s.busy?busyLabel(s):(s.message||'Sin libros nuevos'),
  ...meter(s,complete),detail:detailFor(s),
  controlSignature:[s.source,!!s.busy,!!s.paused,!!s.pauseRequested,!!s.cancelRequested,s.phase].join('|'),controls:controlsFor(s)};
}
