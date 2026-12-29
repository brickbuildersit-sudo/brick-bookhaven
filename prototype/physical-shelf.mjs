import {emitSound} from './sound-mixer.mjs';
import {mountBookCovers} from './book-covers.mjs';
import {applyBookBinding,currentBookBinding} from './book-binding.mjs';
import {actionIcon} from './radial-icons.mjs';
import {radialLayout,cabinetRadialLayout,themeFor} from './radial-layout.mjs';
import {moonSeal} from './moon-seal.mjs';
import {makeHint} from './context-hints.mjs';

const baseURL=new URL('../assets/r24/',import.meta.url);
const manifestPromises=new Map();
const svgless='assets/';
const MAX_BOOKS_PER_PAGE=18;
const SHELF_YAW=48;
const motion=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const element=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;};
const bound=(v,a,b)=>Math.max(a,Math.min(b,v));
const frac=(x,n)=>100*x/n+'%';
const artPath=/^assets\/(?:cabinet|book)\/[a-z0-9-]+\.png$/;
const assignedPath=/^(?:data:image\/(?:jpeg|png|webp);base64,|blob:)/i;

let serial=0;

export function validateShelfManifest(input){
 const m=input?.cabinet??input;
 if(m?.width!==904||m.height!==1482||!artPath.test(m.carcass)||!Array.isArray(m.shelfOpenings)||m.shelfOpenings.length!==3)throw Error('Plano del librero inválido.');
 const validRect=r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[0]>=0&&r[1]>=0&&r[2]>0&&r[3]>0&&r[0]+r[2]<=m.width&&r[1]+r[3]<=m.height;
 function validateDoor(n){
   if(!n||!artPath.test(n.file)||!validRect(n.closedRect)||!Array.isArray(n.pivotInDoorNormalized)||n.pivotInDoorNormalized.length!==2||n.pivotInDoorNormalized.some(v=>!Number.isFinite(v)||v<0||v>1)||!Number.isFinite(n.swingDeg)||Math.abs(n.swingDeg)<90||Math.abs(n.swingDeg)>125)
     throw Error('Bisagras del librero inválidas.');
 }
 for(const n of [m.doorLeft,m.doorRight])validateDoor(n);
 for(const s of m.shelfOpenings)if(!validRect(s?.rect)||s.baseY!==s.rect[1]+s.rect[3])throw Error('Estante del librero inválido.');
 return m;
}
function loadManifest(base){
 const path=new URL('asset-manifest.json',base);
 if(!manifestPromises.has(path.href)){
   manifestPromises.set(path.href,fetch(path,{credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error('No se pudo leer el plano del librero.');return r.json();}).then(validateShelfManifest).catch(e=>{manifestPromises.delete(path.href);throw e;}));
 }
 return manifestPromises.get(path.href);
}
function button(text,fn,classes='physical-shelf-button'){
 const b=element('button',classes,text);b.type='button';b.addEventListener('click',fn);return b;
}
function place(el,rect,m){
 const [x,y,w,h]=rect;
 Object.assign(el.style,{left:frac(x,m.width),top:frac(y,m.height),width:frac(w,m.width),height:frac(h,m.height)});
}
function image(src){const img=element('img');img.src=src;img.alt='';img.draggable=false;return img;}
function assignCover(parent,src,rear,matte){
 if(typeof src!=='string'||src.length>8*1024*1024||!assignedPath.test(src))return false;
 const img=image(src);img.className=rear?'book-cover-rear':'book-cover-front';img.alt=rear?'Contraportada proporcionada':'Portada proporcionada';
 const wrapper=element('span','book-covers');wrapper.hidden=true;if(/^#[0-9a-f]{6}$/i.test(matte??'')){wrapper.style.backgroundColor=matte;wrapper.style.setProperty('--cover-matte',matte);}wrapper.append(img);parent.append(wrapper);
 img.addEventListener('load',()=>wrapper.hidden=false,{once:true});
 img.addEventListener('error',()=>wrapper.remove(),{once:true});return true;
}
function waitAnimation(el,frames,ms){
 if(!el||!ms||motion()||typeof el.animate!=='function')return Promise.resolve();
 let a;
 try{a=el.animate(frames,{duration:ms,easing:'cubic-bezier(.22,.76,.24,1)',fill:'both'});}
 catch{return Promise.resolve();}
 return a.finished.catch(()=>{}).then(()=>a.cancel());
}

/**
 * Owns only the cabinet surface. Existing app controls continue to determine
 * import/reader/audio routing, IndexedDB, and authenticated preview requests.
 * @returns cleanup, with setDoors(open), returnBook(), and getState().
 */
export function mountShelf(host,books,opts={}){
 const {label='Librero',describe=()=>'',actions=()=>[],preview,hasRear,requestPreview,onSelect,initialId,shelfManifest,coverLoader}=opts;
 const binding=opts.binding??currentBookBinding();
 const groupMode=Boolean(opts.collectionMode),slotYaw=opts.faceForward?0:SHELF_YAW;
 const capacity=groupMode?3:bound(Math.floor(opts.pageSize)||12,1,MAX_BOOKS_PER_PAGE);
 const columns=Math.ceil(capacity/3);
 const base=new URL(opts.assetBase??baseURL,import.meta.url);
 const id='physical-shelf-'+(++serial);
 const panel=element('section','book-shelving physical-shelf');
 panel.setAttribute('aria-label',label);
 panel.dataset.phase='loading';panel.dataset.doors='closed';panel.dataset.collectionMode=String(groupMode);panel.dataset.faceForward=String(Boolean(opts.faceForward));
 const toolbar=element('div','physical-shelf-toolbar');
 const status=element('span','physical-shelf-status');status.setAttribute('role','status');
 status.textContent='Preparando librero…';
 const doorToggle=button('Abrir librero',()=>void setDoors(!doorsOpen));
 doorToggle.disabled=true;doorToggle.setAttribute('aria-expanded','false');
 toolbar.append(status);
 const stage=element('div','physical-shelf-stage');
 const stageID=id+'-stage';stage.id=stageID;
 doorToggle.setAttribute('aria-controls',stageID);
 const body=element('div','physical-shelf-body');
 const shadows=element('div','physical-shelf-shadows');
 const slotLayer=element('div','physical-shelf-slots');
 const lips=element('div','physical-shelf-lips');
 const hinged=element('div','physical-shelf-hinges');
 const frontLayer=element('div','physical-shelf-front');
 const hits=element('div','physical-shelf-hit-layer');
 const radial=element('div','scene-context-menu shelf-radial');radial.hidden=true;
 const crest=button('',()=>void toggleMoon(),'shelf-crest');crest.setAttribute('aria-label','Luna del librero');crest.setAttribute('aria-controls',stageID);crest.title='Luna del librero';crest.append(moonSeal());
 const handles=button('',()=>void toggleMoon(),'physical-shelf-handles');
 handles.setAttribute('aria-label','Abrir librero por los tiradores');handles.title='Abrir librero';
 const shelfHint=makeHint('shelf-open','Toca la luna o los tiradores para abrir tu librero.');
 shelfHint.node.classList.add('shelf-onboarding');
 stage.append(body,shadows,slotLayer,lips,hinged,frontLayer,hits,handles,crest);

 const pager=element('div','physical-shelf-pagination');
 const details=element('section','physical-shelf-details');details.hidden=true;details.id=id+'-detail';
 panel.append(toolbar,shelfHint.node,stage,radial,details,pager);host.append(panel);
 const initial=initialId==null?-1:books.findIndex(book=>book.id===initialId);
 let layout,doorsOpen=false,page=Math.floor(Math.max(0,initial)/capacity),phase='loading',closed=false;
 let selected=null, turning=false, yaw=0, hinge=0,pointer=null,invalidations=[];
 let mounted=[],vacant=[],frame=0,op=0,doorEls=[],menu=null,pendingUpdate=null,magicTimer=0;
 let importing=Boolean(opts.importing),pendingCount=Math.max(0,Math.floor(Number(opts.pendingCount)||0));
 const announce=msg=>status.textContent=msg;
 const operationCancelled=sequence=>closed||op!==sequence;
 const setPhase=state=>{phase=state;panel.dataset.phase=state;emitSound('shelf:'+state,{durationMs:state==='door-opening'?560:state==='extracting'?530:state==='returning'?530:0});};
 const lock=()=>['loading','door-opening','door-closing','extracting','return-menu','returning','book-opening','book-closing','arriving'].includes(phase)||turning;
 function syncMountedControls(){
   for(const entry of mounted){
     entry.hit.disabled=closed||lock();entry.hit.setAttribute('aria-expanded',String(entry===selected));entry.hit.setAttribute('aria-label',doorsOpen?(entry.book.collection?'Abrir colección '+entry.book.title:'Abrir ficha de '+entry.book.title):'Abrir librero: '+entry.book.title);
     if(entry.badge)entry.badge.hidden=entry===selected;
     entry.hit.dataset.empty=String(entry===selected);
   }
 }
 function syncAuxiliaryControls(){
   for(const entry of vacant)entry.hit.disabled=closed||lock()||!!selected;
   pager.querySelectorAll('button').forEach(b=>b.disabled=!doorsOpen||closed||lock()||b.dataset.bound==='1');
   details.querySelectorAll('button').forEach(b=>b.disabled=closed||lock()||b.dataset.blocked==='1');
 }
 function syncControls(){
   doorToggle.disabled=closed||phase==='loading'||phase==='unavailable'||lock();
   doorToggle.textContent=doorsOpen?'Cerrar librero':'Abrir librero';
   doorToggle.setAttribute('aria-expanded',String(doorsOpen));
   syncMountedControls();
   handles.hidden=doorsOpen;handles.disabled=closed||lock();
   syncAuxiliaryControls();
   crest.disabled=closed||lock();crest.setAttribute('aria-expanded',String(doorsOpen));crest.title=doorsOpen?'Cerrar librero':'Abrir librero y acciones';renderMenu();
   if(pendingUpdate&&layout&&!lock())flushUpdate();
 }
 const stageSize=()=>({w:stage.clientWidth||1,h:stage.clientHeight||1});
 function dimensions(entry){
   const {w,h}=stageSize();
   const bookWidth=bound(w*.409,58,145),bookHeight=Math.round(bookWidth*binding.aspect);
   const row=layout.shelfOpenings[entry.row], shelf=row.rect;
   const localCol=entry.col;
   const px=(shelf[0]+shelf[2]*(localCol+.5)/columns)/layout.width*w;
   const py=row.baseY/layout.height*h-(opts.faceForward?Math.max(12,h*.021):1);
   const safeHeight=Math.min(...layout.shelfOpenings.map(s=>s.rect[3]));
   // One orthographic cabinet projection, identical orientation and size on all rows.
   const safeSlotWidth=Math.min(...layout.shelfOpenings.map(s=>s.rect[2]))/columns/layout.width*w;
   const projectedWidth=bookWidth*(Math.cos(slotYaw*Math.PI/180)+binding.thickness*Math.sin(slotYaw*Math.PI/180));
   const scale=bound(Math.min(safeHeight/layout.height*h*(opts.faceForward?.85:.82)/bookHeight,safeSlotWidth*(opts.faceForward?.9:.82)/projectedWidth),.12,.72);
   return {w,h,bookWidth,bookHeight,px,py,scale};
 }
 function position(entry,atSlot=true){
   const {w,h,bookWidth,bookHeight,px,py,scale}=dimensions(entry);
   entry.object.style.setProperty('--book-width',bookWidth+'px');
   entry.object.style.setProperty('--book-height',bookHeight+'px');
   entry.object.style.setProperty('--book-thickness',Math.round(bookWidth*binding.thickness)+'px');
   if(atSlot)return 'translate3d('+(px-bookWidth*scale/2)+'px,'+(py-bookHeight*scale)+'px,0px) scale('+scale+')';
   const inspectionLine=.78;
   const y=bound(h*inspectionLine-bookHeight/2,24,h-bookHeight-24);
   return 'translate3d('+(w-bookWidth)/2+'px,'+y+'px,42px) scale(1)';
 }
 function updatePositions(){
   if(closed||!layout||lock())return;
   for(const entry of mounted)if(!entry.book.collection)entry.object.style.transform=position(entry,entry!==selected);
   for(const entry of vacant)entry.object.style.transform=position(entry,true);renderMenu();
 }
 function rotateTo(entry,value){
   entry.volume.style.transform='rotateY('+value+'deg)';
   entry.volume.dataset.yaw=String(Math.round(value));
 }
 function hingeTo(entry,value){
   entry.hingedCover.style.transform='rotateY('+value+'deg)';
   entry.hingedCover.dataset.hinge=String(value);
 }
 function setDim(open){
   stage.dataset.inspecting=String(open);
 }
 const nativeCoverEnabled=book=>!!coverLoader&&!book.demo;
 const nativeRearVisible=(rear,object)=>!rear||selected?.object===object;
 function refreshNativeRear(entry){if(nativeCoverEnabled(entry.book))entry.repaint(true);}
 function labelCover(entry){
   if(nativeCoverEnabled(entry.book))return entry.back.querySelector('.book-covers:not([hidden]) img')?'Contraportada':'Reverso';
   if(entry.book.coverBack)return entry.book.coverBackKind==='pdf-last-page'?'Última página':'Contraportada';
   if(entry.book.pdfKey||hasRear?.(entry.book)||entry.back.querySelector('img'))return 'Última página';
   return 'Reverso';
 }
 function mountModel(book){
   const object=element('div','physical-book-object');object.setAttribute('aria-hidden','true');object.dataset.availability=book.availability||'local';
   const volume=element('div','physical-book-volume');
   
   const leaf=element('div','physical-book-hinge');
   const front=element('span','physical-book-face book-face-front');
   
   const back=element('span','physical-book-face book-face-back');
   const spine=element('span','physical-book-face book-face-spine');
   const fore=element('span','physical-book-face book-face-fore');
   const top=element('span','physical-book-face book-face-top');
   const bottom=element('span','physical-book-face book-face-bottom');
   const leafTitle=element('span','physical-book-title',book.title);
   if(book.availability==='cloud'){
     const issue=opts.issueNumber?.(book);
     if(issue!=null){leafTitle.replaceChildren(element('span','physical-cloud-cover-number','#'+String(issue).padStart(3,'0')),element('span','physical-cloud-cover-caption','Por descargar'));}
   }
   front.append(leafTitle);
   spine.append(element('span','physical-book-spine-title',book.title));
   applyBookBinding(object,binding);
   // Each face holds its own dynamic image plus the decorative frame painted above it.
   front.append(element('span','book-binding-mask'));
   back.append(element('span','book-binding-mask'));
   // One rigid closed volume. No detached lid, additional paper sheet or text on the back.
   leaf.append(front);volume.append(back,spine,fore,top,bottom,leaf);object.append(volume);
   const clean=[], coverCleanup=[null,null];
   function paintStaticCover(side,assigned,rear){
     if(!rear||book.coverBackKind==='pdf-back-cover'||book.coverBackKind==='assigned'){if(assignCover(side,assigned,rear,rear?book.coverBackColor:book.coverFrontColor))return true;}
     if(rear&&!book.pdfKey&&(!assigned||book.coverBackKind==='pdf-last-page'))return true;
     if(book.demo&&!rear&&!assigned){const wrapper=element('span','book-covers');const picture=image(new URL('../assets/reader/demo-cover-flat-r25.png',import.meta.url));picture.className='book-cover-front';picture.alt='Cubierta del cuento de Bookhaven';wrapper.append(picture);side.append(wrapper);return true;}
     return false;
   }
   function repaint(rear=false){
     const index=rear?1:0,side=rear?back:front,assigned=rear?book.coverBack:book.coverFront;
     coverCleanup[index]?.();coverCleanup[index]=null;
     side.querySelectorAll('.book-covers').forEach(el=>el.remove());
     if(nativeCoverEnabled(book)){
       // Back art is not visible until this volume is inspected; avoid
       // starving visible fronts with queued native PDF rear renders.
       if(!nativeRearVisible(rear,object))return;
       coverCleanup[index]=mountBookCovers(side,book,{rear,loader:coverLoader});return;
     }
     if(paintStaticCover(side,assigned,rear))return;
     if(book.pdfKey||assigned)coverCleanup[index]=mountBookCovers(side,book,{rear});
     else if(preview&&!rear)coverCleanup[index]=preview(side,book,{rear});
   }
   repaint();repaint(true);
   clean.push(()=>coverCleanup.forEach(c=>c?.()));
   // Canvas-generated PDF images may arrive after the viewer is opened.
   const observer=new MutationObserver(()=>{if(!closed&&selected?.object===object)refreshLabel();});
   observer.observe(back,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
   clean.push(()=>observer.disconnect());
   return {object,volume,hingedCover:leaf,front,back,repaint,clean:()=>clean.forEach(c=>c?.())};
 }
 function refreshLabel(){
   const flip=radial.querySelector('[data-role="flip"]');
   if(!flip||!selected)return;
   const label=Math.cos(yaw*Math.PI/180)<-.1?'Portada':labelCover(selected);flip.setAttribute('aria-label',label);flip.title=label;
 }
 function installDrag(){
   frontLayer.addEventListener('pointerdown',e=>{
     if(!e.target.closest('.physical-book-object'))return;
     if(phase!=='inspecting'||!selected||turning||e.button>0)return;
     pointer={id:e.pointerId,x:e.clientX,yaw,moved:false};
     frontLayer.setPointerCapture?.(e.pointerId);
   });
   frontLayer.addEventListener('pointermove',e=>{
     if(pointer?.id!==e.pointerId||phase!=='inspecting'||!selected)return;
     if(Math.abs(e.clientX-pointer.x)>5)pointer.moved=true;
     yaw=pointer.yaw+(e.clientX-pointer.x)*1.45;rotateTo(selected,yaw);refreshLabel();
   });
   frontLayer.addEventListener('pointerup',()=>{if(pointer&&!pointer.moved){menu=menu==='book'?null:'book';renderMenu();}pointer=null;});
   for(const name of ['pointercancel','lostpointercapture'])frontLayer.addEventListener(name,()=>{pointer=null;});
   frontLayer.addEventListener('keydown',e=>{
     if(phase!=='inspecting'||!selected||!['ArrowLeft','ArrowRight'].includes(e.key))return;
     e.preventDefault();void roll(yaw+(e.key==='ArrowLeft'?-45:45));
   });
 }
 async function roll(target){
   if(phase!=='inspecting'||!selected||turning)return;
   const entry=selected;turning=true;syncControls();
   const before=yaw;yaw=target;rotateTo(entry,target);
   await waitAnimation(entry.volume,[{transform:'rotateY('+before+'deg)'},{transform:'rotateY('+target+'deg)'}],360);
   turning=false;if(!closed){refreshLabel();syncControls();}
 }
 function nearer(target){return target+360*Math.round((yaw-target)/360);}
 async function closeHinge(){
   if(!selected||phase!=='book-open')return;
   const entry=selected,sequence=++op;
   setPhase('book-closing');syncControls();const before=hinge;hinge=0;hingeTo(entry,0);
   await waitAnimation(entry.hingedCover,[{transform:'rotateY('+before+'deg)'},{transform:'rotateY(0deg)'}],345);
   if(operationCancelled(sequence))return;
   setPhase('inspecting');drawDetails(false);syncControls();
 }
 async function openHinge(action){
   if(phase==='book-open'){action?.run?.();return;}
   if(!selected||phase!=='inspecting'||turning)return;
   const entry=selected,sequence=++op;
   setPhase('book-opening');syncControls();
   const dest=nearer(0),before=yaw;yaw=dest;rotateTo(entry,dest);
   await waitAnimation(entry.volume,[{transform:'rotateY('+before+'deg)'},{transform:'rotateY('+dest+'deg)'}],Math.abs(before-dest)>6?210:0);
   if(operationCancelled(sequence))return;
   hinge=-125;hingeTo(entry,hinge);
   await waitAnimation(entry.hingedCover,[{transform:'rotateY(0deg)'},{transform:'rotateY('+hinge+'deg)'}],510);
   if(operationCancelled(sequence))return;
   setPhase('book-open');drawDetails(false);syncControls();
   if(action?.run){await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));if(!closed&&op===sequence)action.run();}
 }
 function finishReturn(entry,focus){
   slotLayer.append(entry.object);entry.object.dataset.location='slot';entry.shadow.dataset.empty='false';
   selected=null;menu=null;yaw=0;hinge=0;frontLayer.tabIndex=-1;setDim(false);setPhase('ready');
   refreshNativeRear(entry);
   frontLayer.removeAttribute('aria-label');drawDetails(false);syncControls();updatePositions();announce('Libro devuelto a su estante.');
   onSelect?.(null);if(focus&&panel.isConnected)entry.hit.focus({preventScroll:true});
 }
 async function returnBook({focus=true}={}){
   if(!selected||lock())return false;
   if(phase==='book-open'){await closeHinge();if(closed||!selected)return false;}
   const entry=selected,sequence=++op;
   // The action menu is a separate transition. Lock all inputs immediately,
   // fade the menu out in place, then move the volume only after it is hidden.
   setPhase('return-menu');
   radial.inert=true;
   radial.querySelectorAll('button').forEach(b=>b.disabled=true);
   syncControls();
   if(!radial.hidden)await waitAnimation(radial,[{opacity:1},{opacity:0}],150);
   if(operationCancelled(sequence))return false;
   menu=null;radial.hidden=true;radial.replaceChildren();radial.inert=false;
   // Commit a paint with no radial actions before starting the book's motion.
   if(!motion())await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   if(operationCancelled(sequence))return false;
   setPhase('returning');syncControls();
   const end=position(entry,true),start=entry.object.style.transform;
   const endYaw=nearer(slotYaw),startYaw=yaw;
   entry.object.style.transform=end;rotateTo(entry,endYaw);
   await Promise.all([waitAnimation(entry.object,[{transform:start},{transform:end}],470),
      waitAnimation(entry.volume,[{transform:'rotateY('+startYaw+'deg)'},{transform:'rotateY('+endYaw+'deg)'}],440)]);
   if(operationCancelled(sequence))return false;
   finishReturn(entry,focus);return true;
 }
 const selectionBlocked=()=>closed||lock()||selected;
 async function select(entry,{focus=true,notify=true}={}){
   if(!doorsOpen||lock()||closed)return;
   if(selected===entry){menu='book';renderMenu();return;}
   if(selected)await returnBook({focus:false});
   if(selectionBlocked())return;
   const sequence=++op;menu=null;selected=entry;entry.shadow.dataset.empty='true';
   refreshNativeRear(entry);
   if(notify)onSelect?.(entry.book.id??null);
   setDim(true);setPhase('extracting');syncControls();
   const from=entry.object.style.transform,to=position(entry,false);
   frontLayer.append(entry.object);entry.object.dataset.location='inspection';entry.object.style.transform=to;
   yaw=0;rotateTo(entry,0);hingeTo(entry,0);
   await Promise.all([waitAnimation(entry.object,[{transform:from},{transform:to}],530),
     waitAnimation(entry.volume,[{transform:'rotateY('+slotYaw+'deg)'},{transform:'rotateY(0deg)'}],505)]);
   if(operationCancelled(sequence))return;
   setPhase('inspecting');menu='book';frontLayer.tabIndex=0;frontLayer.setAttribute('aria-label','Girar '+entry.book.title+' con flechas; también puedes deslizar.');
   announce('Fuera del estante: '+entry.book.title);drawDetails(focus);syncControls();updatePositions();
 }
 async function dismissDoorMenu(){
     const dismissal=++op;setPhase('return-menu');radial.inert=true;
     radial.querySelectorAll('button').forEach(b=>b.disabled=true);syncControls();
     await waitAnimation(radial,[{opacity:1},{opacity:0}],150);
     if(operationCancelled(dismissal))return null;
     menu=null;radial.hidden=true;radial.replaceChildren();radial.inert=false;
     if(!motion())await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
     if(operationCancelled(dismissal))return null;
     setPhase('ready');

   return dismissal;
 }
 function finishDoors(open){
   setPhase('ready');if(!open)emitSound('shelf:door-closed',{durationMs:280});syncControls();updatePositions();announce(open?(books.length?'Elige un libro.':'Aún no hay libros en este librero.'):'Puertas cerradas.');
 }
 const doorsBlocked=open=>closed||!layout||lock()||open===doorsOpen;
 async function setDoors(open){
   if(doorsBlocked(open))return false;
   if(open)shelfHint.dismiss();
   if(!open&&selected){await returnBook({focus:false});if(closed||selected)return false;}
   if(!open&&menu){const dismissal=await dismissDoorMenu();if(dismissal===null||operationCancelled(dismissal))return false;}
   menu=null;
   const sequence=++op,before=doorsOpen;
   setPhase(open?'door-opening':'door-closing');doorsOpen=open;syncControls();
   panel.dataset.doors=open?'open':'closed';
   await Promise.all(doorEls.map(({img,swing})=>{
     const from='rotateY('+(before?swing:0)+'deg)',to='rotateY('+(open?swing:0)+'deg)';
     img.style.transform=to;return waitAnimation(img,[{transform:from},{transform:to}],560);
   }));
   if(operationCancelled(sequence))return false;
   finishDoors(open);
   return true;
 }
 async function toggleMoon(){
   if(closed||!layout||lock())return;
   crest.classList.remove('is-casting');void crest.offsetWidth;
   crest.classList.add('is-casting');emitSound('shelf:moon',{durationMs:1050});clearTimeout(magicTimer);
   magicTimer=setTimeout(()=>crest.classList.remove('is-casting'),1050);
   if(doorsOpen){await setDoors(false);return;}
   if(await setDoors(true)){if(!closed&&doorsOpen&&!selected){menu='cabinet';renderMenu();}}
 }
 function medallion(icon){
   const m=element('span','scene-medallion');m.append(actionIcon(icon));return m;
 }
 function iconFor(label){
   if(/escuchar|audio/i.test(label))return 'audio';
   if(/leer/i.test(label))return 'read';
   if(/importar/i.test(label))return 'drive';
   return 'page';
 }
 function radialActions(){
   if(menu==='cabinet')return [
     ...((typeof opts.cabinetActions==='function'?opts.cabinetActions():opts.cabinetActions)??[]).filter(a=>a.visible!==false),
   ];
   if(!selected)return [];
   const entry=selected,open=phase==='book-open';
   return [
     ...actions(entry.book).map(a=>({...a,icon:a.icon||iconFor(a.label),run:()=>a.run?.()})),
     {label:'Devolver al estante',icon:'returnbook',run:()=>void returnBook()}
   ];
 }
 function drawMenuArc(items,plan,offset,w,h){
   if(menu==='cabinet'&&items.length>1){
     const ns='http://www.w3.org/2000/svg', arc=document.createElementNS(ns,'svg');
     arc.setAttribute('class','moon-action-arc');arc.setAttribute('viewBox',`0 ${-offset} ${w} ${h+offset}`);arc.setAttribute('aria-hidden','true');
     const first=plan.points[0],last=plan.points.at(-1),line=document.createElementNS(ns,'path');
     line.setAttribute('d',`M${first.x} ${first.y} A${plan.radius} ${plan.radius} 0 0 1 ${last.x} ${last.y}`);arc.append(line);radial.append(arc);
   }
 }
 function applyMenuTheme(){
   const theme=themeFor(typeof opts.theme==='function'?opts.theme():opts.theme??'gryffindor-base');
   for(const [key,value] of Object.entries(theme))radial.style.setProperty('--radial-'+key,value);
 }
 function renderMenu(){
   if(!radial||closed||phase==='return-menu')return;
   radial.replaceChildren();radial.hidden=!menu;radial.dataset.kind=menu??'';
   if(!menu)return;
   const {w,h}=stageSize();Object.assign(radial.style,{left:stage.offsetLeft+'px',top:stage.offsetTop+'px',right:'auto',bottom:'auto',width:w+'px',height:h+'px'});let centerX=w/2,centerY=h*(99/1482);
   const stageRect=stage.getBoundingClientRect();
   if(menu!=='cabinet'&&selected){
     const r=selected.object.getBoundingClientRect();centerX=r.left+r.width/2-stageRect.left;
     centerY=Math.max(102,r.top-stageRect.top-13);
   }
   applyMenuTheme();
   const items=radialActions();
   // A reserved area above the crest lets the cabinet fan open upward without
   // covering the moon, the first shelf or pushing the cabinet mid-animation.
   const offset=menu==='cabinet'?58:0;
   const plan=menu==='cabinet'?cabinetRadialLayout({width:w,height:h,x:centerX,y:centerY,count:items.length,diameter:44,offset}):radialLayout({width:w,height:h,x:centerX,y:centerY,count:items.length,preferred:-90,diameter:44,radii:[62,72,82],arcChoices:[120,140,160]});
   drawMenuArc(items,plan,offset,w,h);
   for(const [i,a] of items.entries()){
     const b=button('',()=>{if(!lock()&&!a.disabled){if(menu==='cabinet'&&a.id==='search'){menu=null;renderMenu();}a.run?.();}},'scene-context-action');
     b.setAttribute('aria-label',a.label);b.title=a.label;if(a.icon==='reverse')b.dataset.role='flip';b.disabled=Boolean(lock()||a.disabled);
     b.append(medallion(a.icon),element('span','scene-radial-hint',a.label));
     const p=plan.points[i];b.style.left=p.x+'px';b.style.top=p.y+'px';
     b.style.setProperty('--from-x',(plan.center.x-p.x)+'px');b.style.setProperty('--from-y',(plan.center.y-p.y)+'px');b.style.setProperty('--delay',(i*16)+'ms');
     radial.append(b);
   }
 }
 function drawDetails(){
   for(const cleanup of invalidations)cleanup();invalidations=[];
   details.replaceChildren();details.hidden=!selected;
   if(!selected){renderMenu();return;}
   const entry=selected,book=entry.book;
   details.append(element('h4','physical-shelf-detail-title',book.title),element('p','physical-shelf-detail-meta',book.availability==='cloud'?'Solo en Drive · descarga explícita para leer':'Desliza para girar'));
   renderMenu();
 }
 function createCollection(book,idx){
   const spec=layout.shelfOpenings[idx],object=element('div','physical-collection-row'),shadow=element('span','physical-shelf-slot-foot');
   place(object,spec.rect,layout);place(shadow,[spec.rect[0]+spec.rect[2]*.2,spec.baseY-10,spec.rect[2]*.65,12],layout);
   object.setAttribute('aria-hidden','true');
   const volumes=element('div','physical-collection-volumes'),cover=element('div','physical-collection-cover');
   const count=Math.min(5,Math.max(0,book.count-1));
   for(let i=0;i<count;i++){const spine=element('span','physical-collection-spine');spine.append(element('span','',book.title));volumes.append(spine);}
   cover.append(element('span','physical-collection-cover-name',book.title));let cleanup=()=>{};
   const sample=book.items?.find(b=>b.availability==='local'&&(b.pdfKey||b.coverFront));
   if(sample){const art=element('div','physical-collection-art');cover.append(art);cleanup=mountBookCovers(art,sample,{loader:coverLoader&&!sample.demo?coverLoader:undefined});}
   volumes.append(cover);
   const plaque=element('span','physical-collection-plaque',book.title+' · '+book.count+' ›');
   object.append(volumes,plaque);const hit=button('',()=>{if(!doorsOpen){void toggleMoon();return;}if(!lock())opts.onCollection?.(book);},'physical-shelf-hit physical-collection-hit');
   place(hit,spec.rect,layout);hit.title=book.title;hit.setAttribute('aria-label','Abrir colección '+book.title);
   shadows.append(shadow);slotLayer.append(object);hits.append(hit);
   return {book,object,shadow,hit,row:idx,col:0,clean:()=>cleanup?.()};
 }
 function createEntry(book,idx){
   if(book.collection)return createCollection(book,idx);
   const row=Math.floor(idx/columns),col=idx%columns;
   const spec=layout.shelfOpenings[row],units=spec.rect[2]/columns;
   const hit=button('',()=>{if(!doorsOpen){void toggleMoon();return;}void select(entry);},'physical-shelf-hit');
   hit.setAttribute('aria-label','Abrir ficha de '+book.title);hit.title=book.title;hit.setAttribute('aria-controls',details.id);
   const shadow=element('span','physical-shelf-slot-foot');
   place(hit,[spec.rect[0]+col*units,spec.rect[1],units,spec.rect[3]],layout);
   place(shadow,[spec.rect[0]+(col+.22)*units,spec.baseY-10,units*.55,12],layout);
   const entry={...mountModel(book),book,row,col,hit,shadow,thick:bound(14+Math.log1p(book.pageCount||book.metadata?.pages||1)*4,17,36)};
   shadows.append(shadow);slotLayer.append(entry.object);hits.append(hit);
   entry.object.dataset.location='slot';
   entry.object.style.transform=position(entry,true);rotateTo(entry,slotYaw);hingeTo(entry,0);
   if(opts.faceForward||book.availability==='cloud'){
     const badge=element('span','physical-issue-badge');
     const issue=opts.issueNumber?.(book);const n=element('span','',issue!=null?'#'+String(issue).padStart(3,'0'):(book.format||'libro').toUpperCase());
     const icon=element('span','physical-issue-icon');icon.dataset.availability=book.availability||'local';icon.append(actionIcon(book.availability==='cloud'?'drive':'confirm'));
     badge.title=book.availability==='cloud'?'Solo en Drive':'Disponible sin conexión';badge.setAttribute('aria-label',badge.title);badge.append(n,icon);
     place(badge,[spec.rect[0]+col*units,spec.baseY-44,units,43],layout);slotLayer.append(badge);entry.badge=badge;
   }
   return entry;
 }
 function disposeEntry(entry){
   entry.clean();entry.object.remove();entry.hit.remove();entry.shadow.remove();entry.badge?.remove();
 }
 function clearVacant(){for(const entry of vacant){entry.object.remove();entry.hit.remove();}vacant=[];}
 function clearPage(){for(const entry of mounted)disposeEntry(entry);mounted=[];clearVacant();}
 function lastPage(){return Math.max(0,Math.ceil((books.length+(!groupMode&&importing?pendingCount:0))/capacity)-1);}
 function createVacant(idx,globalIndex){
   const row=Math.floor(idx/columns),col=idx%columns;
   const object=element('div','physical-book-object physical-empty-slot');
   object.setAttribute('aria-hidden','true');object.dataset.slot=String(globalIndex);
   const volume=element('div','physical-book-volume');
   const front=element('span','physical-book-face book-face-front');
   const spine=element('span','physical-book-face book-face-spine');
   volume.append(front,spine);object.append(volume);
   if(importing&&pendingCount>0&&globalIndex===books.length){
     object.dataset.pending='true';
     const ring=element('span','physical-empty-slot-ring');object.append(ring);
   }
   const hit=button('',async()=>{if(selectionBlocked())return;if(!doorsOpen){await toggleMoon();if(closed||!doorsOpen)return;}menu='cabinet';renderMenu();announce('Elige importar desde dispositivo o Drive.');},'physical-shelf-hit physical-shelf-vacant-hit');
   hit.title='Añadir un libro';hit.setAttribute('aria-label','Añadir un libro en este espacio');const spec=layout.shelfOpenings[row],units=spec.rect[2]/columns;
   place(hit,[spec.rect[0]+col*units,spec.rect[1],units,spec.rect[3]],layout);
   const entry={object,volume,row,col,hit};hits.append(hit);
   slotLayer.append(object);object.style.transform=position(entry,true);rotateTo(entry,slotYaw);
   return entry;
 }
 function renderVacant(){
   clearVacant();
   if(groupMode)return;
   const start=page*capacity,occupied=books.slice(start,start+capacity).length;
   for(let idx=occupied;idx<capacity;idx++)vacant.push(createVacant(idx,start+idx));
 }
 function renderPager(){
   pager.replaceChildren();
   const last=lastPage();
   if(last>0){
     const move=async dir=>{
       if(lock())return;if(selected)await returnBook({focus:false});
       if(closed)return;page=bound(page+dir,0,lastPage());renderPage();
       announce('Página '+(page+1)+' del librero.');
     };
     const prev=button('',()=>void move(-1));prev.append(actionIcon('left'));prev.dataset.bound=page===0?'1':'0';prev.setAttribute('aria-label','Página anterior del librero');
     const next=button('',()=>void move(1));next.append(actionIcon('right'));next.dataset.bound=page===last?'1':'0';next.setAttribute('aria-label','Página siguiente del librero');
     pager.append(prev,element('span','physical-shelf-page',opts.rangePager?`${page*capacity+1}–${Math.min(books.length,(page+1)*capacity)} de ${books.length}`:`${page+1} / ${last+1}`),next);
     if(opts.rangePager&&!opts.localOnlyPager&&!groupMode&&opts.issueNumber){
      const form=element('form','physical-issue-jump');const input=element('input','physical-issue-input');
      input.type='number';input.min='0';input.inputMode='numeric';input.placeholder='Ir al número…';input.setAttribute('aria-label','Ir al número de ejemplar');
      const go=button('Ir',()=>{});go.type='submit';form.append(input,go);form.onsubmit=async e=>{e.preventDefault();if(lock()||!input.value)return;const number=Number(input.value);const idx=books.findIndex(b=>opts.issueNumber(b)===number);
      if(idx<0){input.setCustomValidity('Número no encontrado');input.reportValidity();return;}if(selected)await returnBook({focus:false});page=Math.floor(idx/capacity);renderPage();announce('Ejemplar '+number);};input.oninput=()=>input.setCustomValidity('');pager.append(form);
     }
   }else if(opts.localOnlyPager&&!groupMode){pager.append(element('span','physical-shelf-page',books.length+' libros descargados'));}
 }
 function renderPage(){
   clearPage();
   page=bound(page,0,lastPage());
   const pageBooks=books.slice(page*capacity,(page+1)*capacity);
   mounted=pageBooks.map(createEntry);
   renderVacant();renderPager();syncControls();
 }
 // A catalog append must not destroy a selected volume, its rotation, or an open
 // radial action. Reconcile on the active page and swap only changed slots.
 function reconcileSelection(){
   if(selected){
     const i=books.findIndex(book=>book.id===selected.book.id);
     if(i<0||Math.floor(i/capacity)!==page||i%capacity!==selected.row*columns+selected.col){
       selected=null;menu=null;yaw=0;hinge=0;frontLayer.tabIndex=-1;setDim(false);setPhase('ready');
   refreshNativeRear(entry);
       frontLayer.removeAttribute('aria-label');drawDetails(false);onSelect?.(null);
     }
   }
 }
 function returnUnselectedVolumes(){
   if(!selected&&frontLayer.children.length){
     for(const entry of mounted)if(entry.object.parentNode===frontLayer){slotLayer.append(entry.object);entry.object.dataset.location='slot';entry.shadow.dataset.empty='false';rotateTo(entry,slotYaw);hingeTo(entry,0);}
   }
 }
 function flushUpdate(){
   if(!pendingUpdate||closed||!layout||lock())return;
   const next=pendingUpdate;pendingUpdate=null;
   books=next.books;importing=next.importing;pendingCount=next.pendingCount;
   if(groupMode){renderPage();return;}
   const oldPage=page;
   reconcileSelection();
   page=bound(page,0,lastPage());
   if(page!==oldPage){renderPage();return;}
   const current=books.slice(page*capacity,(page+1)*capacity);
   const previous=mounted;
   const reused=new Set();
   mounted=current.map((book,idx)=>{
     const entry=previous.find(e=>e.book.id===book.id&&e.row*columns+e.col===idx);
     if(!entry)return createEntry(book,idx);
     reused.add(entry);
     const sourceChanged=entry.book.pdfKey!==book.pdfKey||entry.book.incarnation!==book.incarnation||entry.book.source?.id!==book.source?.id;
     const changed=role=>sourceChanged||[role,role+'Kind',role+'Color'].some(key=>entry.book[key]!==book[key]);
     const frontChanged=changed('coverFront'),backChanged=changed('coverBack');
     Object.assign(entry.book,book);
     entry.hit.title=book.title;entry.hit.setAttribute('aria-label',doorsOpen?'Abrir ficha de '+book.title:'Abrir librero: '+book.title);
     if(entry.badge){const icon=entry.badge.querySelector('.physical-issue-icon');icon.dataset.availability=book.availability||'local';icon.replaceChildren(actionIcon(book.availability==='cloud'?'drive':'confirm'));entry.badge.title=book.availability==='cloud'?'Solo en Drive':'Disponible sin conexión';entry.badge.setAttribute('aria-label',entry.badge.title);}
     if(frontChanged)entry.repaint();if(backChanged)entry.repaint(true);
     return entry;
   });
   for(const entry of previous)if(!reused.has(entry))disposeEntry(entry);
   returnUnselectedVolumes();
   renderVacant();renderPager();syncControls();updatePositions();
 }
 // A successful media commit is the only trigger for the arrival animation.
 // No animation on metadata scan, paging or when an existing book is merely listed.
 const arrivalBlocked=()=>closed||!layout||lock()||selected;
 const waitingForShelf=()=>!closed&&(!layout||phase==='loading'||phase==='door-opening');
 function displayArrival(entry,end){
   setPhase('arriving');entry.shadow.dataset.empty='true';entry.object.dataset.location='arrival';
   if(entry.badge)entry.badge.hidden=true;
   frontLayer.append(entry.object);entry.object.style.transform=end;rotateTo(entry,slotYaw);
   syncControls();if(entry.badge)entry.badge.hidden=true;entry.object.dataset.arriving='true';
 }
 async function animateArrival(id){
   if(closed||groupMode||selected||motion())return false;
   for(let i=0;i<40&&waitingForShelf();i++)await new Promise(r=>setTimeout(r,50));
   if(arrivalBlocked())return false;
   const idx=books.findIndex(b=>b.id===id&&b.availability!=='cloud');
   if(idx<0)return false;
   const targetPage=Math.floor(idx/capacity);
   if(page!==targetPage){page=targetPage;renderPage();}
   if(!doorsOpen){await setDoors(true);if(!doorsOpen||selectionBlocked())return false;}
   const entry=mounted.find(e=>e.book.id===id);
   if(!entry)return false;
   const sequence=++op,end=position(entry,true),start=position(entry,false);
   displayArrival(entry,end);
   await Promise.all([waitAnimation(entry.object,[{transform:start,opacity:0},{transform:start,opacity:1,offset:.22},{transform:end,opacity:1}],620),
      waitAnimation(entry.volume,[{transform:'rotateY(0deg)'},{transform:'rotateY('+slotYaw+'deg)'}],575)]);
   if(operationCancelled(sequence))return false;
   slotLayer.append(entry.object);entry.object.dataset.location='slot';delete entry.object.dataset.arriving;entry.shadow.dataset.empty='false';
   setPhase('ready');syncControls();updatePositions();announce('Guardado en el librero: '+entry.book.title);
   return true;
 }
 function updateBooks(nextBooks,{importing:active=importing,pendingCount:remaining=pendingCount}={}){
   if(closed||!Array.isArray(nextBooks))return false;
   pendingUpdate={books:nextBooks,importing:Boolean(active),pendingCount:Math.max(0,Math.floor(Number(remaining)||0))};
   if(layout&&!lock())flushUpdate();
   return true;
 }
 stage.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&selected){e.preventDefault();e.stopPropagation();void returnBook();}
 });
 details.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&selected){e.preventDefault();e.stopPropagation();void returnBook();}
 });
 installDrag();
 const resize=typeof ResizeObserver==='function'?new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(updatePositions);}):null;
 resize?.observe(stage);
 function install(m){
   if(closed)return;
   layout=m;stage.style.aspectRatio=m.width+'/'+m.height;
   place(handles,[m.width*.44,m.height*.39,m.width*.12,m.height*.09],m);
   body.append(image(new URL(m.carcass,base)));
   for(const s of m.shelfOpenings){
     const lip=element('span','physical-shelf-lip');
     place(lip,[s.rect[0],s.baseY-1,s.rect[2],9],m);lips.append(lip);
   }
   for(const spec of [m.doorLeft,m.doorRight]){
     const img=image(new URL(spec.file,base));img.className='physical-shelf-door';
     place(img,spec.closedRect,m);
     img.style.transformOrigin=`${spec.pivotInDoorNormalized[0]*100}% ${spec.pivotInDoorNormalized[1]*100}%`;
     hinged.append(img);doorEls.push({img,swing:spec.swingDeg});
   }
   setPhase('ready');renderPage();announce('Puertas cerradas.');
   const entry=initial>=0?mounted[initial-page*capacity]:null;
   if(opts.initialOpen&&opts.keepDoorsOpen){
     doorsOpen=true;panel.dataset.doors='open';for(const {img,swing} of doorEls)img.style.transform='rotateY('+swing+'deg)';shelfHint.dismiss();syncControls();announce(books.length?'Elige un libro.':'Aún no hay libros en este librero.');
     if(entry)void select(entry,{focus:false,notify:false});
   }else if(entry||opts.initialOpen)void setDoors(true).then(()=>{if(entry&&!closed)void select(entry,{focus:false,notify:false});});
 }
 void Promise.resolve().then(()=>shelfManifest?validateShelfManifest(shelfManifest):loadManifest(base)).then(install,()=>{
   if(closed)return;setPhase('unavailable');announce('El plano del librero no está disponible.');stage.hidden=true;
   // Fail closed for graphics only; known real Reader/Import actions remain usable.
   const fallback=element('div','physical-shelf-unavailable');
   for(const book of books.slice(0,capacity)){
     const row=element('div','physical-shelf-fallback-row');row.append(element('strong','',book.title));
     for(const action of actions(book)){const b=button(action.label,action.run);b.disabled=Boolean(action.disabled);row.append(b);}
     fallback.append(row);
   }
   panel.append(fallback);
 });
 function close(){
   if(closed)return;closed=true;op++;clearTimeout(magicTimer);resize?.disconnect();cancelAnimationFrame(frame);
   for(const work of invalidations)work();clearPage();stage.getAnimations?.({subtree:true})?.forEach(a=>a.cancel());panel.remove();
 }
 return Object.assign(close,{setDoors,returnBook,updateBooks,animateArrival,getState:()=>({phase,doorsOpen,page,selectedId:selected?.book.id??null,yaw,hinge,bookCount:books.length,vacantCount:vacant.length,importing,pendingCount})});
}
