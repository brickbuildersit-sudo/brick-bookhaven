// Disposable CI only: actual WebView visibility test, no production behavior.
// Force the predicate false until a real hidden transition; this is a test gate, not a product change.
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
const root=resolve(process.argv[2]),proto=join(root,'assets/prototype'),java=join(root,'src/org/brick/bookhaven/r13');
function change(path,old,next){let s=readFileSync(path,'utf8');if(s.split(old).length!==2)throw Error('Exact visibility stage anchor: '+old.slice(0,60));writeFileSync(path,s.replace(old,next));}
const p=join(proto,'native-game-composition.mjs');
change(p,`function readyFrame(){
 return waitForVisibleFrame({document,window,ready:()=>{
  const canvas=document.querySelector('canvas'),rect=canvas?.getBoundingClientRect();
  return Boolean(window.bookhavenQA?.ready&&window.bookhavenQA.snapshot().frames>1&&rect?.width>0&&rect.height>0);
 }});
}`,`function readyFrame(){
 const key='bh-ci-visible-frame-negative-confirmed-v1',mode=localStorage.getItem(key)==='yes'?'hidden':'negative';
 let observedHidden=false;const started=performance.now();
 const log=(event)=>console.info('BH_UI_TRACE FRAME_QA '+event+' '+mode+' '+Math.round(performance.now()-started));
 const visibility=()=>{if(document.hidden)observedHidden=true;log(document.hidden?'HIDDEN':'VISIBLE');};
 document.addEventListener('visibilitychange',visibility);log(document.hidden?'WAIT_HIDDEN':'WAIT_VISIBLE');
 return waitForVisibleFrame({document,window,ready:()=>{
  const canvas=document.querySelector('canvas'),rect=canvas?.getBoundingClientRect();
  return Boolean(mode==='hidden'&&observedHidden&&window.bookhavenQA?.ready&&window.bookhavenQA.snapshot().frames>1&&rect?.width>0&&rect.height>0);
 }}).then(()=>{log('READY');},error=>{
  if(mode==='negative'&&!observedHidden&&error.message==='Native game frame not ready'){localStorage.setItem(key,'yes');log('EXPECTED_FAIL');}
  else log('UNEXPECTED_FAIL');
  throw error;
 }).finally(()=>document.removeEventListener('visibilitychange',visibility));
}`);
change(join(java,'NativeGameLabActivity.java'),'JS_SEND|JS_SETTLE|JS_LATE|RASTER','JS_SEND|JS_SETTLE|JS_LATE|RASTER|FRAME_QA');
console.log('PASS LAB57 visibility QA predicate stage only; no bridge/timeout/oracle relaxation');
