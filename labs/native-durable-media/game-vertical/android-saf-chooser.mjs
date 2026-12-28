// Native picker passes an opaque capability; no URI to the WebView, no fixture fetch bypass.
import {nativeGameAuthority} from './native-game-composition.mjs';
const localInputs=new WeakMap();
export function registerNativeSelection(input,submit){localInputs.set(input,submit);}
export function installChooser(){
 const bar=document.createElement('button');bar.type='button';bar.textContent='Elegir archivo QA';bar.style.cssText='position:fixed;top:130px;left:4px;z-index:99999;display:none';
 let pending=false;
 bar.addEventListener('click',async()=>{
  if(pending)return;pending=true;bar.disabled=true;
  try{
   const file=await nativeGameAuthority().pickSyntheticFile();if(!file)return;
   const input=document.querySelector('#local-book-input');if(!input)throw Error('Biblioteca cerrada');
   const submit=localInputs.get(input);if(!submit)throw Error('Importador no disponible');submit([file]);
  }catch(error){bar.textContent='Fuente no confirmada';console.info('BH_SAF_CAPABILITY_FAILED '+String(error.message).slice(0,80));}
  finally{pending=false;bar.disabled=false;}
 });document.body.append(bar);
 const sync=()=>{const input=document.querySelector('#local-book-input'),sheet=document.querySelector('#sheet');bar.style.display=input&&sheet&&!sheet.hidden?'block':'none';};
 const observer=new MutationObserver(sync);observer.observe(document.body,{childList:true,subtree:true,attributeFilter:['hidden']});sync();window.addEventListener('pagehide',()=>observer.disconnect(),{once:true});
}
