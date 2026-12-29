// Explicit session preference; survives source-page remounts within this WebView.
// No OS accessibility setting or disability inference.
import {actionIcon} from './radial-icons.mjs';
let sessionMode=false,modeSerial=0;
export function mountAccessibleReaderControls({host,onChange,onPrevious,onNext}) {
 const doc=host.ownerDocument,region=doc.createElement('div');
 region.className='reader-accessible-controls';region.setAttribute('role','group');region.setAttribute('aria-label','Controles de accesibilidad de lectura');
 const control=(icon,label,fn)=>{
  const button=doc.createElement('button');button.type='button';button.setAttribute('aria-label',label);button.title=label;
  button.className='reader-accessible-action';button.append(actionIcon(icon));button.addEventListener('click',fn);return button;
 };
 let enabled=sessionMode;
 // A binary preference has actual HTML checked semantics; the themed face
 // is decoration. Native checkbox state is not an aria-pressed imitation.
 const mode=doc.createElement('input'),modeLabel=doc.createElement('label'),caption=doc.createElement('span');
 mode.type='checkbox';mode.id='reader-accessible-mode-'+(++modeSerial);mode.className='reader-accessible-toggle';
 modeLabel.htmlFor=mode.id;modeLabel.className='reader-accessible-action reader-accessible-mode';
 caption.id=mode.id+'-label';caption.hidden=true;
 mode.setAttribute('aria-labelledby',caption.id);
 modeLabel.append(mode,caption,actionIcon('person'));region.append(modeLabel);
 mode.addEventListener('change',()=>{
  enabled=mode.checked;sessionMode=enabled;paint();onChange(enabled);
  // Same node in both layouts; keyboard focus never drops to the document.
  if(doc.activeElement===mode)mode.focus({preventScroll:true});
 });
 const actions=[];
 if(onPrevious&&onNext){
  actions.push(control('left','Página anterior',onPrevious),control('right','Página siguiente',onNext));
  region.append(...actions);
 }
 function paint(){
  host.dataset.accessibleControls=String(enabled);mode.checked=enabled;
  // Explicit name suffix remains exposed on WebViews that omit the checked
  // bit. Keep the genuine checkbox and do not claim this repairs native AX.
  caption.textContent='Mantener controles de lectura visibles: '+(enabled?'activado':'desactivado');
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
