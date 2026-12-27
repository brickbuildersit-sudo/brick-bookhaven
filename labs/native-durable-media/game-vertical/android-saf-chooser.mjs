// Trigger the actual file input; no fabricated File or source data in JavaScript.
export function installChooser(){
 const bar=document.createElement('button');bar.type='button';bar.textContent='Elegir archivo QA';bar.style.cssText='position:fixed;top:130px;left:4px;z-index:99999;display:none';
 bar.addEventListener('click',()=>document.querySelector('#local-book-input')?.click());document.body.append(bar);
 const sync=()=>{const input=document.querySelector('#local-book-input'),sheet=document.querySelector('#sheet');bar.style.display=input&&sheet&&!sheet.hidden?'block':'none';};
 const observer=new MutationObserver(sync);observer.observe(document.body,{childList:true,subtree:true,attributeFilter:['hidden']});sync();window.addEventListener('pagehide',()=>observer.disconnect(),{once:true});
}
