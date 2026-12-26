import {bookIdentity} from './book-identity.mjs';
import {readReaderRecord,storeReaderRecord,TEXT_READER_KEY} from './reader-records.mjs';
export {bookIdentity} from './book-identity.mjs';
import {emitSound} from './sound-mixer.mjs';
import {actionIcon} from './radial-icons.mjs';
import {visibleBlocks,searchDocument,sentenceSegments,locate} from './reader-document.mjs';
import {createNarrator} from './reader-narrator.mjs';
import {autoBookLanguage,pickLocalVoices,localVoiceInventory,languageLabel,normalizeLanguageTag,voiceLocale} from './voice-policy.mjs';
import {makePageTurn} from './reader-page-turn.mjs';
import {makeHint} from './context-hints.mjs';
import {applyAudioInk} from './reader-ink.mjs';
const OPT='bookhaven.reader.options.v2';
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key)||'null')??fallback;}catch{return fallback;}}
function write(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const el=(tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!=null)x.textContent=text;return x;};
function ico(icon,label,fn){const b=el('button','rv2-icon');b.type='button';b.setAttribute('aria-label',label);b.title=label;b.append(actionIcon(icon));b.onclick=e=>{e.stopPropagation();fn(e);};return b;}
function txtIcon(text,label,fn){const b=ico('info',label,fn);b.replaceChildren(el('span',null,text));return b;}
export function readAnchor(book){return readReaderRecord(localStorage,TEXT_READER_KEY,book)?.anchor||null;}
export function mountReaderV2(target,book,doc,{audio=false,onAnchor=()=>{},onClose=()=>{},onPdf=null,sourceMeta=null,initialAnchor=null,onBoundary=null,getBoundaryPage=null,onJumpSource=null,onSearch=null,autoplay=false,initialChrome}={}){
 const id=bookIdentity(book),record=readReaderRecord(localStorage,TEXT_READER_KEY,book)||{marks:[],notes:[],anchor:null},prefs={theme:'sepia',size:19,spacing:1.56,margin:20,brightness:1,motion:true,rate:1,notes:false,follow:true,enchanted:false,audioEnchanted:true,...read(OPT,{})};
 const voiceLanguage=()=>autoBookLanguage({doc,book,sourceMeta,override:record.languageOverride});
 const fixedSource=!!sourceMeta;if(fixedSource&&!sourceMeta.hasText)audio=false;const blocks=visibleBlocks(doc),segments=sentenceSegments(doc,{notes:true}),byBlock=new Map();const inkOrder=new Map(doc.blocks.map((b,i)=>[b.id,i]));for(const segment of segments){if(!byBlock.has(segment.block))byBlock.set(segment.block,[]);byBlock.get(segment.block).push(segment);}
 let pos=initialAnchor&&blocks.some(b=>b.id===initialAnchor.block)?{...initialAnchor}:record.anchor&&blocks.some(b=>b.id===record.anchor.block)?{...record.anchor}:{block:blocks[0]?.id,offset:0},next=null,history=[],dead=false,chrome=initialChrome??audio,pane='',selected=null,spoken=null,narrator=null,drawEpoch=0,sleepTimer=0,curl=null,magicIndex=record.magic?.page?.block===pos.block&&record.magic?.page?.offset===pos.offset?Math.max(0,Number(record.magic.index)||0):0;
 const host=el('section','rv2');host.setAttribute('aria-label','Lector de '+book.title);
 host.dataset.theme=prefs.theme;host.dataset.chrome=String(chrome);host.dataset.sourcePage=String(fixedSource);host.dataset.enchanted=String(prefs.enchanted);
 const top=el('header','rv2-top'),page=el('article','rv2-page'),body=el('div','rv2-text'),foot=el('footer','rv2-foot'),bottom=el('div','rv2-bottom'),overlay=el('section','rv2-overlay'),status=el('p','rv2-status');status.setAttribute('aria-live','polite');
 const readingHint=makeHint('reader-gestures','Toca el centro para mostrar los controles; desliza de lado para pasar página.');
 readingHint.node.classList.add('rv2-gesture-hint');page.append(body,foot);
 host.append(top,readingHint.node,page,bottom,overlay,status);if(fixedSource){body.tabIndex=0;body.setAttribute('aria-label','Texto completo de la página '+sourceMeta.page);}target.append(host);overlay.hidden=true;
 const setChrome=value=>{chrome=value;host.dataset.chrome=String(value);if(fixedSource&&spoken&&prefs.follow&&['playing','waiting','starting'].includes(narrator?.phase))requestAnimationFrame(()=>{if(!dead)followSpoken();});};
 function followSpoken(){const n=body.querySelector('.rv2-speaking');if(!n)return;const rect=n.getBoundingClientRect(),view=body.getBoundingClientRect();if(rect.top<view.top+12||rect.bottom>view.bottom-12)body.scrollTop+=rect.top-view.top-Math.min(80,view.height*.22);}
 function scrollAnchor(anchor){if(!fixedSource||!anchor?.block)return;const block=[...body.querySelectorAll('[data-block]')].find(n=>n.dataset.block===anchor.block);if(!block)return;const span=[...block.querySelectorAll('span[data-start]')].find(n=>Number(n.dataset.end)>Number(anchor.offset||0))||block;body.scrollTop+=span.getBoundingClientRect().top-body.getBoundingClientRect().top;}

 let searchAbort=null;const paneButtons=new Map();
 const setPane=value=>{searchAbort?.abort();pane=pane===value?'':value;overlay.hidden=!pane;for(const [name,b] of paneButtons)b.setAttribute('aria-pressed',String(name===pane));if(pane){narrator?.pause();setChrome(true);buildPane();}};
 const store=()=>storeReaderRecord(localStorage,TEXT_READER_KEY,book,record);
 function save(anchor){record.anchor={...anchor};store();onAnchor(anchor);}
 function savePrefs(){write(OPT,prefs);apply();render();}
 const apply=()=>{host.dataset.enchanted=String(prefs.enchanted);host.dataset.theme=prefs.theme;host.style.setProperty('--rv2-size',prefs.size+'px');host.style.setProperty('--rv2-space',String(prefs.spacing));host.style.setProperty('--rv2-margin',prefs.margin+'px');host.style.setProperty('--rv2-brightness',String(prefs.brightness));};
 const paneButton=(key,b)=>{paneButtons.set(key,b);b.setAttribute('aria-pressed','false');return b;};
 const audioButton=ico('audio','Audiolibro',()=>setAudio(!audio));audioButton.dataset.audioState='ready';
 function setAudio(value){audio=!!value;setChrome(true);audioButton.setAttribute('aria-pressed',String(audio));if(!audio){narrator?.pause();spoken=null;}bottom.hidden=!audio;if(fixedSource&&!audio)render();else updateMagic();}
 audioButton.setAttribute('aria-pressed',String(audio));
 top.append(ico('left','Cerrar libro',onClose),paneButton('index',ico('catalog','Índice',()=>setPane('index'))),paneButton('search',ico('search','Buscar texto',()=>setPane('search'))),paneButton('marks',ico('bookmark','Mis marcadores',()=>setPane('marks'))),paneButton('settings',txtIcon('Aa','Ajustes de lectura',()=>setPane('settings'))),audioButton);
 if(fixedSource&&!sourceMeta.hasText){audioButton.disabled=true;audioButton.dataset.audioState='needs-ocr';audioButton.setAttribute('aria-label','Página sin texto narrable');}if(onPdf)top.append(ico('page','Ver página original del PDF',onPdf));
 function setStatus(s){status.textContent=s||'';}
 function blockNode(b,start,end){
  const n=el(b.kind==='heading'?'h2':b.kind==='note'||b.kind==='annotation'?'aside':'p','rv2-block rv2-'+b.kind);
  n.dataset.block=b.id;n.dataset.start=String(start);
  // Sentence and annotation segmentation without HTML injection.
  const ranges=(record.notes||[]).filter(x=>x.block===b.id),cuts=new Set([start,end]);
  for(const s of byBlock.get(b.id)||[]){if(s.block===b.id){if(s.start>start&&s.start<end)cuts.add(s.start);if(s.end>start&&s.end<end)cuts.add(s.end);}}
  for(const r of ranges){if(r.start>start&&r.start<end)cuts.add(r.start);if(r.end>start&&r.end<end)cuts.add(r.end);}
  const keys=[...cuts].sort((a,b)=>a-b);
  for(let i=0;i<keys.length-1;i++){const a=keys[i],z=keys[i+1],span=el('span',null,b.text.slice(a,z));span.dataset.start=String(a);span.dataset.end=String(z);
   if(ranges.some(r=>r.start<z&&r.end>a))span.classList.add('rv2-highlight');
   if(spoken?.block===b.id&&spoken.start<z&&spoken.end>a)span.classList.add('rv2-speaking');
   n.append(span);}
  return n;
 }
 function fit(){
  if(fixedSource){
   const scroll=body.scrollTop;body.replaceChildren();next=null;
   for(const b of doc.blocks)if(b.text){const n=blockNode(b,0,b.text.length);if(b.kind==='page-number'&&b.text.trim()===String(sourceMeta.page))n.hidden=true;body.append(n);}
   if(!sourceMeta.hasText){const notice=el('p','rv2-no-text','Esta página no tiene texto narrable. Puedes verla en el PDF original.');body.append(notice);}
   body.scrollTop=scroll;foot.textContent='Pág. '+sourceMeta.page+' / '+sourceMeta.total+' (original)';host.dataset.progress=String(Math.floor(sourceMeta.page/sourceMeta.total*100));host.dataset.block=pos.block||'';return;
  }
  body.replaceChildren();next=null;let i=blocks.findIndex(b=>b.id===pos.block);if(i<0)i=0;
  const available=Math.max(80,body.clientHeight);
  for(let count=0;i<blocks.length&&count<90;i++,count++){
   const b=blocks[i],offset=blocks[i].id===pos.block?clamp(pos.offset||0,0,b.text.length):0;
   if(offset>=b.text.length)continue;
   const n=blockNode(b,offset,b.text.length);body.append(n);
   if(body.scrollHeight<=available+1)continue;
   n.remove();let lo=offset+1,hi=b.text.length,best=offset;
   while(lo<=hi){const mid=(lo+hi)>>1,tmp=blockNode(b,offset,mid);body.append(tmp);const ok=body.scrollHeight<=available+1;tmp.remove();if(ok){best=mid;lo=mid+1;}else hi=mid-1;}
   if(best>offset){const word=b.text.lastIndexOf(' ',best);if(word>offset)best=word+1;body.append(blockNode(b,offset,best));}
   else if(body.childElementCount===0){best=Math.min(b.text.length,offset+1);body.append(blockNode(b,offset,best));}
   next=best<b.text.length?{block:b.id,offset:best}:blocks[i+1]?{block:blocks[i+1].id,offset:0}:null;break;
  }
  const b=locate(doc,pos),fraction=((b?.offset||0)+(pos.offset||0))/Math.max(1,doc.length),percent=Math.min(100,Math.max(0,Math.round((sourceMeta?(sourceMeta.page-1+fraction)/sourceMeta.total:fraction)*100)));
  foot.textContent=book.title+' · '+(sourceMeta?'Pág. '+sourceMeta.page+' / '+sourceMeta.total+' (original) · ':b?.sourcePage?'Pág. '+b.sourcePage+' (original) · ':'')+percent+' %';
  host.dataset.progress=String(percent);host.dataset.block=pos.block||'';
 }
 function updateMagic(){
  const nodes=[...body.children],activeInk=Boolean(audio&&spoken&&prefs.audioEnchanted);
  host.dataset.audioInk=String(activeInk);
  applyAudioInk(nodes,activeInk?spoken:null,inkOrder,byBlock,{notes:prefs.notes});
  if(audio||fixedSource||!prefs.enchanted){for(const n of nodes)delete n.dataset.magic;return;}
  const index=clamp(magicIndex,0,Math.max(0,nodes.length-1));
  nodes.forEach((n,i)=>{const state=i<index?'past':i>index?'future':'current';if(n.dataset.magic!==state)n.dataset.magic=state;});
 }
 function render(){if(dead||curl)return;drawEpoch++;fit();updateMagic();}
 // The PDF turn is visual only: the current semantic document, original
 // page number and scroll remain unchanged until StPageFlip commits.
 function sourceSnapshot(part=null){
  const clone=page.cloneNode(true),text=clone.querySelector('.rv2-text'),footer=clone.querySelector('.rv2-foot');
  if(part){
   text.replaceChildren();
   for(const b of part.blocks)if(b.text){const n=blockNode(b,0,b.text.length);n.classList.remove('rv2-speaking');for(const span of n.querySelectorAll('.rv2-speaking'))span.classList.remove('rv2-speaking');if(b.kind==='page-number'&&b.text.trim()===String(part.sourcePage))n.hidden=true;text.append(n);}
   if(!visibleBlocks(part).some(b=>['heading','paragraph','note'].includes(b.kind)&&b.text.trim()))text.append(el('p','rv2-no-text','Esta página no tiene texto narrable. Puedes verla en el PDF original.'));
   footer.textContent='Pág. '+part.sourcePage+' / '+sourceMeta.total+' (original)';
  }
  // DOM clones do not retain scrollTop. A clipped, translated inner snapshot
  // carries the visible position through any temporary clones StPageFlip makes.
  const inner=el('div','rv2-curl-content');while(text.firstChild)inner.append(text.firstChild);text.append(inner);
  inner.style.transform='translateY(-'+(part?0:body.scrollTop)+'px)';text.classList.add('rv2-curl-text');text.removeAttribute('tabindex');text.removeAttribute('aria-label');
  return clone;
 }
 function canSourceTurn(dir){return fixedSource&&getBoundaryPage&&sourceMeta.page+dir>=1&&sourceMeta.page+dir<=sourceMeta.total;}
 function startSourceCurl(direction,opts={audio,autoplay:false,chrome}){
  if(!canSourceTurn(direction)||curl||pane||dead||!prefs.motion||matchMedia('(prefers-reduced-motion: reduce)').matches)return null;
  const wasPlaying=['playing','waiting','starting'].includes(narrator?.phase);if(wasPlaying)narrator.pause();
  let effect=null,settled=false,released=null,latestDrag=null,part=null;
  const source=page.getBoundingClientRect(),oldPage=sourceSnapshot();
  const finish=commit=>{
   if(settled)return;settled=true;curl=null;if(dead)return;
   if(commit&&part){readingHint.dismiss();onBoundary(direction,{...opts,sourceDoc:part});return;}
   render();if(wasPlaying)narrator?.play();
  };
  const proxy={
   drag(x0,y0,x,y){if(settled||released)return;const edge=direction>0?source.right-3:source.left+3;latestDrag=[edge,y0,edge+x-x0,y];effect?.drag(...latestDrag);},
   release(x,y,commit){if(settled||released)return;released={x,y,commit};if(!effect&&!commit){finish(false);return;}effect?.release(x,y,commit);},
   cancel(){if(settled)return;if(effect)effect.cancel();else finish(false);}
  };
  curl=proxy;
  Promise.resolve(getBoundaryPage(direction)).then(value=>{
   if(settled||dead)return;part=value;
   if(!part||part.sourcePage!==sourceMeta.page+direction){finish(false);return;}
   effect=makePageTurn(host,page,oldPage,sourceSnapshot(part),direction,commit=>finish(Boolean(commit&&released?.commit)));
   if(!effect){if(released?.commit){emitSound('reader:page');finish(true);}else finish(false);return;}
   if(latestDrag&&!released)effect.drag(...latestDrag);
   if(released)effect.release(released.x,released.y,released.commit);
  }).catch(()=>finish(false));
  return proxy;
 }
 function candidate(direction){if(fixedSource)return null;if(direction>0)return next;return history.at(-1)||(()=>{const i=blocks.findIndex(b=>b.id===pos.block);return pos.offset>0?{block:pos.block,offset:0}:i>0?{block:blocks[i-1].id,offset:0}:null;})();}
 function commitTurn(direction,anchor){readingHint.dismiss();if(direction<0&&history.length)history.pop();magicIndex=0;spoken=null;jump(anchor,{remember:direction>0,syncAudio:true});}
 function startCurl(direction){if(fixedSource)return startSourceCurl(direction);const anchor=candidate(direction);if(!anchor||curl||pane||dead||!prefs.motion||matchMedia('(prefers-reduced-motion: reduce)').matches)return null;
  narrator?.pause();const oldPage=page.cloneNode(true),oldPos=pos,oldMagic=magicIndex;pos={...anchor};magicIndex=0;fit();updateMagic();const newPage=page.cloneNode(true);pos=oldPos;magicIndex=oldMagic;fit();updateMagic();
  curl=makePageTurn(host,page,oldPage,newPage,direction,commit=>{curl=null;if(dead)return;if(commit)commitTurn(direction,anchor);else render();});return curl;
 }
 function jump(anchor,{remember=true,animate='',syncAudio=remember}={}){if(!anchor?.block)return;if(remember){history.push({...pos});magicIndex=0;}pos={...anchor};save(pos);if(syncAudio&&narrator){spoken=null;const queue=sentenceSegments(doc,{notes:prefs.notes});const i=queue.findIndex(s=>s.block===anchor.block&&s.end>anchor.offset);if(i>=0){record.audio={block:queue[i].block,offset:queue[i].start};narrator.seek(i);}}render(animate);if(fixedSource)scrollAnchor(pos);}
 function turn(direction){if(pane||dead||curl)return;readingHint.dismiss();if(fixedSource){if(!canSourceTurn(direction))return;const effect=startSourceCurl(direction);if(effect){effect.release(0,0,true);return;}narrator?.pause();emitSound('reader:page');onBoundary(direction,{audio,autoplay:false,chrome});return;}const anchor=candidate(direction);if(!anchor){if(onBoundary){narrator?.pause();onBoundary(direction,{audio,autoplay:false});}return;}narrator?.pause();const effect=startCurl(direction);if(effect){effect.release(0,0,true);return;}emitSound('reader:page');commitTurn(direction,anchor);}
 function magicAdvance(direction){if(fixedSource){turn(direction);return;}const count=body.childElementCount;if(prefs.enchanted&&!audio&&magicIndex+direction>=0&&magicIndex+direction<count){magicIndex+=direction;record.magic={page:{...pos},index:magicIndex};store();updateMagic();return;}turn(direction);}
 function item(label,fn,sub=''){const b=el('button','rv2-row');b.type='button';b.append(el('span',null,label));if(sub)b.append(el('small',null,sub));b.onclick=fn;return b;}
 function range(label,min,max,step,value,fn){const l=el('label','rv2-range');l.append(el('span',null,label));const r=el('input');r.type='range';r.min=min;r.max=max;r.step=step;r.value=value;r.setAttribute('aria-label',label);r.oninput=()=>fn(Number(r.value));l.append(r);return l;}
 function buildPane(){
  overlay.replaceChildren();const title=el('div','rv2-pane-head');title.append(el('strong',null,({index:'Índice',search:'Buscar',marks:'Mis marcas',settings:'Ajustes',note:'Anotación'})[pane]||''),ico('close','Ocultar panel',()=>setPane(pane)));overlay.append(title);
  const go=a=>{setPane(pane);const source=Number(String(a.block||'').match(/^p(\d+)-b/)?.[1]);if(sourceMeta&&source&&source!==sourceMeta.page&&onJumpSource)onJumpSource(source,{anchor:a,audio});else jump(a);};
  if(pane==='index'){if(sourceMeta&&onJumpSource){const page=el('input','rv2-query');page.type='number';page.min=1;page.max=sourceMeta.total;page.value=sourceMeta.page;page.setAttribute('aria-label','Ir a página original');const jumpPage=ico('right','Ir a página original',()=>{setPane(pane);onJumpSource(Math.max(1,Math.min(sourceMeta.total,Number(page.value)||1)),{audio});});overlay.append(el('p',null,'Página original de '+sourceMeta.total),page,jumpPage);if(sourceMeta.emptyPages)overlay.append(el('small',null,sourceMeta.emptyPages+' páginas sin texto extraíble. Para leerlas usa el PDF original.'));}const rows=doc.chapters.length?doc.chapters:blocks.filter((b,i)=>i===0||b.sourcePage&&b.sourcePage!==blocks[i-1]?.sourcePage).map(b=>({id:b.id,title:b.sourcePage?'Página '+b.sourcePage:'Comienzo'}));for(const ch of rows)overlay.append(item(ch.title,()=>go({block:ch.id,offset:0})));}
  if(pane==='search'){const q=el('input','rv2-query');q.type='search';q.placeholder='Buscar en el libro';q.setAttribute('aria-label','Buscar en el libro');const results=el('div');q.oninput=async()=>{searchAbort?.abort();const ac=new AbortController();searchAbort=ac;const query=q.value;results.replaceChildren();if(!query.trim())return;if(onSearch)results.append(el('p',null,'Buscando en el documento…'));try{const matches=onSearch?await onSearch(query,{signal:ac.signal}):searchDocument(doc,query);if(ac.signal.aborted||pane!=='search')return;results.replaceChildren();for(const x of matches)results.append(item(x.snippet,()=>go({block:x.block,offset:x.start}),x.sourcePage?'Pág. '+x.sourcePage:''));if(!results.childElementCount)results.append(el('p',null,'Sin resultados'));}catch{if(!ac.signal.aborted)results.replaceChildren(el('p',null,'No se pudo buscar en todas las páginas.'));}};overlay.append(q,results);q.focus();}
  if(pane==='marks'){overlay.append(ico('confirm','Guardar marcador aquí',()=>{record.marks ||= [];if(!record.marks.some(x=>x.block===pos.block&&x.offset===pos.offset))record.marks.push({...pos});store();buildPane();}));for(const x of [...(record.marks||[]),...(record.notes||[])]){const b=locate(doc,x);overlay.append(item(x.text||b?.text.slice(x.offset||x.start||0,(x.offset||x.start||0)+70)||'Marcador',()=>go({block:x.block,offset:x.offset??x.start??0}),b?.sourcePage?'Pág. '+b.sourcePage:''));}}
  if(pane==='settings'){
   const themes=el('div','rv2-pref-icons');for(const [theme,icon,label] of [['light','☀','Claro'],['sepia','◉','Sepia'],['dark','☾','Oscuro']]){const b=txtIcon(icon,label,()=>{prefs.theme=theme;savePrefs();buildPane();});b.setAttribute('aria-pressed',String(prefs.theme===theme));themes.append(b);}overlay.append(themes);
   overlay.append(range('Tamaño de letra',14,30,1,prefs.size,v=>{prefs.size=v;savePrefs();}),range('Interlineado',1.2,2,.1,prefs.spacing,v=>{prefs.spacing=v;savePrefs();}),range('Márgenes',12,32,2,prefs.margin,v=>{prefs.margin=v;savePrefs();}),range('Luminosidad',.48,1,.04,prefs.brightness,v=>{prefs.brightness=v;savePrefs();}));
   if(typeof window.BookhavenAndroid?.exportPassageWav==='function'){overlay.append(ico('local','Exportar fragmento WAV',()=>{narrator?.pause();try{window.BookhavenAndroid?.endMedia?.();const snippet=body.textContent.slice(0,3000);if(!snippet.trim())throw Error();const voice=pickLocalVoices(localVoiceInventory(window),voiceLanguage())[0];if(!voice)throw Error('No hay voz local de este idioma.');window.BookhavenAndroid.exportPassageWav(snippet,voice.voiceURI,book.title);setStatus('Preparando fragmento WAV…');}catch{setStatus('No se pudo exportar el fragmento.');}}));}
   {const group=el('label','rv2-range');group.append(el('span',null,'Voz del audiolibro'));const select=el('select','rv2-query');select.setAttribute('aria-label','Idioma de voz local');const current=normalizeLanguageTag(record.languageOverride);const automatic=autoBookLanguage({doc,book,sourceMeta});const languages=new Map([['','Automático · '+languageLabel(automatic)],['es-419','Español latinoamericano'],['es-ES','Español de España'],['en','English'],['pt','Português'],['fr','Français'],['de','Deutsch'],['it','Italiano']]);const inventory=localVoiceInventory(window);for(const v of inventory){if(v.localService===true){const tag=voiceLocale(v);if(tag&&!languages.has(tag))languages.set(tag,languageLabel(tag));}}if(current&&!languages.has(current))languages.set(current,languageLabel(current));for(const [tag,label] of languages){const option=el('option',null,label);option.value=tag;select.append(option);}select.value=current;select.onchange=()=>{record.languageOverride=select.value||null;store();rebuildNarrator();buildPane();};group.append(select);const selectedVoice=pickLocalVoices(inventory,voiceLanguage())[0];group.append(el('small',null,selectedVoice?'Voz local elegida: '+languageLabel(voiceLocale(selectedVoice)):'No hay una voz local de esta variante disponible.'));overlay.append(group);if(typeof window.BookhavenAndroid?.installLocalVoices==='function')overlay.append(item('Instalar voces sin conexión',()=>window.BookhavenAndroid.installLocalVoices(),'Abre las voces del sistema Android; vuelve a BookHaven para reproducir.'));}

   const magic=txtIcon(prefs.enchanted?'✦✓':'✦','Lectura encantada: revelar párrafos',()=>{prefs.enchanted=!prefs.enchanted;magicIndex=0;record.magic=null;store();savePrefs();buildPane();if(prefs.enchanted)setStatus('Toque en el margen derecho: revelar párrafo.');else setStatus('');});magic.setAttribute('aria-pressed',String(prefs.enchanted));if(!fixedSource)overlay.append(magic);const ink=txtIcon('✦','Lectura encantada del audiolibro',()=>{prefs.audioEnchanted=!prefs.audioEnchanted;savePrefs();buildPane();});ink.setAttribute('aria-pressed',String(prefs.audioEnchanted));overlay.append(ink);overlay.append(txtIcon(prefs.motion?'↔':'–','Animar páginas',()=>{prefs.motion=!prefs.motion;savePrefs();buildPane();}),txtIcon(prefs.notes?'¹✓':'¹','Narrar notas al pie',()=>{prefs.notes=!prefs.notes;write(OPT,prefs);rebuildNarrator();buildPane();}));
  }
  if(pane==='note'&&selected){const actions=el('div','rv2-pref-icons');actions.append(ico('audio','Escuchar desde selección',()=>{const queue=sentenceSegments(doc,{notes:prefs.notes});const i=queue.findIndex(s=>s.block===selected.block&&s.end>selected.start);if(i>=0){setPane('note');setAudio(true);startPlayback(i);}}),ico('bookmark','Subrayar selección',()=>{record.notes ||= [];record.notes.push({...selected,text:'',created:Date.now()});store();setPane('note');render();}));overlay.append(actions);const field=el('textarea','rv2-query');field.placeholder='Escribe una nota';field.setAttribute('aria-label','Nota personal');overlay.append(field,ico('confirm','Guardar nota',()=>{record.notes ||= [];record.notes.push({...selected,text:field.value,created:Date.now()});store();setPane('note');render();}));}
 }
 function startPlayback(index){readingHint.dismiss();if(fixedSource&&!sourceMeta.hasText){setStatus('Esta página no tiene texto narrable.');return;}setChrome(false);narrator?.play(index);}
 const play=ico('play','Reproducir narración',()=>{if(['playing','waiting','starting'].includes(narrator?.phase))narrator.pause();else startPlayback();});
 function audioStep(direction){if(!narrator)return;const at=narrator.index+direction;if(onBoundary&&(at<0||at>=sentenceSegments(doc,{notes:prefs.notes}).length)){narrator.pause();onBoundary(direction,{audio:true,autoplay:true});return;}narrator.seek(at,{autoplay:true});}
 const prev=ico('left','Frase anterior',()=>audioStep(-1)),advance=ico('right','Frase siguiente',()=>audioStep(1));
 const speed=txtIcon(prefs.rate+'×','Velocidad de narración',()=>{prefs.rate=prefs.rate>=2?.75:Math.round((prefs.rate+.25)*100)/100;speed.textContent=prefs.rate+'×';narrator?.setRate(prefs.rate);write(OPT,prefs);});
 const sleep=txtIcon('☾','Temporizador de sueño de 15 minutos',()=>{if(sleepTimer){clearTimeout(sleepTimer);sleepTimer=0;sleep.setAttribute('aria-pressed','false');setStatus('Temporizador cancelado.');}else{sleepTimer=setTimeout(()=>{narrator?.pause();sleepTimer=0;},900000);sleep.setAttribute('aria-pressed','true');setStatus('Narración se detendrá en 15 minutos.');}});
 const follow=txtIcon('◉','Seguir el texto narrado',()=>{prefs.follow=!prefs.follow;follow.setAttribute('aria-pressed',String(prefs.follow));write(OPT,prefs);});follow.setAttribute('aria-pressed',String(prefs.follow));bottom.append(prev,play,advance,speed,sleep,follow);bottom.hidden=!audio;if(fixedSource&&!sourceMeta.hasText)bottom.hidden=true;
 function rebuildNarrator(){
  narrator?.destroy();spoken=null;updateMagic();const queue=sentenceSegments(doc,{notes:prefs.notes});
  narrator=createNarrator(window,queue,{language:voiceLanguage(),onSegment(s){spoken=s;
    const visible=[...body.querySelectorAll('[data-block]')].some(n=>n.dataset.block===s.block&&Number(n.dataset.start)<=s.start&&Number(n.dataset.start)+n.textContent.length>s.start);
    if(prefs.follow&&!visible){magicIndex=0;jump({block:s.block,offset:s.start},{remember:false});}else {for(const span of body.querySelectorAll('span[data-start]')){const n=span.closest('[data-block]');span.classList.toggle('rv2-speaking',n?.dataset.block===s.block&&s.start<Number(span.dataset.end)&&s.end>Number(span.dataset.start));}updateMagic();}
    if(fixedSource&&prefs.follow)requestAnimationFrame(()=>{if(!dead)followSpoken();});record.audio={block:s.block,offset:s.start};store();},
   onRange(s,offset){record.audio={block:s.block,offset:s.start+offset};record.anchor={...record.audio};store();},
   onState(phase,message){if(['error','unavailable','initializing'].includes(phase))setChrome(true);try{const current=queue[narrator?.index||0];const b=locate(doc,{block:current?.block});window.BookhavenAndroid?.mediaState?.(id,book.title,b?.sourcePage||narrator?.index||0,sourceMeta?.total||doc.blocks.length,doc.chapters.find(c=>c.id===b?.chapter)?.title||'', '', ['playing','waiting','starting'].includes(phase), (narrator?.index||0)>0,(narrator?.index||0)<queue.length-1);}catch{}play.replaceChildren(actionIcon(['playing','waiting','starting'].includes(phase)?'pause':'play'));play.setAttribute('aria-label',['playing','waiting','starting'].includes(phase)?'Pausar narración':'Reproducir narración');if(message)setStatus(message);if(phase==='unavailable'&&typeof window.BookhavenAndroid?.installLocalVoices==='function'&&!status.querySelector('button')){status.append(ico('local','Instalar voz sin conexión',()=>window.BookhavenAndroid.installLocalVoices()));}else if(phase==='ended'){setStatus(onBoundary?'Fin de la página.':'Fin del libro.');if(audio&&onBoundary)queueMicrotask(()=>{if(!dead&&narrator?.phase==='ended'){if(fixedSource&&canSourceTurn(1)){const effect=startSourceCurl(1,{audio:true,autoplay:true,chrome:false});if(effect){effect.release(0,0,true);return;}}if(!onBoundary(1,{audio:true,autoplay:true,chrome:false}))setStatus('Fin del libro.');}});}}});
  narrator.setRate(prefs.rate);
  const a=record.audio&&queue.some(s=>s.block===record.audio.block)?record.audio:pos,idx=queue.findIndex(s=>s.block===a.block&&s.end>a.offset);
  if(idx>=0)narrator.seek(idx,{within:Math.max(0,a.offset-queue[idx].start)});
 }
 rebuildNarrator();if(initialAnchor)save(pos);if(autoplay&&audio&&(!fixedSource||sourceMeta.hasText))queueMicrotask(()=>{if(!dead)startPlayback();});if(fixedSource&&!sourceMeta.hasText)setChrome(true);
 let pointer=null;body.addEventListener('pointerdown',e=>{if(curl)return;pointer={x:e.clientX,y:e.clientY,id:e.pointerId,drag:false};});
 body.addEventListener('pointermove',e=>{if(!pointer||pointer.id!==e.pointerId)return;const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
  if(!pointer.drag&&Math.abs(dx)>16&&Math.abs(dx)>Math.abs(dy)*1.5&&!window.getSelection()?.toString()){const direction=dx<0?1:-1;const effect=startCurl(direction);if(effect){pointer.drag=true;pointer.direction=direction;try{body.setPointerCapture(e.pointerId);}catch{}}}
  if(pointer.drag){if(e.cancelable)e.preventDefault();curl?.drag(pointer.x,pointer.y,e.clientX,e.clientY);}
 });
 body.addEventListener('pointercancel',()=>{pointer=null;curl?.cancel();});
 body.addEventListener('pointerup',e=>{
  if(!pointer)return;const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y,drag=pointer.drag;pointer=null;if(drag){const rect=page.getBoundingClientRect();curl?.release(e.clientX,e.clientY,Math.abs(dx)>rect.width*.42);return;}
  if(Math.abs(dx)>(fixedSource?page.getBoundingClientRect().width*.42:45)&&Math.abs(dx)>Math.abs(dy)*1.4&&!window.getSelection()?.toString()){turn(dx<0?1:-1);return;}
  const sel=window.getSelection();if(sel&&!sel.isCollapsed&&sel.toString().trim()){
   const anchorNode=sel.anchorNode?.parentElement?.closest('[data-block]'),focusNode=sel.focusNode?.parentElement?.closest('[data-block]');
   if(anchorNode===focusNode&&anchorNode){const range=sel.getRangeAt(0),before=document.createRange();before.selectNodeContents(anchorNode);before.setEnd(range.startContainer,range.startOffset);const start=Number(anchorNode.dataset.start)+before.toString().length;selected={block:anchorNode.dataset.block,start,end:start+sel.toString().length};setPane('note');}
   return;
  }
  if(Math.abs(dx)<12&&Math.abs(dy)<12){const rect=body.getBoundingClientRect();const rel=(e.clientX-rect.left)/rect.width;
   readingHint.dismiss();if(fixedSource){setChrome(!chrome);}else if(rel<.13)magicAdvance(-1);else if(rel>.87)magicAdvance(1);else setChrome(!chrome);}
 });
 host.addEventListener('keydown',e=>{if(e.target.matches('input,textarea'))return;if(e.key==='ArrowRight'){turn(1);e.preventDefault();}if(e.key==='ArrowLeft'){turn(-1);e.preventDefault();}});
 const transport=e=>{switch(e.detail){case 'pause':case 'stop':narrator?.pause();break;case 'play':startPlayback();break;case 'previous':audioStep(-1);break;case 'next':audioStep(1);break;}};window.addEventListener('bh-media-control',transport);
 const wav=e=>setStatus(e.detail?.message||'');window.addEventListener('bh-wav-export',wav);
 const resize=new ResizeObserver(()=>{if(!dead)render();});resize.observe(body);apply();requestAnimationFrame(()=>{render();if(fixedSource&&initialAnchor&&(initialAnchor.block!==blocks[0]?.id||initialAnchor.offset>0))scrollAnchor(initialAnchor);});
 return {destroy(){dead=true;searchAbort?.abort();curl?.cancel();resize.disconnect();clearTimeout(sleepTimer);narrator?.destroy();try{window.BookhavenAndroid?.endMedia?.();}catch{}window.removeEventListener('bh-media-control',transport);window.removeEventListener('bh-wav-export',wav);host.remove();},snapshot(){return {pos,next,theme:prefs.theme,chrome,pane,audio};}};
}
