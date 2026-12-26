import {progressKey,progressPresentation} from './library-progress-model.mjs';
export {progressKey,progressPresentation} from './library-progress-model.mjs';
/** Own the progress strip DOM and timeout. Domain operations arrive as commands. */
export function mountImportProgress({nodes,getDriveState,getState,history,icon,command,clock=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}){
 const {badge,strip,sourceIcon,status,bar,percent,sub,controls}=nodes;
 let timer=0,source='',signature='',destroyed=false;
 function render(){
  if(destroyed)return;
  const d=getDriveState(),s=getState();
  badge.hidden=!d.connected;badge.textContent='';
  if(d.connected){badge.append(icon('drive'));badge.title=d.version===1?'Drive conectado · solo PDF':'Drive conectado';badge.setAttribute('aria-label',badge.title);}
  const key=progressKey(s);
  if(key!==history.key){history.key=key;history.at=clock();clearTimer(timer);timer=0;}
  const model=progressPresentation(s,clock()-history.at);
  strip.hidden=model.hidden;strip.dataset.complete=String(model.complete);
  if(model.timeout&&!timer)timer=setTimer(()=>{timer=0;render();},model.timeout);
  if(source!==model.icon){source=model.icon;sourceIcon.replaceChildren(icon(source));}
  status.textContent=model.label;
  bar.max=model.maximum;
  if(model.value===null)bar.removeAttribute('value');else bar.value=model.value;
  percent.textContent=model.percent;bar.hidden=model.complete;
  sub.textContent=model.detail;sub.title=model.detail;
  if(signature!==model.controlSignature){
   signature=model.controlSignature;controls.replaceChildren();
   for(const action of model.controls){
    const node=document.createElement('button');node.className='library-sync-icon';node.type='button';
    node.setAttribute('aria-label',action.label);node.title=action.label;node.disabled=!!action.disabled;
    node.append(icon(action.icon));node.onclick=()=>command(s.source,action.id);controls.append(node);
   }
  }
 }
 return {render,destroy(){destroyed=true;clearTimer(timer);timer=0;}};
}
