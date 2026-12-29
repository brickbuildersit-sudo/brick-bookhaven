import {actionIcon} from './radial-icons.mjs';
import {createProductUpdatePort} from './update-port.mjs';
const bridge=createProductUpdatePort(window);
let state={state:'checking'}, target=null, badge=null, updateReady=false,pending=false,syncing=false,revision=0;
async function command(fn){
 if(!updateReady||pending)return;
 pending=true;render();
 try{await fn();}catch{state={...state,message:'No se confirmó la solicitud. Reintenta desde BookHaven.'};}
 finally{pending=false;render();}
}
async function syncStatus(){
 if(syncing||!bridge)return;
 syncing=true;render();const before=revision;
 try{const value=await bridge.status();if(before===revision)state=value;updateReady=true;}
 catch{if(before===revision){state={state:'error',message:'No se pudo consultar el actualizador seguro. Reintenta.'};updateReady=false;}}
 finally{syncing=false;render();}
 if(updateReady)void command(()=>bridge.check(false));
}
function node(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
const button=(icon,label,fn)=>{const b=node('button',null,'bh-update-button');b.type='button';b.setAttribute('aria-label',label);b.title=label;b.append(actionIcon(icon));b.onclick=fn;return b;};
function renderBadge(){
 if(!badge)return;
 const available=!!state.release&&state.release.versionCode>state.installedCode&&!['incompatible','unlinked'].includes(state.state);
 badge.hidden=!available;badge.setAttribute('aria-label',available?'Actualización disponible':'Notificaciones');
}
function renderRelease(h){
 if(!state.release)return;
 const r=state.release;h.append(node('h3','Versión '+r.versionName),node('p',Math.round(r.bytes/1024/1024)+' MB · mejoras incluidas','bh-about-version'));
 const ul=node('ul');for(const note of r.notes||[])ul.append(node('li',note));h.append(ul);
}
function renderProgress(h){
 if(state.state!=='downloading'||!state.release)return;
 const p=node('progress');p.max=state.release.bytes;p.value=state.downloaded||0;p.setAttribute('aria-label','Descargando actualización');h.append(p,node('small',Math.floor(100*p.value/p.max)+' %'));
}
function renderActions(h,row){
 const add=(icon,label,fn)=>{const wrap=node('div',null,'bh-update-command');const b=button(icon,label,()=>void command(fn));b.disabled=pending;wrap.append(b,node('small',label));row.append(wrap);};
 if(state.state==='unlinked')add('lock','Vincular',()=>bridge.link());
 else if(state.state==='available')add('download','Descargar',()=>bridge.download());
 else if(state.state==='ready')add('download','Instalar',()=>bridge.install());
 else if(state.state==='downloading')add('close','Cancelar',()=>bridge.cancel());
 if(!['checking','downloading','installing','unlinked','ready'].includes(state.state))add('refresh','Buscar',()=>bridge.check(true));
 if(state.state==='checking'||state.state==='installing')h.setAttribute('aria-busy','true');
}
function render(){
 renderBadge();
 if(!target?.isConnected)return;
 target.replaceChildren();
 const h=node('div',null,'bh-update-card'),lead=node('p','Versión instalada: '+(state.installedVersion||'—'),'bh-about-version');h.append(lead);
 h.append(node('p',state.message||'Busca nuevas versiones privadas de BookHaven.'));
 renderRelease(h);renderProgress(h);
 const row=node('div',null,'bh-update-actions');
 if(!bridge){h.append(node('small','Disponible en la aplicación Android.'));target.append(h);return;}
 if(!updateReady){const retry=button('refresh','Reintentar',()=>void syncStatus());retry.disabled=syncing;row.append(retry);}
 else renderActions(h,row);h.append(row);target.append(h);
}
export function mountUpdatePanel(body){target=body;render();}
export function addUpdateSettings(target,onOpen){const b=node('button',null,'bh-about-entry');b.type='button';b.setAttribute('aria-label','Actualizaciones');const t=node('span');t.append(node('strong','Actualizaciones'),node('small','Buscar versiones y ver novedades'));b.append(actionIcon('download'),t,actionIcon('right'));b.onclick=onOpen;target.append(b);}
export function initUpdates(onOpen){
 if(!bridge)return;
 const settings=document.getElementById('settings');if(settings){badge=button('bell','Actualización disponible',onOpen);badge.classList.add('bh-update-badge');badge.hidden=true;settings.before(badge);}
 bridge.subscribe(value=>{revision++;state=value;updateReady=true;render();});
 window.addEventListener('bh-native-resume',()=>{if(updateReady)void command(()=>bridge.check(false));else void syncStatus();});
 render();void syncStatus();
}
