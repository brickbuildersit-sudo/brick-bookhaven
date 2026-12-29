// Diagnostic-only: no app state, action, DOM mutation, credential, text or URI output.
const selector={settings:'#settings',music:'#sheet input[aria-label="Música de fondo"]',updates:'#sheet button[aria-label="Actualizaciones"]',room:'#room',library:'#library',close:'#close'};
const panelName={Ajustes:'settings',Biblioteca:'library',Lectura:'reader',Audiolibro:'reader','PDF original':'reader',Actualizaciones:'updates'};
export function surface(doc){const sheet=doc.querySelector('#sheet');if(!sheet)return 'other';if(sheet.hidden){const decor=doc.querySelector('#decorEditor');if(decor&&!decor.hidden)return 'other';return 'room';}return panelName[doc.querySelector('#sheetTitle')?.textContent]||'other';}
function one(doc,sel){const a=[...doc.querySelectorAll(sel)];return a.length===1?a[0]:null;}
function visible(node){return node&&!node.hidden&&!node.disabled&&!node.closest('[inert],[hidden]')&&node.getClientRects().length>0;}
export function point(doc,win,alias,sequence){
 const vv=win.visualViewport;if(!vv||vv.offsetLeft!==0||vv.offsetTop!==0||vv.scale!==1)return null;
 const current=surface(doc),allowed=({room:['settings','room','library'],settings:['music','updates','close'],library:['close'],reader:['close'],updates:['close']})[current]||[];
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
export function pointerAlias(doc,event){if(!event.isTrusted)return null;const target=event.target;if(!target?.closest)return 'other';for(const [alias,sel] of Object.entries(selector)){const el=one(doc,sel);if(el?.contains(target))return alias;}return target.closest('.app > nav[aria-label="Menú principal"]')?'other_dock':'other';}
export function install(doc=window.document,win=window){let i=0;const log=s=>console.info('BH_G12_JS '+s); doc.addEventListener('pointerdown',e=>{const a=pointerAlias(doc,e);if(a)log('pointer='+a);},true);win.setInterval(()=>{const current=surface(doc);log('surface='+current);for(const alias of Object.keys(selector)){const s=point(doc,win,alias,i);if(s)log(s);}log('frame='+current+' '+i);i=(i+1)%10000;readerWitness(doc,win).then(ok=>{if(ok)log('reader_fixture=visible_exact_excerpt');});},900);}
