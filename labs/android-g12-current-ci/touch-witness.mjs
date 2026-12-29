// Diagnostic-only: no app state, action, DOM mutation, credential, text or URI output.
const selector={settings:'#settings',music:'#sheet input[aria-label="Música de fondo"]',track:'#sheet select[aria-label="Tema musical"]',updates:'#sheet button[aria-label="Actualizaciones"]',room:'#room',library:'#library',close:'#close'};
const panelName={Ajustes:'settings',Biblioteca:'library',Lectura:'reader',Audiolibro:'reader','PDF original':'reader',Actualizaciones:'updates'};
export function surface(doc){const sheet=doc.querySelector('#sheet');if(!sheet)return 'other';if(sheet.hidden){const decor=doc.querySelector('#decorEditor');if(decor&&!decor.hidden)return 'other';return 'room';}return panelName[doc.querySelector('#sheetTitle')?.textContent]||'other';}
function one(doc,sel){const a=[...doc.querySelectorAll(sel)];return a.length===1?a[0]:null;}
function visible(node){return node&&!node.hidden&&!node.disabled&&!node.closest('[inert],[hidden]')&&node.getClientRects().length>0;}
export function point(doc,win,alias,sequence){
 const vv=win.visualViewport;if(!vv||vv.offsetLeft!==0||vv.offsetTop!==0||vv.scale!==1)return null;
 const current=surface(doc),allowed=({room:['settings','room','library'],settings:['music','track','updates','close'],library:['close'],reader:['close'],updates:['close']})[current]||[];
 if(!allowed.includes(alias))return null;
 const el=one(doc,selector[alias]);if(!visible(el))return null;
 const rect=el.getBoundingClientRect(),vw=Math.floor(vv.width),vh=Math.floor(vv.height),x=Math.round((rect.left+rect.right)/2),y=Math.round((rect.top+rect.bottom)/2);
 const dock=one(doc,'.app > nav[aria-label="Menú principal"]');if(!visible(dock))return null;
 const dt=Math.floor(dock.getBoundingClientRect().top);
 if(!(vw>0&&vw<=2500&&vh>0&&vh<=2500&&x>0&&x<vw&&y>0&&y<vh&&dt>0&&dt<=vh))return null;
 if(rect.left<0||rect.top<0||rect.right>vw||rect.bottom>vh||rect.width<8||rect.height<8)return null;
 if(current!=='room'&&(rect.bottom+4>=dt||y+4>=dt))return null;
 const hit=doc.elementFromPoint(x,y);if(!hit||!el.contains(hit))return null;
 return `touch=${current} ${alias} ${vw} ${vh} ${x} ${y} ${dt} ${sequence%10000}`;
}
const original='The original synthetic book has three short paragraphs. The library keeps the pages in order and the reader can change the display. This test passage contains only ordinary invented English text.';
const heading='G12 synthetic reading fixture';
export async function readerWitness(doc,win){
 if(surface(doc)!=='reader')return false;
 const el=one(doc,'#sheet .rv2-text');if(!visible(el))return false;
 const rect=el.getBoundingClientRect(),style=win.getComputedStyle(el);
 if(rect.width<8||rect.height<8||style.visibility!=='visible'||style.display==='none'||Number(style.opacity)===0)return false;
 const norm=s=>s.replace(/\s+/g,' ').trim();const actual=norm(el.innerText||'');
 // No user text, hash or inferred content output; fixed original test sentence/heading only.
 return actual.includes(heading)&&actual.includes(original);
}
function gestureSafe(node,sheet){return !!node&&sheet.contains(node)&&!node.closest('button,input,select,textarea,label,summary,a,[role="button"],[contenteditable="true"]');}
export function scrollWitness(doc,win,sequence){
 if(surface(doc)!=='settings')return null;
 const vv=win.visualViewport,sheet=one(doc,'#sheet'),dock=one(doc,'.app > nav[aria-label="Menú principal"]');
 if(!vv||vv.offsetLeft!==0||vv.offsetTop!==0||vv.scale!==1||!visible(sheet)||!visible(dock))return null;
 const r=sheet.getBoundingClientRect(),l=Math.ceil(r.left),t=Math.ceil(r.top),rr=Math.floor(r.right),b=Math.floor(r.bottom),vw=Math.floor(vv.width),vh=Math.floor(vv.height),dt=Math.floor(dock.getBoundingClientRect().top),top=Math.round(sheet.scrollTop),max=Math.floor(sheet.scrollHeight-sheet.clientHeight);
 if(!(0<=l&&l<rr&&rr<=vw&&0<=t&&t<b&&b+4<dt&&dt<=vh&&0<=top&&top<max&&max<=9999))return null;
 const y1=b-20,y2=t+Math.max(80,Math.floor((b-t)*.25));if(y1-y2<100)return null;
 // Fixed interior gutter candidates, entire sampled path must hit noninteractive sheet content.
 // No gesture when overlay/controls occupy any sampled point; no DOM scrolling.
 for(const x of [l+6,l+10,rr-6,rr-10]){
  if(x<=l||x>=rr)continue;
  const points=Array.from({length:21},(_,i)=>Math.round(y1+(y2-y1)*i/20));
  if(points.every(y=>gestureSafe(doc.elementFromPoint(x,y),sheet)))return `gesture=settings ${vw} ${vh} ${x} ${y1} ${y2} ${dt} ${l} ${t} ${rr} ${b} ${top} ${max} ${sequence%10000}`;
 }
 return null;
}
export function actualGestureOrigin(doc,event){
 if(!event.isTrusted||surface(doc)!=='settings')return null;
 const x=Math.round(event.clientX),y=Math.round(event.clientY);if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>2500||y>2500)return null;
 const sheet=one(doc,'#sheet'),hit=doc.elementFromPoint(x,y),dock=one(doc,'.app > nav[aria-label="Menú principal"]');
 const path=event.composedPath?.()||[];let state='other';
 if(dock?.contains(hit))state='dock';else if(!sheet?.contains(hit)||!path.includes(sheet))state='outside';else if(!gestureSafe(hit,sheet))state='interactive';else state='sheet';
 return `gesture_origin=${state} ${x} ${y}`;
}
export function pointerAlias(doc,event){if(!event.isTrusted)return null;const target=event.target;if(!target?.closest)return 'other';for(const [alias,sel] of Object.entries(selector)){const el=one(doc,sel);if(el?.contains(target))return alias;}const sheet=one(doc,'#sheet');if(surface(doc)==='settings'&&sheet&&actualGestureOrigin(doc,event)?.startsWith('gesture_origin=sheet '))return 'sheet_scroll';return target.closest('.app > nav[aria-label="Menú principal"]')?'other_dock':'other';}
export function install(doc=window.document,win=window){let i=0;const log=s=>console.info('BH_G12_JS '+s); doc.addEventListener('pointerdown',e=>{const origin=actualGestureOrigin(doc,e);if(origin)log(origin);const a=pointerAlias(doc,e);if(a)log('pointer='+a);},true);win.setInterval(()=>{const current=surface(doc);log('surface='+current);for(const alias of Object.keys(selector)){const s=point(doc,win,alias,i);if(s)log(s);}const gesture=scrollWitness(doc,win,i);if(gesture)log(gesture);if(current==='settings'){const sheet=one(doc,'#sheet');if(sheet&&sheet.scrollTop>=0&&sheet.scrollTop<=9999)log('sheet_scroll='+Math.round(sheet.scrollTop)+' '+i);}log('frame='+current+' '+i);i=(i+1)%10000;readerWitness(doc,win).then(ok=>{if(ok)log('reader_fixture=visible_exact_excerpt');});if(current==='reader'){const host=one(doc,'#sheet .rv2'),mode=one(doc,'#sheet .reader-accessible-toggle');if(host&&mode&&mode.checked&&host.dataset.accessibleControls==='true')log('reader_mode=active');}},900);}
