import {bytesLabel,selectedBytes,titleOrder} from './library-catalog-r49.mjs';
import {actionIcon} from './radial-icons.mjs';
const node=(tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!=null)x.textContent=text;return x;};
const button=(label,fn,cls)=>{const b=node('button',cls,label);b.type='button';b.onclick=fn;return b;};
export function mountDriveSelection(host,{getCatalog,getFolders,getState,alreadyCatalogued,alreadyLocal,onConfirm,onClose,onCancel,onRetry,canDownload,getConstraints=()=>({network:'unknown',bytes:null}),getPending=()=>[],initialIds=[],single=false}){
 const veil=node('div','r49-drive-veil'),panel=node('section','r49-drive-dialog');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Importar desde Drive');
 const head=node('header','r49-drive-head');const icon=node('span','r49-drive-emblem');icon.append(actionIcon('drive'));
 const close=button('×',()=>done(),'r49-drive-close');close.setAttribute('aria-label','Cerrar catálogo Drive');
 head.append(icon,node('h3','',single?'Descargar y leer':'Importar desde Drive'),close);
 const content=node('div','r49-drive-scroll');
 const lead=node('p','r49-drive-lead',single?'Descarga este ejemplar para leerlo.':'Selecciona los ejemplares que quieres incorporar');
 const query=node('input','r49-drive-search');query.type='search';query.placeholder='Buscar archivo o colección';query.setAttribute('aria-label','Buscar en catálogo Drive');
 const status=node('p','r49-drive-status');status.setAttribute('role','status');
 const retry=button('Reintentar catálogo completo',()=>onRetry?.(),'r49-drive-retry');retry.hidden=true;
 const tree=node('div','r49-drive-tree');tree.setAttribute('aria-label','Carpetas de Drive');
 const foot=node('footer','r49-drive-foot');const all=node('input');all.type='checkbox';const allLabel=node('label','r49-drive-check');allLabel.append(all,node('span','','Seleccionar todos los nuevos'));
 const offline=node('input');offline.type='checkbox';offline.checked=true;const offlineLabel=node('label','r49-drive-check');offlineLabel.append(offline,node('span','','Descargar para leer sin conexión'));
 const wifi=node('input');wifi.type='checkbox';wifi.checked=true;const wifiLabel=node('label','r49-drive-check r49-drive-wifi');wifiLabel.append(wifi,node('span','','Solo Wi-Fi (desmarca para usar datos móviles)'));wifiLabel.hidden=!offline.checked;
 const unknownAck=node('input');unknownAck.type='checkbox';const unknownLabel=node('label','r49-drive-check');unknownLabel.append(unknownAck,node('span','','Acepto descargar aunque el tamaño no esté informado'));unknownLabel.hidden=true;
 const pendingButton=button('Seleccionar descargas pendientes',()=>{offline.checked=true;const pending=new Set(getPending());for(const b of items)if(pending.has(b.id)&&!alreadyLocal(b.id)&&canDownload(b))chosen.add(b.id);render();},'r49-drive-more');
 const total=node('p','r49-drive-total');const confirm=button('Añadir al librero',()=>submit(),'r49-drive-confirm');const note=node('p','r49-drive-note','Solo se descargan los ejemplares que selecciones.');
 const stop=button('Detener consulta',()=>onCancel?.(),'r49-drive-cancel');
 // One scroll region owns search, selection options and potentially thousands
 // of rows. The total/primary action always remain visible within the sheet.
 const choices=node('div','r49-drive-options');choices.append(allLabel,offlineLabel,wifiLabel,unknownLabel,pendingButton);
 content.append(lead,query,status,retry,choices,tree);
 foot.append(total,confirm,note,stop);panel.append(head,content,foot);veil.append(panel);
 if(single){query.hidden=true;allLabel.hidden=true;offlineLabel.hidden=true;pendingButton.hidden=true;}
 const originalScroll=host.scrollTop,previousFocus=document.activeElement;
 const underlay=[...host.children].map(el=>[el,el.inert]);
 for(const [el] of underlay)el.inert=true;
 host.scrollTop=0;host.classList.add('r49-drive-open');host.append(veil);
 const header=host.querySelector('.sheethead');
 const measure=()=>{veil.style.setProperty('--r49-drive-top',Math.max(0,Math.round(header?.getBoundingClientRect().height||0))+'px');};
 measure();const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null;observer?.observe(host);if(header)observer?.observe(header);

 const chosen=new Set(initialIds),expanded=new Set(),visibleCount=new Map();let closed=false,items=[],root;
 function done(){if(closed)return;closed=true;observer?.disconnect();veil.remove();host.classList.remove('r49-drive-open');for(const [el,inert] of underlay)el.inert=inert;host.scrollTop=originalScroll;onClose?.();if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});}
 function submit(){
  if(closed||confirm.disabled)return;
  const selected=items.filter(b=>chosen.has(b.id)&&(!alreadyCatalogued(b.id)||offline.checked&&!alreadyLocal(b.id)));
  if(!selected.length)return;
  try{const accepted=onConfirm(selected,{offline:offline.checked,wifiOnly:wifi.checked,single});if(accepted!==false)done();}catch(error){status.textContent=error.message;}
 }
 function branch(pathMap,path){
 let curr=pathMap;
 for(const p of path||[]){if(!curr.children.has(p.id))curr.children.set(p.id,{id:p.id,title:p.title,children:new Map(),books:[]});curr=curr.children.get(p.id);}return curr;
 }
 function build(){
 root={id:'@root',title:'Drive',children:new Map(),books:[]};
 for(const f of getFolders())branch(root,f.path);
 for(const b of items)branch(root,b.path).books.push(b);
 }
 function descendants(g){const out=[...g.books];for(const child of g.children.values())out.push(...descendants(child));return out;}
 function eligible(b){return !alreadyCatalogued(b.id)||offline.checked&&!alreadyLocal(b.id)&&canDownload(b);}
 function matched(b){const q=query.value.trim().toLocaleLowerCase('es');return !q||[b.title,...(b.path||[]).map(p=>p.title)].some(x=>String(x).toLocaleLowerCase('es').includes(q));}
 function toggleMany(list,value){for(const b of list)if(eligible(b)){if(value)chosen.add(b.id);else chosen.delete(b.id);}render();}
 function checkbox(list,label){const cb=node('input');cb.type='checkbox';cb.setAttribute('aria-label',label);const valid=list.filter(eligible);
 const count=valid.filter(b=>chosen.has(b.id)).length;
 cb.disabled=!valid.length;cb.checked=valid.length>0&&count===valid.length;cb.indeterminate=count>0&&count<valid.length;cb.onchange=()=>toggleMany(valid,cb.checked);return cb;}
 function rowBook(b,level){
 const row=node('div','r49-drive-row r49-drive-file');row.style.setProperty('--level',Math.min(8,level));const check=checkbox([b],'Seleccionar '+b.title);
 const fileIcon=node('span','r49-drive-row-icon');fileIcon.append(actionIcon('page'));
 const name=node('span','r49-drive-name',b.title);name.title=b.title;
 const label=alreadyLocal(b.id)?'✓ Local':alreadyCatalogued(b.id)?'✓ En librero':b.modifiedTime==='legacy-v1'?'Tamaño s/i':bytesLabel(b.size);
 row.append(node('span','r49-drive-indent'),check,fileIcon,name,node('span','r49-drive-size',label));return row;
 }
 function drawGroup(g,level){
 const list=descendants(g).filter(matched);if(!list.length&&query.value.trim())return;
 const row=node('div','r49-drive-row r49-drive-folder');row.style.setProperty('--level',Math.min(level,8));const opened=expanded.has(g.id)||Boolean(query.value.trim());
 const exp=button(opened?'⌄':'›',()=>{expanded.has(g.id)?expanded.delete(g.id):expanded.add(g.id);drawTree();},'r49-drive-expand');exp.setAttribute('aria-label',(opened?'Plegar ':'Expandir ')+g.title);exp.setAttribute('aria-expanded',String(opened));
 const check=checkbox(list,'Seleccionar carpeta '+g.title);const icon=node('span','r49-drive-row-icon');icon.append(actionIcon('local'));
 const title=button(g.title,()=>exp.click(),'r49-drive-name r49-drive-foldername');
 const totalSize=list.some(b=>b.modifiedTime==='legacy-v1')?'':(' · '+bytesLabel(selectedBytes(list)));
 const label=list.length&&list.every(b=>alreadyCatalogued(b.id))?'✓ En librero':list.length+totalSize;
 row.append(exp,check,icon,title,node('span','r49-drive-size',label));tree.append(row);
 if(opened){for(const child of [...g.children.values()].sort((a,b)=>titleOrder.compare(a.title,b.title)))drawGroup(child,level+1);drawBooks(g,level+1);}
 }
 function drawBooks(g,level){
 const list=g.books.filter(matched).sort((a,b)=>titleOrder.compare(a.title,b.title)),limit=visibleCount.get(g.id)||50;
 for(const b of list.slice(0,limit))tree.append(rowBook(b,level));
 if(list.length>limit){const more=button('Mostrar '+Math.min(50,list.length-limit)+' más',()=>{visibleCount.set(g.id,limit+50);drawTree();},'r49-drive-more');more.style.setProperty('--level',Math.min(level,8));tree.append(more);}
 }
 function drawTree(){const y=content.scrollTop;tree.replaceChildren();if(single){for(const b of items)rowSingle(b);if(!items.length)tree.append(node('p','r49-drive-empty',getState().busy?'Buscando ejemplar…':'No se encontró el ejemplar en el catálogo actual.'));return;}for(const child of [...root.children.values()].sort((a,b)=>titleOrder.compare(a.title,b.title)))drawGroup(child,0);drawBooks(root,0);
 if(!tree.children.length)tree.append(node('p','r49-drive-empty',getState().busy?'Consultando carpetas…':'No hay archivos para mostrar.'));
 content.scrollTop=y;
 }
 function rowSingle(b){const row=node('div','r49-drive-row r49-drive-file');const ico=node('span','r49-drive-row-icon');ico.append(actionIcon('page'));row.append(ico,node('span','r49-drive-name',b.title),node('span','r49-drive-size',b.modifiedTime==='legacy-v1'?'Tamaño s/i':bytesLabel(b.size)));tree.append(row);}
 function render(){
 if(closed)return;items=getCatalog().filter(b=>!single||initialIds.includes(b.id));build();
 const s=getState();
 const legacy=!s.busy&&s.catalogStatus==='legacy';
 const issue=!s.busy&&['partial','error','legacy'].includes(s.catalogStatus);
 status.dataset.warning=String(legacy||issue);
 status.textContent=legacy?'Servidor actual: solo PDF (v1). No ofrece carpetas, cómics, EPUB ni TXT. Tamaño y versión no informados.':s.busy?s.message:(s.message||items.length+' archivo(s)');
 retry.hidden=!!s.busy||!(legacy||issue);retry.disabled=!!s.busy;retry.textContent=s.catalogStatus==='error'?'Reintentar conexión y catálogo':'Reintentar catálogo completo (V2)';

 stop.hidden=!s.busy||!['connecting','refreshing'].includes(s.phase);
 all.disabled=s.busy;offline.disabled=s.busy;wifi.disabled=s.busy;wifiLabel.hidden=!offline.checked;
 const desired=items.filter(b=>eligible(b)&&matched(b)),selected=items.filter(b=>chosen.has(b.id)&&eligible(b));
 const count=desired.filter(b=>chosen.has(b.id)).length;all.checked=desired.length>0&&count===desired.length;all.indeterminate=count>0&&count<desired.length;
 const unknown=selected.some(b=>b.modifiedTime==='legacy-v1');unknownLabel.hidden=!offline.checked||!unknown;unknownAck.disabled=s.busy;const pendingCount=getPending().filter(id=>!alreadyLocal(id)).length;pendingButton.hidden=single||!pendingCount;pendingButton.disabled=s.busy;pendingButton.textContent='Seleccionar '+pendingCount+' descarga(s) pendiente(s)';
 const totalBytes=selectedBytes(selected), downloadable=selected.filter(b=>!alreadyLocal(b.id)&&canDownload(b));
 total.textContent=selected.length+' seleccionado(s) · '+(unknown?'tamaño parcial / no informado':bytesLabel(totalBytes));
 confirm.textContent=single?'Descargar y leer · '+bytesLabel(selectedBytes(downloadable)):(offline.checked?'Añadir y descargar ':'Solo catalogar · ')+selected.length+(offline.checked?' · '+bytesLabel(selectedBytes(downloadable)):'');
 const constraints=getConstraints(),downloadBytes=selectedBytes(downloadable),wifiBlocked=offline.checked&&wifi.checked&&constraints.network!=='wifi',spaceBlocked=offline.checked&&constraints.bytes!=null&&downloadBytes>constraints.bytes,offlineBlocked=offline.checked&&constraints.network==='offline';
 confirm.disabled=s.busy||!selected.length||(single&&!downloadable.length)||wifiBlocked||spaceBlocked||offlineBlocked||offline.checked&&unknown&&!unknownAck.checked;
 note.textContent=offline.checked?(wifiBlocked?'Wi-Fi no confirmado. Desmarca Solo Wi-Fi para autorizar datos móviles.':spaceBlocked?'Espacio insuficiente. Disponible: '+bytesLabel(constraints.bytes)+'.':offlineBlocked?'Sin conexión. Puedes añadir solo metadatos.':downloadable.length+' descarga(s) seleccionada(s). Los libros aparecerán al guardarse.'+(constraints.bytes!=null?' Espacio libre: '+bytesLabel(constraints.bytes)+'.':' Espacio libre no informado.')):'Solo se guardarán referencias de Drive, no archivos para leer.';
 drawTree();
 }
 all.onchange=()=>toggleMany(items.filter(matched),all.checked);offline.onchange=render;wifi.onchange=render;unknownAck.onchange=render;query.oninput=render;
 veil.addEventListener('click',e=>{if(e.target===veil)done()});
 panel.addEventListener('keydown',e=>{
 if(e.key==='Escape'){e.preventDefault();e.stopPropagation();done();return;}
 if(e.key!=='Tab')return;
 const focusable=[...panel.querySelectorAll('button,input,select,[tabindex]')].filter(el=>!el.disabled&&!el.closest('[hidden]')&&el.getClientRects().length);
 if(!focusable.length)return;
 if(e.shiftKey&&document.activeElement===focusable[0]){e.preventDefault();focusable.at(-1).focus();}
 else if(!e.shiftKey&&document.activeElement===focusable.at(-1)){e.preventDefault();focusable[0].focus();}
 });
 render();close.focus({preventScroll:true});
 return {render,close:done};
}
