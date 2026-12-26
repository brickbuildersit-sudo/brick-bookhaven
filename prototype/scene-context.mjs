import {radialLayout,themeFor} from './radial-layout.mjs';
import {actionIcon} from './radial-icons.mjs';
// One component for characters and furniture. The scene provides visible objects,
// anchors, and currently valid action descriptors; component owns no game state.
export function createSceneContextMenu(canvas,{onOpen=()=>{},onClose=()=>{},getTheme=()=>'',resolve=()=>null,isVisible=()=>true}={}){
 const world=canvas.closest('.world');if(!world)throw Error('Missing interactive room');
 const markers=document.createElement('div');markers.className='scene-hotspots';markers.setAttribute('aria-label','Objetos interactivos');world.append(markers);
 const root=document.createElement('div');root.id='sceneContextMenu';root.className='scene-context-menu';root.hidden=true;root.setAttribute('role','group');root.setAttribute('aria-label','Acciones de la habitación');world.append(root);
 let active=null, spec=null, markerMap=new Map(), lastSignature='',lastTheme='',lastSync=-Infinity,buttons=[],center=null,openedAt=-Infinity;
 const makeButton=(cls,label,icon)=>{
  const b=document.createElement('button');b.type='button';b.className=cls;b.setAttribute('aria-label',label);b.title=label;
  const disk=document.createElement('span');disk.className='scene-medallion';disk.append(actionIcon(icon));b.append(disk);
  return b;
 };
 function theme(){
  const id=getTheme();if(id===lastTheme)return;lastTheme=id;const t=themeFor(id);
  for(const el of [root,markers]){el.dataset.theme=id;for(const [k,v] of Object.entries(t))el.style.setProperty('--radial-'+k,v);}
 }
 function close({focus=false}={}){
  if(root.hidden)return;const old=active;root.hidden=true;root.replaceChildren();root.dataset.target='';active=null;spec=null;lastSignature='';buttons=[];center=null;
  markers.classList.remove('scene-hotspots-open');for(const m of markerMap.values())m.setAttribute('aria-expanded','false');onClose();
  if(focus)(markerMap.get(old)||canvas).focus({preventScroll:true});
 }
 const signature=s=>JSON.stringify(s.actions.map(a=>[a.id,a.label,a.icon,a.enabled!==false]));
 function drawLayout(s){
  const width=world.clientWidth,height=world.clientHeight;if(!width||!height)return;
  const {center:p,points}=radialLayout({width,height,x:s.x/480*width,y:s.y/570*height,count:s.actions.length,preferred:s.preferred??-90});
  if(center){center.style.left=p.x+'px';center.style.top=p.y+'px';}
  buttons.forEach((btn,i)=>{const point=points[i];if(!point)return;btn.style.left=point.x+'px';btn.style.top=point.y+'px';btn.style.setProperty('--from-x',p.x-point.x+'px');btn.style.setProperty('--from-y',p.y-point.y+'px');btn.style.setProperty('--delay',i*27+'ms');});
 }
 function render(s){
  root.replaceChildren();root.dataset.target=s.id;root.setAttribute('aria-label','Acciones de '+s.title);
  center=makeButton('scene-radial-center','Cerrar acciones de '+s.title,'close');center.addEventListener('click',e=>{if(e.detail!==0&&performance.now()-openedAt<260)return;close({focus:e.detail===0});});root.append(center);
  buttons=s.actions.map((a,i)=>{
   const button=makeButton('scene-context-action',a.label,a.icon||a.id);button.dataset.contextAction=a.id;button.disabled=a.enabled===false;
   if(a.description){button.title=a.label+' · '+a.description;button.setAttribute('aria-description',a.description);}
   if(button.disabled){const lock=document.createElement('span');lock.className='scene-radial-lock';lock.append(actionIcon('lock'));button.append(lock);}
   const hint=document.createElement('span');hint.className='scene-radial-hint';hint.textContent=a.label;button.append(hint);
   button.addEventListener('click',e=>{
    if(e.detail!==0&&performance.now()-openedAt<260)return;
    // Re-read the scene definition at activation, so a removed prop or busy
    // actor cannot execute an outdated action.
    const next=resolve(s.id)||((s.id==='objects')?s:null),fresh=next?.actions.find(x=>x.id===a.id);
    if(!fresh||fresh.enabled===false){if(!next)close();return;}
    close();fresh.run?.();
   });
   root.append(button);return button;
  });
  lastSignature=signature(s);
  drawLayout(s);
 }
 function open(next,{keyboard=false}={}){
  if(!next?.actions?.length||!isVisible())return false;
  if(active===next.id){close({focus:keyboard});return false;}
  close();theme();active=next.id;spec=next;openedAt=performance.now();root.hidden=false;markers.classList.add('scene-hotspots-open');render(next);
  markerMap.get(active)?.setAttribute('aria-expanded','true');
  onOpen({id:next.id,actions:next.actions.map(a=>({id:a.id,enabled:a.enabled!==false}))});
  if(keyboard)queueMicrotask(()=>(buttons.find(b=>!b.disabled)||center)?.focus({preventScroll:true}));
  return true;
 }
 function syncMarker(s,w,h){
   let b=markerMap.get(s.id);
   if(!b){b=makeButton('scene-hotspot','Interactuar con '+s.title,s.icon||'info');b.dataset.sceneObject=s.id;b.setAttribute('aria-controls',root.id);b.setAttribute('aria-expanded','false');
    b.addEventListener('click',e=>{const fresh=resolve(s.id);if(fresh)open(fresh,{keyboard:e.detail===0});});markers.append(b);markerMap.set(s.id,b);
   }
   const x=Math.max(25,Math.min(w-25,s.x/480*w)),y=Math.max(25,Math.min(h-25,s.y/570*h));
   const xp=x.toFixed(1)+'px',yp=y.toFixed(1)+'px';if(b.style.left!==xp)b.style.left=xp;if(b.style.top!==yp)b.style.top=yp;
 }
 function sync(objects,now=performance.now()){
  if(now-lastSync<65)return;lastSync=now;theme();const visible=isVisible();markers.hidden=!visible;
  if(!visible){close();return;}
  const byId=new Map(objects.filter(s=>s?.actions?.length).map(s=>[s.id,s]));
  for(const [id,b] of markerMap){if(!byId.has(id)){b.remove();markerMap.delete(id);}}
  const w=world.clientWidth,h=world.clientHeight;
  for(const s of byId.values()){
   syncMarker(s,w,h);
  }
  if(active){const fresh=byId.get(active)||(active==='objects'?spec:null);if(!fresh){close();return;}spec=fresh;if(signature(fresh)!==lastSignature)render(fresh);else drawLayout(fresh);}
 }
 document.addEventListener('pointerdown',e=>{if(!root.hidden&&!root.contains(e.target)&&!markers.contains(e.target)&&e.target!==canvas)close();},true);
 root.addEventListener('keydown',e=>{
  if(!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
  const items=buttons.filter(b=>!b.disabled);if(!items.length)return;e.preventDefault();const i=items.indexOf(document.activeElement);
  const d=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;const n=e.key==='Home'?0:e.key==='End'?items.length-1:i<0?0:(i+d+items.length)%items.length;items[n]?.focus({preventScroll:true});
 });
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!root.hidden){e.preventDefault();close({focus:true});}});
 window.addEventListener('resize',()=>{if(spec)drawLayout(spec);lastSync=-Infinity;});
 return {open,close,sync,get active(){return active},element:root};
}
