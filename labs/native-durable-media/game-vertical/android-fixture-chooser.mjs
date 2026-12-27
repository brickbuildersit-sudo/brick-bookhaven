// Explicit LAB interaction: actual library file input + change handler, never a hidden importer bypass.
export function installChooser(){
 const bar=document.createElement('div');bar.setAttribute('aria-label','Fuentes sintéticas de laboratorio');
 bar.style.cssText='position:fixed;top:104px;left:4px;z-index:99999;background:#38265a;color:white;display:none;gap:4px';
 const status=document.createElement('span');status.setAttribute('role','status');status.textContent='LAB listo';bar.append(status);
 let pending=false;
 for(const [name,label] of [['new.txt','TXT sintético'],['new.pdf','PDF sintético']]){
  const button=document.createElement('button');button.textContent=label;button.type='button';bar.append(button);
  button.addEventListener('click',async()=>{
   if(pending)return;pending=true;
   try{
    const input=document.querySelector('#local-book-input');
    if(!input)throw Error('Abre primero la biblioteca');
    const r=await fetch('/fixtures/'+name,{cache:'no-store'});if(!r.ok)throw Error('Fuente no disponible');
    const bytes=await r.arrayBuffer();if(!bytes.byteLength||bytes.byteLength>4*1024*1024)throw Error('Tamaño de prueba inválido');
    const transfer=new DataTransfer();transfer.items.add(new File([bytes],name,{type:name.endsWith('.pdf')?'application/pdf':'text/plain'}));
    input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));status.textContent='Fuente entregada al importador';
   }catch(error){status.textContent=String(error.message).slice(0,100);}
   finally{pending=false;}
  });
 }
 document.body.append(bar);
 const sync=()=>{const input=document.querySelector('#local-book-input'),sheet=document.querySelector('#sheet');bar.style.display=input&&sheet&&!sheet.hidden?'flex':'none';};
 const observer=new MutationObserver(sync);observer.observe(document.body,{childList:true,subtree:true,attributeFilter:['hidden']});sync();
 window.addEventListener('pagehide',()=>observer.disconnect(),{once:true});
}