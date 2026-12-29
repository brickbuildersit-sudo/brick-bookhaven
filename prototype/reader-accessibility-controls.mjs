// Explicit session preference; survives source-page remounts within this WebView.
// No OS accessibility setting or disability inference.
import {actionIcon} from './radial-icons.mjs';
let sessionMode=false;
export function mountAccessibleReaderControls({host,onChange,onPrevious,onNext}) {
 const doc=host.ownerDocument,region=doc.createElement('div');
 region.className='reader-accessible-controls';region.setAttribute('role','group');region.setAttribute('aria-label','Controles de accesibilidad de lectura');
 const control=(icon,label,fn)=>{
  const button=doc.createElement('button');button.type='button';button.setAttribute('aria-label',label);button.title=label;
  button.className='reader-accessible-action';button.append(actionIcon(icon));button.addEventListener('click',fn);return button;
 };
 let enabled=sessionMode;
 const mode=control('person','Mantener controles de lectura visibles',()=>{
  enabled=!enabled;sessionMode=enabled;paint();onChange(enabled);
  // Same node in both layouts; keyboard focus never drops to the document.
  if(doc.activeElement===mode)mode.focus({preventScroll:true});
 });
 region.append(mode);
 const actions=[];
 if(onPrevious&&onNext){
  actions.push(control('left','Página anterior',onPrevious),control('right','Página siguiente',onNext));
  region.append(...actions);
 }
 function paint(){
  host.dataset.accessibleControls=String(enabled);mode.setAttribute('aria-pressed',String(enabled));
  actions.forEach(x=>x.hidden=!enabled);
 }
 host.prepend(region);paint();
 function resolveChromeVisibility(requested,regions){
  const visible=enabled||requested,active=doc.activeElement;
  if(!visible&&regions.some(region=>region.contains(active))&&active?.matches(':focus-visible'))mode.focus({preventScroll:true});
  return visible;
 }
 function setNavigationAvailable(previous,next){if(actions.length){actions[0].disabled=!previous;actions[1].disabled=!next;}}
 return Object.freeze({resolveChromeVisibility,setNavigationAvailable});
}
