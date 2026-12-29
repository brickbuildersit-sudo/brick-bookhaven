// Synthetic native host only. The frame oracle cannot advance while hidden.
export function waitForVisibleFrame({document,window,ready,now=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout,budgetMs=15000,pollMs=100}){
 if(!Number.isFinite(budgetMs)||budgetMs<=0||!Number.isFinite(pollMs)||pollMs<=0||typeof ready!=='function')throw new TypeError('Invalid visible frame oracle');
 return new Promise((resolve,reject)=>{
  let timer=null,done=false,remaining=budgetMs,last=now(),visible=!document.hidden;
  const cleanup=()=>{if(timer!==null){cancel(timer);timer=null;}document.removeEventListener('visibilitychange',tick);window.removeEventListener('pagehide',leave);};
  const settle=(error)=>{if(done)return;done=true;cleanup();if(error)reject(error);else resolve();};
  const leave=()=>settle(Error('Native game frame navigation ended'));
  function tick(){
   if(done)return;
   if(timer!==null){cancel(timer);timer=null;}
   const current=now();
   if(!Number.isFinite(last)||!Number.isFinite(current)||current<last){settle(Error('Invalid frame clock'));return;}
   if(visible)remaining-=current-last;
   last=current;visible=!document.hidden;
   if(remaining<=0){settle(Error('Native game frame not ready'));return;}
   if(!visible)return;
   try{if(ready()){settle();return;}}catch(error){settle(error);return;}
   timer=schedule(tick,Math.min(pollMs,remaining));
  }
  document.addEventListener('visibilitychange',tick);window.addEventListener('pagehide',leave,{once:true});tick();
 });
}
