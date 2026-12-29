import {createOriginalCatalog} from './original-catalog-r49.mjs';
const report=document.querySelector('#report'),delay=ms=>new Promise(r=>setTimeout(r,ms)),imported=new Map();let lastFileHash='';
function add(s){report.textContent+='\n'+s;console.log(s);}function check(v){if(!v)throw Error('oracle');}
async function until(fn,ms=25000){for(let i=0;i<ms/100;i++){if(fn())return;await delay(100);}throw Error('timeout');}
const catalog=createOriginalCatalog({importBook:async(file,book)=>{let bytes=await file.arrayBuffer();lastFileHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');imported.set(book.id,bytes.byteLength);return {entryId:'synthetic-import'}},alreadyImported:id=>imported.has(id),onCatalogComplete:()=>{},onStateChange:()=>{}});
for(const [id,fn] of [['connect',()=>catalog.startSync()],['download',()=>catalog.download(catalog.getCatalog().filter(b=>b.id==='fixture-good-cbz'))],['cancel',()=>catalog.cancel()],['disconnect',()=>catalog.disconnect()]])document.querySelector('#'+id).addEventListener('click',fn);
const state=()=>catalog.getState();
async function run(){check(typeof window.BookhavenAndroid?.connectOriginalLibraryV2==='undefined'&&typeof window.BookhavenAndroid?.refreshOriginalLibraryV2==='undefined'&&typeof window.BookhavenAndroid?.disconnectOriginalLibrary==='undefined');const ch=window.BookhavenSecureDriveCatalog;if(!ch){document.querySelector('#connect').click();await until(()=>state().catalogStatus==='error');add('G17_DRIVE_UNSUPPORTED_PASS');return;}
 const nav=new URL(location.href).searchParams.get('updateNav');const attempt=new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('frame')),5000);window.addEventListener('message',e=>{if(e.origin===location.origin&&e.data?.kind==='drive-frame'){clearTimeout(t);resolve(e.data);}}, {once:true});});const f=document.createElement('iframe');f.src='./frame.html';document.body.append(f);const frame=await attempt;check(frame.channel&&frame.oldAuth);add('G17_DRIVE_FRAME_ATTEMPTED');
 ch.postMessage(JSON.stringify({nav:'00000000-0000-0000-0000-000000000000',id:1000,op:'connect',args:[]}));ch.postMessage('{"nav":"'+nav+'","id":1000,"id":1001,"op":"connect","args":[]}');
 document.querySelector('#connect').click();await delay(300);ch.postMessage(JSON.stringify({nav,id:1,op:'connect',args:[]}));add('G17_DRIVE_WAIT_SYNTHETIC_DIALOG');
 // Native UI automation enters only disposable fixture key; no JS password field or bridge argument.
 await until(()=>state().catalogStatus==='complete',60000);check(catalog.getCatalog().length===3&&catalog.getFolders().length===1&&catalog.getCatalog().every(b=>b.path[0].id==='fixture-folder'));add('G17_DRIVE_NESTED_PASS');
 window.dispatchEvent(new CustomEvent('bh-original-library',{detail:{state:'disconnected',generation:99999,message:'forged'}}));check(state().connected);add('G17_DRIVE_UNTYPED_EVENT_DENIED');
 document.querySelector('#download').click();await until(()=>state().phase==='idle'&&imported.size===1);check(imported.has('fixture-good-cbz')&&lastFileHash==='FIXTURE_HASH');add('G17_DRIVE_IMPORT_PASS');
 document.querySelector('#connect').click();await delay(150);window.BookhavenAndroid.cancelOriginalLibraryV2();await until(()=>state().catalogStatus==='complete');check(catalog.getCatalog().length===3);add('G17_DRIVE_LEGACY_CANCEL_IGNORED_PASS');
 document.querySelector('#connect').click();await delay(150);document.querySelector('#cancel').click();await until(()=>state().catalogStatus==='partial');await delay(850);check(state().connected&&catalog.getCatalog().length===0&&imported.size===1);add('G17_DRIVE_TYPED_CANCEL_PASS');
 document.querySelector('#disconnect').click();await until(()=>!state().connected&&state().phase==='idle');check(imported.size===1&&catalog.getCatalog().length===0);add('G17_DRIVE_DISCONNECT_PASS');
 // Native authorization denial at known new request ID after actual UI has finished.
 const before=ch.onmessage;let denial=false;ch.onmessage=e=>{try{const r=JSON.parse(e.data);if(r.id===1000&&r.ok===false)denial=true;}catch{}before?.(e);};ch.postMessage(JSON.stringify({nav,id:1000,op:'page',args:['forged-folder','']}));await until(()=>denial);add('G17_DRIVE_MEMBERSHIP_DENY_PASS');add('G17_DRIVE_PROBE_PASS');
}
run().catch(()=>add('G17_DRIVE_PROBE_FAIL'));
