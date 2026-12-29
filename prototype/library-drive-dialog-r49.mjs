import {bytesLabel,selectedBytes,titleOrder,numberOf} from './library-catalog-r49.mjs';
import {actionIcon} from './radial-icons.mjs';
import {circularIcon,mobilePrompt,themedPrompt} from './library-organize-r495.mjs';
const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const WIFI_KEY='bookhaven-r495-wifi-only';
export function mountDriveSelection(host,{getCatalog,getFolders,getState,alreadyLocal,onConfirm,onClose,onCancel,onRetry,canDownload,getConstraints=()=>({network:'unknown',bytes:null}),refreshConstraints,getPending=()=>[],getLiveIds=()=>new Set(getCatalog().map(b=>b.id)),initialIds=[]}){
 const veil=node('div','r49-drive-veil'),panel=node('section','r49-drive-dialog r495-catalog');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Catálogo Drive');
 const head=node('header','r49-drive-head'),title=node('h3','','Catálogo Drive');
 const query=node('input','r49-drive-search');query.type='search';query.placeholder='Buscar archivo o colección';query.setAttribute('aria-label','Buscar en catálogo Drive');query.hidden=true;
 const search=circularIcon('search','Buscar en catálogo',()=>{query.hidden=!query.hidden;if(!query.hidden)query.focus();else{query.value='';render();}});
 const retry=circularIcon('refresh','Actualizar catálogo Drive',()=>onRetry?.());
 const close=circularIcon('close','Cerrar catálogo Drive',()=>done());head.append(title,search,retry,close);
 const status=node('p','r49-drive-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const progress=node('progress','r495-catalog-progress');progress.setAttribute('aria-label','Consultando catálogo');progress.hidden=true;
 const summary=node('p','r495-catalog-summary'),crumb=node('div','r495-catalog-crumb'),content=node('div','r49-drive-scroll'),tree=node('div','r49-drive-tree');tree.setAttribute('aria-label','Carpetas de Drive');content.append(tree);
 const footer=node('footer','r49-drive-foot r495-foot'),left=node('div','r495-footer-left'),total=node('p','r49-drive-total');
 const wifi=node('button','r495-switch');wifi.type='button';wifi.setAttribute('role','switch');wifi.setAttribute('aria-label','Solo Wi-Fi');wifi.append(node('span','r495-switch-knob'));let onlyWifi=false;try{onlyWifi=localStorage.getItem(WIFI_KEY)==='true';}catch{}wifi.onclick=()=>{onlyWifi=!onlyWifi;try{localStorage.setItem(WIFI_KEY,String(onlyWifi));}catch{}render();};
 const wifiLabel=node('div','r495-wifi-label');wifiLabel.append(actionIcon('wifi'),node('span','','Solo Wi-Fi'),wifi);left.append(total,wifiLabel);
 const confirm=circularIcon('drive','Descargar seleccionados',()=>submit(),true),all=circularIcon('selectall','Seleccionar todos en esta colección',()=>selectAll());
 const stop=circularIcon('stop','Detener consulta',()=>onCancel?.());stop.hidden=true;
 const footerRow=node('div','r495-footer-row');footerRow.append(left,confirm,all,stop);
 const note=node('p','r49-drive-note');note.setAttribute('role','status');footer.append(footerRow,note);
 panel.append(head,query,status,progress,crumb,summary,content,footer);veil.append(panel);
 const underlay=[...host.children].map(e=>[e,e.inert]),previousFocus=document.activeElement,scrollTop=host.scrollTop;for(const [e] of underlay)e.inert=true;host.scrollTop=0;host.classList.add('r49-drive-open');host.append(veil);
 const header=host.querySelector('.sheethead');const measure=()=>veil.style.setProperty('--r49-drive-top',Math.max(0,Math.round(header?.getBoundingClientRect().height||0))+'px');measure();const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null;observer?.observe(host);if(header)observer?.observe(header);
 const chosen=new Set(initialIds);let closed=false,items=[],folders=[],currentPath=[],visible=80,modal=null,lastError='',checking=false,refreshTimer=0;
 const pathEq=(p,q)=>q.every((id,i)=>p[i]?.id===id),local=b=>alreadyLocal(b.id),live=b=>getLiveIds().has(b.id);
 const eligible=b=>!local(b)&&canDownload(b)&&live(b);
 const matched=b=>{const q=query.value.trim().toLocaleLowerCase('es');return !q||[b.title,...(b.path||[]).map(p=>p.title)].some(s=>String(s).toLocaleLowerCase('es').includes(q));};
 function scope(){return items.filter(b=>pathEq(b.path||[],currentPath.map(p=>p.id))&&matched(b));}
 function done(){if(closed)return;closed=true;clearTimeout(refreshTimer);modal?.close();observer?.disconnect();veil.remove();host.classList.remove('r49-drive-open');for(const [e,i] of underlay)e.inert=i;host.scrollTop=scrollTop;onClose?.();if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});}
 function selected(){return items.filter(b=>chosen.has(b.id)&&eligible(b));}
 function selectAll(){const list=scope().filter(eligible);const remove=list.length&&list.every(b=>chosen.has(b.id));for(const b of list)remove?chosen.delete(b.id):chosen.add(b.id);refreshSelection();}
 async function observeConstraints(){
  let gate=getConstraints();
  if(refreshConstraints){checking=true;render();try{gate=await refreshConstraints();}catch{gate={network:'unknown',bytes:null};}finally{checking=false;render();}}
  return gate;
 }
 function scheduleRefresh(){if(!refreshConstraints||closed)return;refreshTimer=setTimeout(()=>{if(closed)return;refreshSelection();scheduleRefresh();},4000);}
 function refreshSelection(){render();if(refreshConstraints&&!checking&&!getState().busy)void observeConstraints();}
 async function submit(){
  if(closed||confirm.disabled||checking)return;
  const gate=await observeConstraints();
  if(closed)return;const list=selected();if(!list.length)return;
  if(refreshConstraints&&(gate.network==='unknown'||gate.bytes==null)){lastError='No se confirmó conexión o espacio local.';render();return;}
  const begin=async(allowMobile=false)=>{try{
    if(refreshConstraints){const fresh=await refreshConstraints();if(closed)return false;if(fresh.network==='unknown'||fresh.network==='offline'||fresh.bytes==null)throw Error('No se confirmó conexión o espacio local.');}
    const accepted=await onConfirm(list,{wifiOnly:onlyWifi,allowMobile});if(accepted!==false){done();return true;}return false;
  }catch(e){lastError=e.message;render();return false;}};
  if(gate.network==='wifi'&&list.some(b=>b.modifiedTime==='legacy-v1')){modal=themedPrompt(panel,{title:'Tamaño no informado',detail:'El servidor no informa el tamaño de uno o más libros. ¿Descargar?',icon:'drive',confirmIcon:'drive',confirmLabel:'Descargar',onConfirm:()=>begin(false)});}else if(gate.network==='wifi')begin(false);
  else if(!onlyWifi&&gate.network!=='offline'){modal=mobilePrompt(panel,list.length,selectedBytes(list),()=>begin(true),list.some(b=>b.modifiedTime==='legacy-v1'));}
 }
 function choice(label,icon,checked,disabled,fn){const b=node('button','r495-catalog-choice');b.type='button';b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(checked));b.disabled=disabled;if(icon!=='anchor')b.append(actionIcon(icon));b.onclick=fn;return b;}
 function go(p){currentPath=p;visible=80;content.scrollTop=0;render();}
 function drawFolders(list,busy){
  const children=new Map();
  if(!query.value.trim()){for(const f of [...folders,...list]){const p=f.path||[];if(pathEq(p,currentPath.map(v=>v.id))&&p.length>currentPath.length){const g=p[currentPath.length];children.set(g.id,g);}}}
  for(const g of [...children.values()].sort((a,b)=>titleOrder.compare(a.title,b.title))){
   const p=[...currentPath,g],group=list.filter(b=>pathEq(b.path||[],p.map(v=>v.id))),valid=group.filter(eligible),picked=valid.filter(b=>chosen.has(b.id)).length;
   const row=node('div','r49-drive-row r495-folder-row'),open=node('button','r495-folder-open');open.type='button';open.setAttribute('aria-label','Abrir colección '+g.title);open.append(actionIcon('folder'),node('span','',g.title),node('small','',String(group.length)),actionIcon('right'));open.onclick=()=>go(p);
   row.append(open,choice('Seleccionar carpeta '+g.title,picked===valid.length&&valid.length?'confirm':'selectall',picked===valid.length&&valid.length>0,busy||!valid.length,()=>{const deselect=valid.every(b=>chosen.has(b.id));for(const b of valid)deselect?chosen.delete(b.id):chosen.add(b.id);refreshSelection();}));tree.append(row);
  }
 }
 function drawFileRows(rows,busy){
  for(const b of rows.slice(0,visible)){
   const row=node('div','r49-drive-row r495-file-row'),desc=node('div','r495-file-desc');const ico=node('span','r49-drive-row-icon');ico.append(actionIcon('read'));const name=node('span','r49-drive-name',b.title);name.title=b.title;
   const label=local(b)?'Descargado':!canDownload(b)?'No compatible':b.modifiedTime==='legacy-v1'?'Tamaño sin informar':bytesLabel(b.size);desc.append(name,node('small','',label));row.append(ico,desc,choice(local(b)?'Ya descargado '+b.title:'Seleccionar '+b.title,local(b)||chosen.has(b.id)?'confirm':'anchor',local(b)||chosen.has(b.id),busy||!eligible(b),()=>{chosen.has(b.id)?chosen.delete(b.id):chosen.add(b.id);refreshSelection();}));tree.append(row);
  }
 }
 function draw(){
  const prev=content.scrollTop;crumb.replaceChildren();const back=circularIcon('left','Volver a carpeta anterior',()=>go(currentPath.slice(0,-1)));back.disabled=!currentPath.length;crumb.append(back,node('span','',currentPath.length?currentPath.map(p=>p.title).join(' / '):'Mi Drive'));
  const list=scope();summary.textContent=list.length+' disponibles · '+list.filter(local).length+' descargados';
  tree.replaceChildren();const busy=getState().busy||checking;
  drawFolders(list,busy);
  const rows=list.filter(b=>query.value.trim()||(b.path||[]).length===currentPath.length).sort((a,b)=>(numberOf(a)??Infinity)-(numberOf(b)??Infinity)||titleOrder.compare(a.title,b.title));
  drawFileRows(rows,busy);
  if(rows.length>visible){const more=circularIcon('more','Mostrar más archivos',()=>{visible+=80;render();});tree.append(more);}
  if(!tree.children.length)tree.append(node('p','r49-drive-empty',busy?'Consultando carpetas…':'No hay archivos en esta vista.'));
  content.scrollTop=prev;
 }
 function renderStatus(s){
  const scanning=!!s.busy&&['connecting','refreshing'].includes(s.phase);progress.hidden=!scanning;status.textContent=scanning?s.message||'Consultando catálogo…':s.catalogStatus==='complete'?'Catálogo disponible · '+items.length+' archivo(s).':s.message||'Catálogo disponible';status.dataset.warning=String(!scanning&&['partial','error','legacy'].includes(s.catalogStatus));
  if(scanning)status.textContent=s.phase==='connecting'?'Conectando Drive…':'Consultando catálogo · '+(s.catalogCount||0)+' encontrados';
  retry.disabled=s.busy;retry.classList.toggle('r495-spinning',scanning);stop.hidden=!scanning;wifi.disabled=s.busy||checking;wifi.setAttribute('aria-checked',String(onlyWifi));
 }
 function constraintMessage({unknown,space,offline,wifiRequired,selected}){
  if(lastError)return lastError;if(checking)return 'Comprobando conexión y espacio…';if(unknown)return 'No se confirmó conexión o espacio local.';if(space)return 'Espacio local insuficiente.';if(offline)return 'Sin conexión.';if(wifiRequired)return 'Esperando Wi-Fi.';return selected?'Solo se descargarán los seleccionados.':'';
 }
 function renderConstraints(s,list,gate,bytes){
  const space=gate.bytes!=null&&bytes>gate.bytes,unknown=!!refreshConstraints&&(gate.network==='unknown'||gate.bytes==null),offline=gate.network==='offline',wifiRequired=onlyWifi&&gate.network!=='wifi';
  confirm.disabled=checking||s.busy||!list.length||offline||space||unknown||wifiRequired;
  note.textContent=constraintMessage({unknown,space,offline,wifiRequired,selected:list.length});
 }
 function render(){
  if(closed)return;items=getCatalog();folders=getFolders();const s=getState(),list=selected(),gate=getConstraints(),bytes=selectedBytes(list),unknown=list.some(b=>b.modifiedTime==='legacy-v1');
  renderStatus(s);
  const available=scope().filter(eligible);all.disabled=s.busy||!available.length;all.setAttribute('aria-pressed',String(available.length>0&&available.every(b=>chosen.has(b.id))));
  total.textContent=list.length+' seleccionados · '+(unknown?'Tamaño parcial':bytesLabel(bytes));
  renderConstraints(s,list,gate,bytes);
  draw();
 }
 query.oninput=()=>{visible=80;render();};veil.onclick=e=>{if(e.target===veil)done();};
 panel.onkeydown=e=>{if(e.key==='Escape'&&!panel.querySelector('.r495-prompt-veil')){e.preventDefault();done();}};
 refreshSelection();scheduleRefresh();close.focus({preventScroll:true});return {render,close:done};
}
