// Stage-only diagnostic injection via exact private CDP. No product bridge/storage/network calls.
const MODES=new Set(['cold_open','warm_open','transition']);
const FORMATS=new Set(['pdf','txt']);
function require(ok,msg){if(!ok)throw Error(msg)}
export function validateSpec(spec){
 require(spec&&Object.keys(spec).sort().join(',')==='expected,format,mode,timeoutMs','Unknown timing fields');
 require(MODES.has(spec.mode)&&FORMATS.has(spec.format)&&Number.isFinite(spec.timeoutMs)&&spec.timeoutMs>=1000&&spec.timeoutMs<=60000,'Bounded timing spec');
 if(spec.format==='pdf')require(/^pdf:[12]$/.test(spec.expected),'Exact PDF synthetic page target');else require(/^txt:[A-Za-z0-9_-]{1,60}:[0-9]{1,6}$/.test(spec.expected),'Exact TXT synthetic block/offset target');
 return Object.freeze({...spec});
}
export function makeTracker(spec,initial){
 spec=validateSpec(spec);let actionMs=null,frame1Ms=null,key=null,result=null;
 return Object.freeze({
  start(t,match){if(result||actionMs!==null||!match||!Number.isFinite(t))return false;actionMs=t;return true;},
  frame(t,witness){if(actionMs===null||result)return result;if(!Number.isFinite(t)||t<actionMs)throw Error('Invalid monotonic clock');
   if(t-actionMs>=spec.timeoutMs){result={status:'TIMEOUT',failureCode:'PAGE_TIMEOUT',actionMs,frame1Ms:null,frame2Ms:null};return result;}
   const valid=witness&&witness.target===spec.expected&&witness.ready===true&&witness.generation!==initial.generation&&witness.key!==initial.key;
   if(!valid){frame1Ms=null;key=null;return null;}
   if(frame1Ms===null||key!==witness.key){frame1Ms=t;key=witness.key;return null;}
   if(t<=frame1Ms)return null;
   result={status:'PASS',failureCode:null,actionMs,frame1Ms,frame2Ms:t,consecutiveRaf:true,observed:witness.target,rendering:false,key};return result;
  },
  abort(code='NONINTERFERENCE_ABORT'){if(!result)result={status:'FAIL',failureCode:code,actionMs,frame1Ms:null,frame2Ms:null};return result;},
  result:()=>result
 });
}
export function installTiming(win=window){
 const doc=win.document;if(win.__BH_G14_TIMING)throw Error('Timing installed already');
 let generation=0;const gens=new WeakMap();const getGen=n=>{if(!gens.has(n))gens.set(n,++generation);return gens.get(n)};
 function visible(n){if(!n||n.hidden||!n.isConnected)return false;const r=n.getBoundingClientRect(),c=win.getComputedStyle(n);return r.width>0&&r.height>0&&r.bottom>0&&r.right>0&&r.top<win.innerHeight&&r.left<win.innerWidth&&c.display!=='none'&&c.visibility!=='hidden'&&Number(c.opacity)>0;}
 function one(nodes){const x=[...nodes].filter(visible);return x.length===1?x[0]:null;}
 function observe(format){
  if(format==='pdf'){
   const root=one(doc.querySelectorAll('section.cr2'));if(!root||root.dataset.rendering!=='false'||root.dataset.turning==='true')return null;
   const status=root.querySelector('.cr2-status')?.textContent?.trim()||'', match=/^Página ([12])\s*\/\s*2$/.exec(status);if(!match)return null;
   const n=Number(match[1]),body=root.querySelector('.cr2-body');if(!visible(body))return null;
   const wraps=[...body.querySelectorAll('.cr2-page')].filter(x=>x.dataset.index===String(n-1)&&visible(x));if(wraps.length!==1)return null;
   const canvas=one(wraps[0].querySelectorAll('canvas'));if(!canvas||canvas.width<1||canvas.height<1||canvas.getAttribute('aria-label')!=='Página '+n)return null;
   const g=getGen(canvas);return {target:'pdf:'+n,ready:true,generation:g,key:'pdf:'+n+':'+g};
  }
  const root=one(doc.querySelectorAll('section.rv2'));if(!root)return null;
  const body=one(root.querySelectorAll('.rv2-text:not(.rv2-curl-text)'));if(!body)return null;
  const active=root.dataset.block;if(!active||!/^[A-Za-z0-9_-]{1,60}$/.test(active))return null;
  const matching=[...body.querySelectorAll('.rv2-block[data-block][data-start]')].filter(x=>x.dataset.block===active&&visible(x));if(matching.length!==1)return null;
  const block=matching[0];if(!/^\d{1,6}$/.test(block.dataset.start||'')||!block.textContent?.trim())return null;
  // Actual current body block, not any curl clone. Refuse hidden magic text/overlay.
  if(block.dataset.magic==='future'||root.querySelector('.rv2-overlay:not([hidden])')||body.closest('[aria-hidden="true"]'))return null;
  const g=getGen(block),target='txt:'+active+':'+block.dataset.start;return {target,ready:true,generation:g,key:target+':'+g};
 }
 let current=null,raf=0,spec=null,handler=null,armedAt=null,promise=null,resolve=null;
 function cleanup(){if(current?.result()&&resolve){resolve(current.result());resolve=null;}if(handler){doc.removeEventListener('click',handler,true);doc.removeEventListener('pointerup',handler,true);handler=null;}if(raf){win.cancelAnimationFrame(raf);raf=0;}}
 function listen(event){if(!spec||!event.isTrusted)return false;const target=event.target?.closest?.('button,[role="button"]');
  if(spec.mode!=='transition')return event.type==='click'&&target?.getAttribute('aria-label')==='Leer';
  if(spec.format==='pdf')return event.type==='click'&&['Página anterior','Página siguiente'].includes(target?.getAttribute('aria-label'));
  return event.type==='pointerup'&&!!event.target?.closest?.('.rv2-text:not(.rv2-curl-text)');
 }
 const api=Object.freeze({
  arm(input){cleanup();spec=validateSpec(input);const initial=observe(spec.format)||{generation:0,key:null};const visibleReader=one(doc.querySelectorAll(spec.format==='pdf'?'section.cr2':'section.rv2'));require(spec.mode==='transition'?initial.target&&initial.target!==spec.expected:!visibleReader,'Incorrect pre-action reader state');current=makeTracker(spec,initial);promise=new Promise(r=>{resolve=r});armedAt=win.performance.now();
   handler=e=>{if(listen(e)&&current.start(win.performance.now(),true)){doc.removeEventListener('click',handler,true);doc.removeEventListener('pointerup',handler,true);handler=null;}};
   doc.addEventListener('click',handler,true);doc.addEventListener('pointerup',handler,true);
   const loop=()=>{const t=win.performance.now();if(handler&&t-armedAt>=spec.timeoutMs){current.abort('INPUT_NOT_OBSERVED');cleanup();return;}const result=current.frame(t,handler?null:observe(spec.format));if(result){cleanup();return;}raf=win.requestAnimationFrame(loop);};raf=win.requestAnimationFrame(loop);
   return {armed:true,initial:initial.target||null};
  },
  result(){const r=current?.result();return r?{...r}:null;},
  awaitResult(){require(promise,'No armed sample');return promise;},
  abort(){const r=current?.abort();cleanup();return r;}
 });
 Object.defineProperty(win,'__BH_G14_TIMING',{value:api,configurable:false,writable:false});return api;
}
