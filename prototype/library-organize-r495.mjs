import {actionIcon} from './radial-icons.mjs';
import {bytesLabel,collectionPaths} from './library-catalog-r49.mjs';
const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
export function circularIcon(icon,label,fn,primary=false){const b=node('button','r495-circle'+(primary?' primary':''));b.type='button';b.setAttribute('aria-label',label);b.title=label;b.append(actionIcon(icon));b.onclick=fn;return b;}
export function themedPrompt(host,{title,detail,icon='info',confirmIcon='confirm',confirmLabel='Confirmar',onConfirm,build}){
 const veil=node('div','r495-prompt-veil'),panel=node('section','r495-prompt');panel.setAttribute('role','dialog');veil.dataset.kind=icon;panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',title);
 const mark=node('span','r495-prompt-emblem');mark.append(actionIcon(icon));
 const h=node('h3','',title),body=node('div','r495-prompt-body');if(detail)body.append(node('p','',detail));
 const error=node('p','r495-prompt-error');error.setAttribute('role','status');const controls=node('div','r495-prompt-controls');
 const focused=document.activeElement,under=[...host.children].map(e=>[e,e.inert]);for(const [e] of under)e.inert=true;
 let closed=false,working=false;
 function close(){if(closed||working)return;closed=true;veil.remove();for(const [e,i] of under)e.inert=i;if(focused?.isConnected)focused.focus({preventScroll:true});}
 const cancel=circularIcon('close','Cancelar',close),ok=circularIcon(confirmIcon,confirmLabel,async()=>{if(working)return;working=true;ok.disabled=cancel.disabled=true;try{const result=await onConfirm?.();working=false;if(result===false){ok.disabled=cancel.disabled=false;return;}close();}catch(e){working=false;ok.disabled=cancel.disabled=false;error.textContent=e.message||'No se pudo completar la acción.';}},true);
 controls.append(cancel,ok);panel.append(mark,h,body,error,controls);veil.append(panel);host.append(veil);build?.(body,ok);
 veil.onclick=e=>{if(e.target===veil)close();};panel.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();close();}if(e.key==='Tab'){const a=[...panel.querySelectorAll('button,input')].filter(x=>!x.disabled&&x.getClientRects().length);if(e.shiftKey&&document.activeElement===a[0]){e.preventDefault();a.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===a.at(-1)){e.preventDefault();a[0]?.focus();}}};
 cancel.focus({preventScroll:true});return {close,ok};
}
export function mobilePrompt(host,count,bytes,onConfirm,unknown=false){return themedPrompt(host,{title:'Usar datos móviles',detail:'Se descargarán '+count+' libro(s) ('+(unknown?'tamaño no informado':bytesLabel(bytes))+'). ¿Continuar?',icon:'mobile',confirmIcon:'drive',confirmLabel:'Descargar con datos móviles',onConfirm});}
export function chooseCollection(host,book,items,onMove){
 const current=book.path||[],key=p=>JSON.stringify(p.map(x=>x.id));let selected=current,create=false,input,parent=current.slice(0,-1);
 // Source paths are immutable; all choices below are local aliases.
 const paths=collectionPaths(items);
 if(current.length&&!paths.some(p=>key(p)===key(current)))paths.unshift(current);
 const unique=[[],...paths];let rows;
 return themedPrompt(host,{title:'Mover a colección',icon:'move',confirmLabel:'Mover libro',onConfirm:async()=>{let target=selected;if(create){const name=input.value.trim().replace(/[\x00-\x1f]/g,' ');if(!name||name.length>80)throw Error('Escribe un nombre de hasta 80 caracteres.');const existing=paths.find(p=>p.length===parent.length+1&&key(p.slice(0,-1))===key(parent)&&p.at(-1).title.toLocaleLowerCase('es')===name.toLocaleLowerCase('es'));target=existing||[...parent,{id:'local:'+crypto.randomUUID(),title:name}];}if(key(target)===key(current))throw Error('Selecciona una colección distinta.');await onMove(target);},build:(body,ok)=>{
 rows=node('div','r495-collection-rows');rows.setAttribute('role','radiogroup');rows.setAttribute('aria-label','Colecciones locales');
 const createRow=node('button','r495-choice');createRow.type='button';createRow.append(actionIcon('folderplus'),node('span','','Nueva colección'));
 input=node('input','r495-new-collection');input.placeholder='Nombre de colección';input.maxLength=80;input.setAttribute('aria-label','Nombre de nueva colección');input.hidden=true;
 function render(){rows.replaceChildren();for(const p of unique){const label=p.length?p.map(a=>a.title).join(' / '):'Sin colección';const same=key(p)===key(current);const b=node('button','r495-choice');b.type='button';b.setAttribute('role','radio');b.setAttribute('aria-checked',String(!create&&key(p)===key(selected)));b.disabled=same&&!create;b.append(actionIcon('folder'),node('span','',label),same?actionIcon('confirm'):node('span','r495-choice-radio'));b.onclick=()=>{selected=p;parent=p;create=false;input.hidden=true;ok.disabled=key(selected)===key(current);render();};rows.append(b);}
 createRow.setAttribute('aria-pressed',String(create));rows.append(createRow,input);}
 createRow.onclick=()=>{create=true;input.hidden=false;ok.disabled=false;render();input.focus();};ok.disabled=true;render();body.append(rows);
 }});
}
