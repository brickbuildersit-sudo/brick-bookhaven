import {createLocalSelection} from './library-local-selection.mjs';
import {mountImportProgress} from './library-progress-view.mjs';
import {mountShelf} from './physical-shelf.mjs';
import {types,numberOf} from './library-catalog-r49.mjs';
import {mountDriveSelection} from './library-drive-dialog-r49.mjs';
import {themedPrompt,chooseCollection,circularIcon,mobilePrompt} from './library-organize-r495.mjs';
import {actionIcon} from './radial-icons.mjs';

function el(tag,txt,cls){const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;}

export function mountLibraryScreen({body:b,panel,close,navigation,workflow,management,history,getTheme,notify,onClose,chooseLocal,coverLoader,nativeCoverAssignment}){
  const head=panel.querySelector('.sheethead');
  const oldSearch=head.querySelector('.r49-library-search-button');oldSearch?.remove();
  const searchHead=el('button',null,'r49-library-search-button');searchHead.type='button';searchHead.setAttribute('aria-label','Buscar en la biblioteca');searchHead.append(actionIcon('search'));head.insertBefore(searchHead,close);
  const nav=el('div',null,'r49-library-nav'),crumb=el('div',null,'r49-library-crumb'),tabs=el('div',null,'r49-library-tabs'),sortBar=el('div',null,'r49-library-sort');nav.append(crumb,tabs,sortBar);b.append(nav);
  const tools=el('div',null,'library-tools library-tools-r26');tools.hidden=!navigation.snapshot().query;
  const search=el('input',null,'library-search');search.type='search';search.placeholder='Buscar en mis libros';search.setAttribute('aria-label','Buscar un libro');search.value=navigation.snapshot().query;
  const clearSearch=el('button',null,'library-search-clear');clearSearch.type='button';clearSearch.setAttribute('aria-label','Cerrar búsqueda');clearSearch.append(actionIcon('close'));
  tools.append(search,clearSearch);b.append(tools);
  const input=el('input',null,'file-control r26-file-input');input.id='local-book-input';input.type='file';/* The local provider may label CBZ/CBR as opaque binary. Show all files; import validates format and contents. */input.multiple=true;input.setAttribute('aria-label','Seleccionar archivo de libro');b.append(input);
  const badge=el('span',null,'library-drive-badge');badge.setAttribute('role','status');crumb.append(badge);
  const strip=el('section',null,'library-sync-strip');strip.hidden=true;strip.setAttribute('aria-label','Progreso de importación');
  const sourceIcon=el('span',null,'library-sync-source'),track=el('div',null,'library-sync-track'),line=el('div',null,'library-sync-line'),status=el('p',null,'library-sync-title'),sub=el('p',null,'library-sync-detail'),bar=el('progress',null,'library-sync-progress'),percent=el('span',null,'library-sync-percent'),controls=el('div',null,'library-sync-controls');
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');bar.setAttribute('aria-label','Archivos procesados');line.append(status,percent);track.append(line,bar,sub);strip.append(sourceIcon,track,controls);b.append(strip);
  const shelfHost=el('div',null,'library-cabinet-host');b.append(shelfHost);
  let unmountLocal,active=true,dialog=null,viewKind=null,coverPrompt=null;
  const {state,driveState,placeholders:placeholderState}=workflow;
  const picker=createLocalSelection({choose:chooseLocal,isBusy:workflow.busy,isActive:()=>active,render:()=>drawShelf(),start:workflow.startLocal,notify});
  const busy=()=>picker.selecting()||workflow.busy();
  function runLocal(){if(busy())return;if(!chooseLocal){input.click();return;}void picker.run();}
  function syncFilter(){search.value=navigation.snapshot().query;tools.hidden=!search.value;}
  function clearFilter(){navigation.clearFilter();syncFilter();}
  function setDialogInert(value){nav.inert=value;shelfHost.inert=value;tools.inert=value;}
  function runDrive(forceRefresh=false){
    if(dialog||picker.selecting())return;
    const session=workflow.prepareDrive(forceRefresh,syncFilter);
    if(!session)return;
    picker.clearOutcome();
    dialog=mountDriveSelection(panel,{...session.dialog,onClose:()=>{
      dialog=null;session.close();setDialogInert(false);drawShelf();
    }});
    setDialogInert(true);session.start();dialog?.render();
  }
  async function importCommand(source,id){
    const result=await workflow.command(source,id);
    if(!active)return;
    if(result.kind==='message')notify(result.message);
    if(result.kind==='mobile')mobilePrompt(panel,result.count,result.bytes,result.resume);
  }
  function moveLocal(book){
    if(!management.canOrganize(book))return;
    chooseCollection(panel,book,navigation.localBooks(),async path=>{
      const message=await management.move(book,path);
      await unmountLocal?.returnBook({focus:false});navigation.select(null);drawShelf();notify(message);
    });
  }
  function removeLocal(book){
    const detail=management.removalDescription(book);if(!detail)return;
    themedPrompt(panel,{title:'Quitar del librero',detail,icon:'remove',confirmIcon:'remove',confirmLabel:'Quitar copia local',onConfirm:async()=>{
      await unmountLocal?.returnBook({focus:false});const message=await management.remove(book);navigation.select(null);drawShelf();notify(message);
    }});
  }
  function searchToggle(){tools.hidden=!tools.hidden;if(!tools.hidden)search.focus();else{clearFilter();drawShelf();}}
  searchHead.onclick=searchToggle;
  const currentView=navigation.currentView;
  function updateNav(view){
    const {query:libraryQuery,path:libraryPath,crumbs:libraryCrumbs,type:libraryType,sort:librarySort}=navigation.snapshot();
    crumb.replaceChildren();const back=el('button');back.type='button';back.setAttribute('aria-label','Volver a colección anterior');back.append(actionIcon('left'));back.disabled=!libraryPath.length&&!libraryQuery;back.onclick=()=>{navigation.back();syncFilter();drawShelf();};
    crumb.append(back,el('span',libraryQuery?'Resultados de búsqueda':libraryPath.length?[libraryType==='Todos'?'Colecciones':libraryType,...libraryCrumbs].join(' / '):'Colecciones'),badge);
    tabs.replaceChildren();tabs.hidden=libraryPath.length>0;
    for(const type of types){const x=el('button');x.type='button';x.setAttribute('aria-label',type);x.title=type;x.append(actionIcon({'Todos':'library','Libros':'read','Cómics':'cover','Manuales':'page'}[type]));x.setAttribute('aria-pressed',String(type===libraryType));x.onclick=()=>{if(type===libraryType)return;navigation.setType(type);syncFilter();drawShelf();};tabs.append(x);}
    sortBar.replaceChildren();sortBar.hidden=!libraryPath.length&&!libraryQuery;
    if(!sortBar.hidden){const count=el('span',view.count+' descargados');const order=circularIcon(librarySort==='number'?'sortnumber':'sorttitle',librarySort==='number'?'Ordenar por título':'Ordenar por número',()=>{navigation.toggleSort();drawShelf();});order.setAttribute('aria-label',librarySort==='number'?'Orden: número. Cambiar a título':'Orden: título. Cambiar a número');sortBar.append(count,order);}
    tabs.hidden=!sortBar.hidden;
  }

  function visibleImportState(){
    if(picker.selecting())return {source:'local',busy:true,phase:'selecting',total:0,done:0};
    const current=state(),outcome=picker.outcome();
    return !current.busy&&outcome?{source:'local',busy:false,total:0,done:0,...outcome}:current;
  }
  const progressView=mountImportProgress({nodes:{badge,strip,sourceIcon,status,bar,percent,sub,controls},
    getDriveState:driveState,getState:visibleImportState,history,icon:actionIcon,command:importCommand});
  const displayProgress=()=>progressView.render();
  async function showArrival(record,source){
    if(record&&!dialog&&unmountLocal?.animateArrival){
      const arrival=workflow.arrival(record,source,unmountLocal.getState?.().selectedId);
      if(arrival){
        if(arrival.navigated){syncFilter();drawShelf();}
        await unmountLocal.animateArrival(arrival.id);
      }
    }
  }
  async function refreshShelf(record=null,source=null){
    if(!active)return;displayProgress();dialog?.render();
    const view=currentView();if(view.kind===viewKind&&unmountLocal?.updateBooks){unmountLocal.updateBooks(view.entries,placeholderState());if(!dialog)updateNav(view);}else drawShelf();
    await showArrival(record,source);
  }

  function chooseCover(book){
    if(!active||busy()||coverPrompt||!nativeCoverAssignment||!management.canOrganize(book))return;
    let side='front';
    coverPrompt=themedPrompt(panel,{title:'Cambiar cubierta',detail:'Elige qué cara del libro deseas cambiar.',icon:'cover',confirmIcon:'local',confirmLabel:'Elegir imagen',onConfirm:async()=>{
      if(!active)return;
      const patch=await nativeCoverAssignment(book,side);if(patch&&active)await refreshShelf();coverPrompt=null;
    },build:content=>{
      const choices=el('div',null,'r495-collection-rows');choices.setAttribute('role','radiogroup');choices.setAttribute('aria-label','Cara del libro');
      [['front','Portada','cover'],['back','Contraportada','reverse']].forEach(([value,label,icon])=>{
        const choice=el('button',null,'r495-choice');choice.type='button';choice.setAttribute('role','radio');choice.setAttribute('aria-checked',String(value===side));choice.setAttribute('aria-label',label);choice.append(actionIcon(icon),el('span',label));
        choice.onclick=()=>{side=value;for(const b of choices.children)b.setAttribute('aria-checked',String(b===choice));};choices.append(choice);
      });content.append(choices);
    }});
    // themedPrompt restores focus/inert on close; reset local guard even on cancel.
    const existing=coverPrompt,element=panel.querySelector('.r495-prompt-veil');
    if(element&&typeof MutationObserver==='function'){const watch=new MutationObserver(()=>{if(!element.isConnected){watch.disconnect();if(coverPrompt===existing)coverPrompt=null;}});watch.observe(panel,{childList:true});}
  }
  function drawShelf(){
    if(!active)return;
    const initialOpen=unmountLocal?.getState?.().doorsOpen??false;
    const view=currentView(),{selection:librarySelection,path:libraryPath,type:libraryType}=navigation.snapshot();viewKind=view.kind;updateNav(view);
    unmountLocal?.();shelfHost.replaceChildren();displayProgress();
    unmountLocal=mountShelf(shelfHost,view.entries,{
      ...placeholderState(),label:'Librero local',radial:true,coverLoader,theme:getTheme(),getTheme,initialId:librarySelection,initialOpen,keepDoorsOpen:initialOpen,onSelect:navigation.select,
      collectionMode:view.kind==='collections',faceForward:view.kind==='issues'&&(libraryPath.length>0||libraryType==='Cómics'),rangePager:view.kind==='issues',localOnlyPager:true,issueNumber:numberOf,
      onCollection:group=>{navigation.enter(group);drawShelf();},
      cabinetActions:()=>[
        {id:'import-local',label:'Importar desde dispositivo',icon:'local',run:()=>void runLocal(),disabled:busy()},
        {id:'import-drive',label:'Importar desde Drive',icon:'drive',run:()=>runDrive(),disabled:busy()},
        {id:'search',label:'Buscar un libro',icon:'search',run:searchToggle},
        {id:'refresh',label:'Actualizar catálogo Drive',icon:'refresh',run:()=>runDrive(true),visible:workflow.connected(),disabled:busy()}
      ],
      describe:book=>{
        const kind=book.demo?'Cuento de Bookhaven':book.format?.toUpperCase()||'Archivo';
        const author=book.metadata?.author;
        return kind+(book.metadata?.series?' · '+book.metadata.series+(book.metadata.number?' #'+book.metadata.number:''):'')+(author?' · '+author:'')+(book.driveId||book.driveIds?.length?' · Copia local de Drive':'');
      },
      hasRear:book=>!!(book.coverBack && ['assigned','pdf-back-cover'].includes(book.coverBackKind)),
      onAssignCover:async(book,side,file)=>{
        const patch=await management.assignCover(book,side,file);
        Object.assign(book,patch);
      },
      actions:book=>[
       {id:'read',icon:'read',label:'Leer',run:()=>{management.read(book);},primary:true},
       ...(book.demo?[]:[...(nativeCoverAssignment?[{id:'cover',icon:'cover',label:'Cambiar cubierta',run:()=>chooseCover(book),disabled:busy()}]:[]),{id:'move',icon:'move',label:'Mover a colección',run:()=>moveLocal(book),disabled:busy()},{id:'remove',icon:'remove',label:'Quitar del librero',run:()=>removeLocal(book),disabled:busy()}])
      ],
    });
  }
  search.addEventListener('input',()=>{navigation.setQuery(search.value);drawShelf();});
  clearSearch.onclick=()=>{clearFilter();drawShelf();};
  drawShelf();
  function destroy(){active=false;coverPrompt?.close();dialog?.close();searchHead.remove();progressView.destroy();onClose();unmountLocal?.();unmountLocal=null;}
  input.onchange=()=>{const files=Array.from(input.files||[]);input.value='';if(files.length)workflow.startLocal(files);};
  return Object.freeze({refresh:refreshShelf,destroy});
}
