import {DECOR_BY_ID,DECOR_ITEMS,availableAnchors,placementFor} from './decor-catalog.mjs';
import {actionIcon} from './radial-icons.mjs';
const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
const iconButton=(icon,label,fn,cls='')=>{const b=node('button',cls);b.type='button';b.title=label;b.setAttribute('aria-label',label);b.append(actionIcon(icon));b.onclick=fn;return b;};
export function createDecorEditor({app,world,config,commit,remove,notify,items=()=>DECOR_ITEMS,thumbnail=()=>null,reduced=()=>false,onOpen=()=>{},onClose=()=>{}}){
 const drawer=node('section','decor-drawer');drawer.id='decorEditor';drawer.hidden=true;drawer.setAttribute('aria-label','Editor de decoración');
 const top=node('div','decor-title');top.append(node('span','decor-title-flourish','✦'),node('h2','', 'Decorar sala'));
 top.append(iconButton('close','Terminar de decorar',()=>close(),'decor-finish'));drawer.append(top);
 const filters=node('div','decor-filters');filters.setAttribute('role','group');filters.setAttribute('aria-label','Categorías de decoración');drawer.append(filters);
 const railwrap=node('div','decor-rail-wrap'),rail=node('div','decor-rail');rail.setAttribute('role','group');rail.setAttribute('aria-label','Catálogo de objetos');railwrap.append(iconButton('left','Objetos anteriores',()=>rail.scrollBy({left:-180,behavior:reduced()?'instant':'smooth'}),'decor-arrow previous'),rail,iconButton('right','Más objetos',()=>rail.scrollBy({left:180,behavior:reduced()?'instant':'smooth'}),'decor-arrow next'));drawer.append(railwrap);
 const foot=node('p','decor-status','Selecciona un objeto para ver dónde queda.');foot.setAttribute('aria-live','polite');drawer.append(foot);
 app.querySelector('.experiences').after(drawer);
 const overlay=node('div','decor-scene-overlay');overlay.hidden=true;world.append(overlay);
 let active=false,category='all',selected=null,previewId=null;
 const existing=id=>id==='chair'||id==='telescope'?config[id]:Object.hasOwn(config.decorItems,id);
 const anchors=id=>availableAnchors(id,config.decorItems);
 const chosen=()=>selected?anchors(selected).find(a=>a.id===previewId)||null:null;
 function refreshFilters(){
   filters.replaceChildren();
   for(const [id,icon,label] of [['all','catalog','Todos los objetos'],['furniture','chair','Mobiliario'],['magic','wand','Artefactos mágicos'],['wall','portrait','Cuadros']]){
    const b=iconButton(icon,label,()=>{category=id;refreshFilters();renderRail();},'decor-filter');b.setAttribute('aria-pressed',String(category===id));filters.append(b);
   }
 }
 function renderRail(){
   rail.replaceChildren();
   for(const obj of items()){
    if(category!=='all'&&obj.category!==category)continue;
    const b=node('button','decor-card');b.type='button';b.dataset.decorItem=obj.id;b.title=obj.name;b.setAttribute('aria-label',obj.name);b.setAttribute('aria-pressed',String(selected===obj.id));
    const img=node('img');img.src=thumbnail(obj.id)||'../assets/'+obj.asset+'.png';img.alt='';b.append(img,node('span','decor-card-name',obj.name));
    if(existing(obj.id))b.append(node('span','decor-installed','✓'));
    b.onclick=()=>select(obj.id);rail.append(b);
   }
 }
 function select(id){
    if(!items().some(i=>i.id===id))return;
    selected=id;const opt=anchors(id);previewId=placementFor(id,config.decorItems)?.id||opt[0]?.id||null;
    updateSelection();renderOverlay();notify(id);
 }
 function updateSelection(){
    for(const b of rail.querySelectorAll('[data-decor-item]')){
      b.setAttribute('aria-pressed',String(b.dataset.decorItem===selected));
      const has=b.querySelector('.decor-installed');if(existing(b.dataset.decorItem)&&!has)b.append(node('span','decor-installed','✓'));else if(!existing(b.dataset.decorItem))has?.remove();
    }
    const i=DECOR_BY_ID[selected];foot.textContent=!i?'Selecciona un objeto para ver dónde queda.':!chosen()?i.name+' · No hay un anclaje libre.':existing(selected)?i.name+' · En la sala. Puedes retirarlo.':i.name+' · Confirma el lugar resaltado.';
 }
 function selectAnchor(id){if(!anchors(selected).some(a=>a.id===id))return;previewId=id;updateSelection();renderOverlay();}
 function renderOverlay(){
    overlay.replaceChildren();if(!active||!selected)return;
    const item=DECOR_BY_ID[selected],a=chosen();
    for(const opt of anchors(selected)){
      if(opt.id===a?.id)continue;
      const b=iconButton('anchor','Mover '+item.name+' a otro anclaje',()=>selectAnchor(opt.id),'decor-anchor');b.dataset.decorAnchor=opt.id;
      b.style.left=opt.x/480*100+'%';b.style.top=(opt.y-opt.height*.53)/570*100+'%';overlay.append(b);
    }
    if(!a)return;
    const p=node('div','decor-place-ring');p.dataset.decorPreview=selected;p.style.left=a.x/480*100+'%';p.style.top=(a.y-a.height*.46)/570*100+'%';p.style.width=Math.max(44,a.maxWidth+9)/480*100+'%';p.style.height=Math.max(48,a.height+9)/570*100+'%';overlay.append(p);
    const controls=node('div','decor-scene-actions');const x=Math.min(398,Math.max(82,a.x)),y=Math.min(510,Math.max(80,a.y+27));controls.style.left=x/480*100+'%';controls.style.top=y/570*100+'%';
    if(anchors(selected).length>1)controls.append(iconButton('rotate','Cambiar ubicación',()=>{const opts=anchors(selected);selectAnchor(opts[(opts.findIndex(x=>x.id===previewId)+1)%opts.length].id);},'decor-action-medal'));
    controls.append(iconButton('confirm','Colocar '+item.name,()=>{if(commit(selected,a.id)){updateSelection();renderOverlay();}else foot.textContent='No se pudo colocar el objeto. Prueba otro lugar.';},'decor-action-medal decor-confirm'));
    if(existing(selected))controls.append(iconButton('remove','Retirar '+item.name,()=>{if(remove(selected)){updateSelection();renderOverlay();}else foot.textContent='Retiro pendiente hasta que Mushu baje con seguridad.';},'decor-action-medal'));
    overlay.append(controls);
 }
 function open(){
    if(active)return;active=true;category='all';selected=null;previewId=null;drawer.hidden=false;overlay.hidden=false;app.classList.add('is-decorating');onOpen();refreshFilters();renderRail();updateSelection();select('portrait');rail.scrollLeft=0;
 }
 function close(){if(!active)return;active=false;selected=null;previewId=null;drawer.hidden=true;overlay.hidden=true;overlay.replaceChildren();app.classList.remove('is-decorating');onClose();}
 function hit(x,y){if(!active)return false;const candidates=items().filter(i=>existing(i.id));for(const i of candidates){const a=placementFor(i.id,config.decorItems)||i.anchors[0];if(Math.abs(x-a.x)<a.maxWidth*.65&&y>=a.y-a.height&&y<=a.y+7){select(i.id);return true;}}return false;}
 return {open,close,select,hit,get active(){return active;},get preview(){const a=chosen();return active&&selected&&a?{id:selected,anchor:a,installed:existing(selected)}:null;},refresh(){if(active){updateSelection();renderOverlay();}}};
}
