import {createSourcePageTurn} from './source-page-turn.mjs';
import {mountTextReaderGestures} from './text-reader-gestures.mjs';
import {createReaderNarration} from './reader-narration-controller.mjs';
import {createReaderPanes} from './reader-panes.mjs';
import {createTextReaderSurface} from './text-reader-surface.mjs';
import {createTextReaderSession} from './reader-session.mjs';
import {bookIdentity} from './book-identity.mjs';
import {browserReaderStorage} from './reader-storage-port.mjs';
export {bookIdentity} from './book-identity.mjs';
import {emitSound} from './sound-mixer.mjs';
import {actionIcon} from './radial-icons.mjs';
import {visibleBlocks} from './reader-document.mjs';
import {readerNarrationPolicy} from './reader-narration-policy.mjs';
import {browserReaderMedia} from './reader-media-platform.mjs';
import {languageLabel,voiceLocale} from './voice-policy.mjs';
import {makePageTurn} from './reader-page-turn.mjs';
import {makeHint} from './context-hints.mjs';
import {mountAccessibleReaderControls} from './reader-accessibility-controls.mjs';
const el=(tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!=null)x.textContent=text;return x;};
let rangeLabelSerial=0;
function iconContent(button,node){button.querySelector('.rv2-icon-face').replaceChildren(node);}
function ico(icon,label,fn){const b=el('button','rv2-icon'),face=el('span','rv2-icon-face');b.type='button';b.setAttribute('aria-label',label);b.title=label;face.setAttribute('aria-hidden','true');face.append(actionIcon(icon));b.append(face);b.onclick=e=>{e.stopPropagation();fn(e);};return b;}
function txtIcon(text,label,fn){const b=ico('info',label,fn);iconContent(b,el('span',null,text));return b;}
export function readAnchor(book){return browserReaderStorage().text(book)?.anchor||null;}
function readerOptions({audio=false,onAnchor=()=>{},onClose=()=>{},onPdf=null,sourceMeta=null,initialAnchor=null,onBoundary=null,getBoundaryPage=null,onJumpSource=null,onSearch=null,autoplay=false,initialChrome}={}){
 return {audio,onAnchor,onClose,onPdf,sourceMeta,initialAnchor,onBoundary,getBoundaryPage,onJumpSource,onSearch,autoplay,initialChrome};
}
function buildReaderShell(target,book,prefs,sourceMeta,chrome){
 const host=el('section','rv2');host.setAttribute('aria-label','Lector de '+book.title);
 host.dataset.theme=prefs.theme;host.dataset.chrome=String(chrome);host.dataset.sourcePage=String(Boolean(sourceMeta));host.dataset.enchanted=String(prefs.enchanted);
 const top=el('header','rv2-top'),page=el('article','rv2-page'),body=el('div','rv2-text'),foot=el('footer','rv2-foot'),bottom=el('div','rv2-bottom'),overlay=el('section','rv2-overlay'),status=el('p','rv2-status');status.setAttribute('aria-live','polite');
 const readingHint=makeHint('reader-gestures','Toca el centro para mostrar los controles; desliza de lado para pasar página.');
 readingHint.node.classList.add('rv2-gesture-hint');page.append(body,foot);
 host.append(top,readingHint.node,page,bottom,overlay,status);body.tabIndex=0;body.setAttribute('role','region');body.setAttribute('aria-label',sourceMeta?'Texto completo de la página '+sourceMeta.page:'Texto del libro');body.setAttribute('aria-keyshortcuts','Enter Space ArrowLeft ArrowRight');body.setAttribute('aria-description','Pulsa Enter o espacio para mostrar u ocultar los controles de lectura.');target.append(host);overlay.hidden=true;
 return {host,top,page,body,foot,bottom,overlay,status,readingHint};
}
function focusReaderEntry(target,body){
 if(target.closest('#sheet')===body.ownerDocument.activeElement)body.focus({preventScroll:true});
}
function readerStorageFor(options){return options.readerStorage??browserReaderStorage();}
export function mountReaderV2(target,book,doc,options={}){
 const normalized=readerOptions(options);
 const {onAnchor,onClose,onPdf,sourceMeta,initialAnchor,onBoundary,getBoundaryPage,onJumpSource,onSearch,autoplay,initialChrome}=normalized;
 let {audio}=normalized;
 const storage=readerStorageFor(options),media=browserReaderMedia(),id=bookIdentity(book),record=storage.text(book)||{marks:[],notes:[],anchor:null},prefs=storage.preferences();
 const fixedSource=!!sourceMeta,unavailableSource=fixedSource&&!sourceMeta.hasText;if(unavailableSource)audio=false;const blocks=visibleBlocks(doc);
 const session=createTextReaderSession({blocks,record,initialAnchor,persist:value=>storage.saveText(book,value),onAnchor});
 const reading=session.readModel;
 let dead=false,chrome=initialChrome??audio,pane='',selected=null,spoken=null,narrator=null,curl=null;
 const {host,top,page,body,foot,bottom,overlay,status,readingHint}=buildReaderShell(target,book,prefs,sourceMeta,chrome);
 const access=mountAccessibleReaderControls({host,onPrevious:()=>turn(-1),onNext:()=>turn(1),onChange:enabled=>{if(enabled)setChrome(true);}});
 const setChrome=value=>{chrome=access.resolveChromeVisibility(value,[top,bottom]);host.dataset.chrome=String(chrome);if(fixedSource&&spoken&&prefs.follow&&['playing','waiting','starting'].includes(narrator?.phase))requestAnimationFrame(()=>{if(!dead)followSpoken();});};
 setChrome(chrome);
 const textSurface=createTextReaderSurface({host,page,body,foot,doc,book,blocks,sourceMeta,session,getPrefs:()=>prefs,getAudio:()=>audio,getSpoken:()=>spoken});
 const {fit,updateMagic,sourceSnapshot,followSpoken,scrollAnchor,apply}=textSurface;
 const paneButtons=new Map();
 const setPane=value=>{paneController.cancelSearch();pane=pane===value?'':value;overlay.hidden=!pane;for(const [name,b] of paneButtons)b.setAttribute('aria-pressed',String(name===pane));if(pane){narrator?.pause();setChrome(true);buildPane();}};
 function savePrefs(){storage.saveOptions(prefs);apply();render();}

 const paneButton=(key,b)=>{paneButtons.set(key,b);b.setAttribute('aria-pressed','false');return b;};
 const audioButton=ico('audio','Audiolibro',()=>setAudio(!audio));audioButton.dataset.audioState='ready';
 function setAudio(value){audio=!!value;setChrome(true);audioButton.setAttribute('aria-pressed',String(audio));if(!audio){narrator?.pause();spoken=null;}bottom.hidden=!audio;if(fixedSource&&!audio)render();else updateMagic();}
 audioButton.setAttribute('aria-pressed',String(audio));
 top.append(ico('left','Cerrar libro',onClose),paneButton('index',ico('catalog','Índice',()=>setPane('index'))),paneButton('search',ico('search','Buscar texto',()=>setPane('search'))),paneButton('marks',ico('bookmark','Mis marcadores',()=>setPane('marks'))),paneButton('settings',txtIcon('Aa','Ajustes de lectura',()=>setPane('settings'))),audioButton);
 if(unavailableSource){audioButton.disabled=true;audioButton.dataset.audioState='needs-ocr';audioButton.setAttribute('aria-label','Página sin texto narrable');}if(onPdf)top.append(ico('page','Ver página original del PDF',onPdf));
 function setStatus(s){status.textContent=s||'';}
 function render(){if(!dead&&!curl){textSurface.render();access.setNavigationAvailable(fixedSource?canSourceTurn(-1):!!candidate(-1)||!!onBoundary,fixedSource?canSourceTurn(1):!!candidate(1)||!!onBoundary);}}
 function canSourceTurn(dir){return fixedSource&&getBoundaryPage&&sourceMeta.page+dir>=1&&sourceMeta.page+dir<=sourceMeta.total;}
 function startSourceCurl(direction,opts={audio,autoplay:false,chrome}){
  if(!canSourceTurn(direction)||curl||pane||dead||!prefs.motion||matchMedia('(prefers-reduced-motion: reduce)').matches)return null;
  const wasPlaying=['playing','waiting','starting'].includes(narrator?.phase);if(wasPlaying)narrator.pause();
  curl=createSourcePageTurn({direction,source:page.getBoundingClientRect(),currentPage:sourceMeta.page,getBoundaryPage,snapshot:sourceSnapshot,
   makeEffect:(oldPage,newPage,dir,complete)=>makePageTurn(host,page,oldPage,newPage,dir,complete),
   onSound:()=>emitSound('reader:page'),isActive:()=>!dead,
   onFinish:part=>{
    curl=null;if(part){readingHint.dismiss();onBoundary(direction,{...opts,sourceDoc:part});return;}
    render();if(wasPlaying)narrator?.play();
   }});
  return curl;
 }
 function candidate(direction){return fixedSource?null:session.candidate(direction);}
 function commitTurn(direction,anchor){readingHint.dismiss();session.commitDirection(direction);spoken=null;jump(anchor,{remember:direction>0,syncAudio:true});}
 function startCurl(direction){if(fixedSource)return startSourceCurl(direction);const anchor=candidate(direction);if(!anchor||curl||pane||dead||!prefs.motion||matchMedia('(prefers-reduced-motion: reduce)').matches)return null;
  narrator?.pause();const oldPage=page.cloneNode(true),newPage=session.preview(anchor,()=>{fit();updateMagic();return page.cloneNode(true);});fit();updateMagic();
  curl=makePageTurn(host,page,oldPage,newPage,direction,commit=>{curl=null;if(dead)return;if(commit)commitTurn(direction,anchor);else render();});return curl;
 }
 function jump(anchor,{remember=true,animate='',syncAudio=remember}={}){if(!session.jump(anchor,remember))return;if(syncAudio&&narrator){spoken=null;narrator.seekAnchor(anchor);}render(animate);if(fixedSource)scrollAnchor(session.position());}
 function turn(direction){if(pane||dead||curl)return;readingHint.dismiss();if(fixedSource){if(!canSourceTurn(direction))return;const effect=startSourceCurl(direction);if(effect){effect.release(0,0,true);return;}narrator?.pause();emitSound('reader:page');onBoundary(direction,{audio,autoplay:false,chrome});return;}const anchor=candidate(direction);if(!anchor){if(onBoundary){narrator?.pause();onBoundary(direction,{audio,autoplay:false});}return;}narrator?.pause();const effect=startCurl(direction);if(effect){effect.release(0,0,true);return;}emitSound('reader:page');commitTurn(direction,anchor);}
 function magicAdvance(direction){if(fixedSource){turn(direction);return;}const count=textSurface.paragraphCount();if(prefs.enchanted&&!audio&&session.reveal(direction,count)){updateMagic();return;}turn(direction);}
 function item(label,fn,sub=''){const b=el('button','rv2-row');b.type='button';b.append(el('span',null,label));if(sub)b.append(el('small',null,sub));b.onclick=fn;return b;}
 function range(label,min,max,step,value,fn){const group=el('div','rv2-range'),l=el('label','rv2-range-label',label),r=el('input');r.id='rv2-range-'+(++rangeLabelSerial);l.htmlFor=r.id;r.type='range';r.min=min;r.max=max;r.step=step;r.value=value;r.oninput=()=>fn(Number(r.value));group.append(l,r);return group;}

 const paneController=createReaderPanes({overlay,doc,blocks,sourceMeta,onJumpSource,onSearch,getPane:()=>pane,getAudio:()=>audio,getSelected:()=>selected,record:reading,
  close:()=>setPane(pane),go:goFromPane,el,ico,item,renderSettings,isActive:()=>!dead,onAnnotationConfirmed:()=>render(),
  onAnnotationFailure:()=>setStatus('No se pudo confirmar el progreso de lectura.'),commands:{addMark:session.addMark,playSelection,saveNote:session.addNote}});
 function buildPane(){paneController.render();}
 function goFromPane(a){setPane(pane);const source=Number(String(a.block||'').match(/^p(\d+)-b/)?.[1]);if(sourceMeta&&source&&source!==sourceMeta.page&&onJumpSource)onJumpSource(source,{anchor:a,audio});else jump(a);}
 function playSelection(selection){
  const index=narrator.segmentIndex({block:selection.block,offset:selection.start});
  if(index>=0){setPane('note');setAudio(true);startPlayback(index);}
 }
 function renderSettings(){
   const themes=el('div','rv2-pref-icons');for(const [theme,icon,label] of [['light','☀','Claro'],['sepia','◉','Sepia'],['dark','☾','Oscuro']]){const b=txtIcon(icon,label,()=>{prefs.theme=theme;savePrefs();buildPane();});b.setAttribute('aria-pressed',String(prefs.theme===theme));themes.append(b);}overlay.append(themes);
   overlay.append(range('Tamaño de letra',14,30,1,prefs.size,v=>{prefs.size=v;savePrefs();}),range('Interlineado',1.2,2,.1,prefs.spacing,v=>{prefs.spacing=v;savePrefs();}),range('Márgenes',12,32,2,prefs.margin,v=>{prefs.margin=v;savePrefs();}),range('Luminosidad',.48,1,.04,prefs.brightness,v=>{prefs.brightness=v;savePrefs();}));
   if(media.canExport){overlay.append(ico('local','Exportar fragmento WAV',async()=>{narrator?.pause();try{await media.endMedia();const snippet=textSurface.text().slice(0,3000);if(!snippet.trim())throw Error();const voice=narrator.voiceOptions().preferred;if(!voice)throw Error('No hay voz local de este idioma.');setStatus('Preparando fragmento WAV…');await media.exportWav(snippet,voice.voiceURI,book.title);}catch{setStatus('No se pudo exportar el fragmento.');}}));}
   renderVoicePreferences();

   const magic=txtIcon(prefs.enchanted?'✦✓':'✦','Lectura encantada: revelar párrafos',()=>{prefs.enchanted=!prefs.enchanted;session.clearMagic();savePrefs();buildPane();if(prefs.enchanted)setStatus('Toque en el margen derecho: revelar párrafo.');else setStatus('');});magic.setAttribute('aria-pressed',String(prefs.enchanted));if(!fixedSource)overlay.append(magic);const ink=txtIcon('✦','Lectura encantada del audiolibro',()=>{prefs.audioEnchanted=!prefs.audioEnchanted;savePrefs();buildPane();});ink.setAttribute('aria-pressed',String(prefs.audioEnchanted));overlay.append(ink);overlay.append(txtIcon(prefs.motion?'↔':'–','Animar páginas',()=>{prefs.motion=!prefs.motion;savePrefs();buildPane();}),txtIcon(prefs.notes?'¹✓':'¹','Narrar notas al pie',()=>{prefs.notes=!prefs.notes;storage.saveOptions(prefs);rebuildNarrator();buildPane();}));

 }
 async function installVoice(){try{await media.installVoice();}catch{setStatus('No se pudo abrir la configuración de voces de Android.');}}
 function renderVoicePreferences(){const group=el('label','rv2-range');group.append(el('span',null,'Voz del audiolibro'));const select=el('select','rv2-query');select.setAttribute('aria-label','Idioma de voz local');const {current,languages,preferred:selectedVoice}=narrator.voiceOptions();for(const [tag,label] of languages){const option=el('option',null,label);option.value=tag;select.append(option);}select.value=current;select.onchange=()=>{session.setLanguage(select.value||null);rebuildNarrator();buildPane();};group.append(select);group.append(el('small',null,selectedVoice?'Voz local elegida: '+languageLabel(voiceLocale(selectedVoice)):'No hay una voz local de esta variante disponible.'));overlay.append(group);if(media.canInstallVoice)overlay.append(item('Instalar voces sin conexión',()=>installVoice(),'Abre las voces del sistema Android; vuelve a BookHaven para reproducir.'));}
 function startPlayback(index){readingHint.dismiss();if(unavailableSource){setStatus('Esta página no tiene texto narrable.');return;}setChrome(false);narrator?.play(index);}
 const play=ico('play','Reproducir narración',()=>{if(['playing','waiting','starting'].includes(narrator?.phase))narrator.pause();else startPlayback();});
 function audioStep(direction){narrator?.step(direction);}
 const prev=ico('left','Frase anterior',()=>audioStep(-1)),advance=ico('right','Frase siguiente',()=>audioStep(1));
 const speed=txtIcon(prefs.rate+'×','Velocidad de narración',()=>{prefs.rate=prefs.rate>=2?.75:Math.round((prefs.rate+.25)*100)/100;iconContent(speed,el('span',null,prefs.rate+'×'));narrator?.setRate(prefs.rate);storage.saveOptions(prefs);});
 const sleep=txtIcon('☾','Temporizador de sueño de 15 minutos',()=>{const enabled=narrator.toggleSleep();sleep.setAttribute('aria-pressed',String(enabled));setStatus(enabled?'Narración se detendrá en 15 minutos.':'Temporizador cancelado.');});
 const follow=txtIcon('◉','Seguir el texto narrado',()=>{prefs.follow=!prefs.follow;follow.setAttribute('aria-pressed',String(prefs.follow));storage.saveOptions(prefs);});follow.setAttribute('aria-pressed',String(prefs.follow));bottom.append(prev,play,advance,speed,sleep,follow);bottom.hidden=!audio;if(unavailableSource)bottom.hidden=true;
 function updateNarrationSegment(s){spoken=s;
    if(prefs.follow&&!textSurface.hasSegment(s)){session.resetMagic();jump({block:s.block,offset:s.start},{remember:false});}
    else textSurface.paintSegment(s);
    if(fixedSource&&prefs.follow)requestAnimationFrame(()=>{if(!dead)followSpoken();});}
 function updateNarrationState(phase,message){
  if(['error','unavailable','initializing'].includes(phase))setChrome(true);
  const playing=['playing','waiting','starting'].includes(phase);
  iconContent(play,actionIcon(playing?'pause':'play'));
  play.setAttribute('aria-label',playing?'Pausar narración':'Reproducir narración');
  if(message)setStatus(message);
  if(phase==='unavailable'&&media.canInstallVoice&&!status.querySelector('button'))status.append(ico('local','Instalar voz sin conexión',()=>installVoice()));
  else if(phase==='ended')setStatus(onBoundary?'Fin de la página.':'Fin del libro.');
 }
 function continueNarration(){
  if(dead||!audio||!onBoundary)return;
  if(fixedSource&&canSourceTurn(1)){
   const effect=startSourceCurl(1,{audio:true,autoplay:true,chrome:false});
   if(effect){effect.release(0,0,true);return;}
  }
  if(!onBoundary(1,{audio:true,autoplay:true,chrome:false}))setStatus('Fin del libro.');
 }
 narrator=createReaderNarration({id,book,doc,sourceMeta,session,policy:readerNarrationPolicy,getPreferences:()=>prefs,
  createSpeech:media.createSpeech,getVoices:media.getVoices,
  onReset:()=>{spoken=null;updateMagic();},onSegment:updateNarrationSegment,onState:updateNarrationState,onEnded:continueNarration,shouldContinue:()=>!!audio&&!!onBoundary,
  onStepBoundary:onBoundary?direction=>onBoundary(direction,{audio:true,autoplay:true}):undefined,
  onMedia:media.mediaState,
  schedule:(fn,ms)=>setTimeout(fn,ms),cancelTimer:id=>clearTimeout(id),defer:queueMicrotask});
 const rebuildNarrator=narrator.rebuild;
 rebuildNarrator();if(initialAnchor)session.save();if(autoplay&&audio&&!unavailableSource)queueMicrotask(()=>{if(!dead)startPlayback();});if(unavailableSource)setChrome(true);
 const releaseGestures=mountTextReaderGestures({body,host,page,fixedSource,getCurl:()=>curl,startCurl,turn,magicAdvance,toggleChrome:keyboard=>{setChrome(!chrome);if(keyboard&&chrome)top.querySelector('button')?.focus({preventScroll:true});},
  onSelection:value=>{selected=value;if(pane!=='note')setPane('note');},dismissHint:readingHint.dismiss,getSelection:()=>window.getSelection(),createRange:()=>document.createRange()});
 focusReaderEntry(target,body);
 const transport=e=>{switch(e.detail){case 'pause':case 'stop':narrator?.pause();break;case 'play':startPlayback();break;case 'previous':audioStep(-1);break;case 'next':audioStep(1);break;}};
 const wav=e=>setStatus(e.detail?.message||'');const unsubscribeMedia=media.subscribe(transport,wav);
 const resize=new ResizeObserver(()=>{if(!dead)render();});resize.observe(body);apply();requestAnimationFrame(()=>{render();if(fixedSource&&initialAnchor&&(initialAnchor.block!==blocks[0]?.id||initialAnchor.offset>0))scrollAnchor(initialAnchor);});
 return {destroy(){dead=true;paneController.cancelSearch();releaseGestures();curl?.cancel();resize.disconnect();narrator?.destroy();try{media.endMedia();}catch{}unsubscribeMedia();host.remove();},snapshot(){return {pos:session.position(),next:session.next(),theme:prefs.theme,chrome,pane,audio};}};
}
