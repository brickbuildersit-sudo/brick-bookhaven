import {createDownloadSelection} from './library-download-use-case.mjs';
import {mountImportProgress} from './library-progress-view.mjs';
import {mountShelf} from './physical-shelf.mjs';
import {types,numberOf,typeOf} from './library-catalog-r49.mjs';
import {mountDriveSelection} from './library-drive-dialog-r49.mjs';
import {themedPrompt,chooseCollection,circularIcon,mobilePrompt} from './library-organize-r495.mjs';
import {actionIcon} from './radial-icons.mjs';

function el(tag,txt,cls){const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;}

export function mountLibraryScreen({body:b,panel,close,navigation,imports,libraryUseCases,getTheme,onRead,onCoverChanged,notify,onClose}){
  const head=panel.querySelector('.sheethead');
  const {driveLibrary,driveState,localState,localStart,localPause,localResume,localCancel,driveIndex,getCatalog,mergeSelection,getPending,recordPending,source,setSource,history}=imports;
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
  let unmountLocal,active=true,dialog=null,viewKind=null;
  const state=()=>localState().busy?{...localState(),source:'local'}:driveState().busy?{...driveState(),source:'drive'}:source()==='local'?{...localState(),source:'local'}:{...driveState(),source:'drive'};
  const busy=()=>localState().busy||driveState().busy;
  function syncFilter(){search.value=navigation.snapshot().query;tools.hidden=!search.value;}
  function clearFilter(){navigation.clearFilter();syncFilter();}
  const sourceFor=id=>driveLibrary.getCatalog().find(b=>b.id===id)||getCatalog().find(b=>b.id===id);
  const hasLocal=id=>driveIndex(id,sourceFor(id)?.legacyId)>=0;
  function runDrive(forceRefresh=false){
    if(dialog||localState().busy||driveState().busy)return;
    setSource('drive');
    const cached=driveState().connected&&['complete','legacy'].includes(driveState().catalogStatus);
    const liveCatalog=()=>driveLibrary.getCatalog();
    dialog=mountDriveSelection(panel,{getCatalog:()=>{const d=driveState();if(d.connected&&!d.busy&&['complete','legacy'].includes(d.catalogStatus))return liveCatalog();const map=new Map(getCatalog().map(b=>[b.id,b]));for(const b of liveCatalog())map.set(b.id,b);return [...map.values()];},getFolders:()=>driveLibrary.getFolders(),getState:()=>driveState(),alreadyLocal:hasLocal,canDownload:driveLibrary.canDownload,getLiveIds:()=>new Set(liveCatalog().map(b=>b.id)),getConstraints:driveLibrary.constraints,getPending,
      onConfirm:createDownloadSelection({
        canDownload:b=>driveLibrary.canDownload(b),isLocal:b=>driveIndex(b.id,b.legacyId)>=0,typeOf,
        mergeSelection,
        navigate:target=>{navigation.navigate(target);syncFilter();},
        startDownload:(eligible,options)=>driveLibrary.download(eligible,options),errorMessage:()=>driveState().message,
        recordPending
      }).confirm,
      onClose:()=>{dialog=null;if(['connecting','refreshing'].includes(driveState().phase))driveLibrary.cancel();nav.inert=false;shelfHost.inert=false;tools.inert=false;drawShelf();},
      onCancel:()=>driveLibrary.cancel(),onRetry:()=>{if(!busy())driveLibrary.startSync();}});
    nav.inert=true;shelfHost.inert=true;tools.inert=true;if(forceRefresh||!cached)driveLibrary.startSync();dialog?.render();
  }
  function resumeDrive(){
    const d=driveState(),gate=driveLibrary.constraints();
    if(d.networkPaused&&gate.network!=='wifi'){
      if(gate.network==='offline'){notify('Sin conexión.');return;}
      if(d.wifiOnly){notify('Conéctate a Wi-Fi para continuar.');return;}
      mobilePrompt(panel,d.remaining,d.pendingBytes,()=>driveLibrary.resume({allowMobile:true}));
    }else driveLibrary.resume();
  }
  function moveLocal(book){
    if(busy())return;const actual=navigation.resolve(book);if(!actual?.format)return;
    chooseCollection(panel,book,navigation.localBooks(),async path=>{
      libraryUseCases.move(actual,path);
      await unmountLocal?.returnBook({focus:false});navigation.select(null);drawShelf();notify('Libro movido a '+(path.map(p=>p.title).join(' / ')||'Sin colección')+'.');
    });
  }
  function removeLocal(book){
    if(busy())return;const actual=navigation.resolve(book);if(!actual?.format)return;
    const fromDrive=!!(actual.driveId||actual.driveIds?.length);
    themedPrompt(panel,{title:'Quitar del librero',detail:actual.title+'. '+(fromDrive?'Se eliminará la copia descargada; el archivo en Drive queda intacto.':'Se eliminará la copia de BookHaven. El archivo original no se modifica.')+' Se conserva el progreso cuando se reconoce el libro al reimportarlo.',icon:'remove',confirmIcon:'remove',confirmLabel:'Quitar copia local',onConfirm:async()=>{
      await unmountLocal?.returnBook({focus:false});const complete=await libraryUseCases.remove(actual);navigation.select(null);drawShelf();notify(complete?'Libro retirado del librero.':'Libro retirado; queda una limpieza de archivos locales pendiente.');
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

  const progressView=mountImportProgress({nodes:{badge,strip,sourceIcon,status,bar,percent,sub,controls},
    getDriveState:driveState,getState:state,history:history,icon:actionIcon,command:(source,id)=>{
      const local=source==='local';
      if(id==='resume')return local?localResume():resumeDrive();
      if(id==='pause')return local?localPause():driveLibrary.pause?.();
      return local?localCancel():driveLibrary.cancel?.();
    }});
  const displayProgress=()=>progressView.render();
  function placeholderState(){const s=state(),libraryQuery=navigation.snapshot().query;return {importing:!!s.busy&&!s.paused&&!s.pauseRequested&&!s.cancelRequested&&!libraryQuery,pendingCount:libraryQuery?0:Math.max(0,(s.total||0)-(s.done||0))};}
  async function refreshShelf(record=null,source=null){
    if(!active)return;displayProgress();dialog?.render();
    const view=currentView();if(view.kind===viewKind&&unmountLocal?.updateBooks){unmountLocal.updateBooks(view.entries,placeholderState());if(!dialog)updateNav(view);}else drawShelf();
    if(record&&!dialog){
      const item=navigation.importedItem(record,source,driveIndex);
      if(item&&!record.duplicate&&unmountLocal?.animateArrival){
       if(!currentView().entries.some(b=>b.id===item.id)&&!unmountLocal.getState?.().selectedId){navigation.navigate({type:item.type,path:(item.path||[]).map(p=>p.id),crumbs:(item.path||[]).map(p=>p.title)});syncFilter();drawShelf();}
       await unmountLocal.animateArrival(item.id);
      }
    }
  }
  function drawShelf(){
    if(!active)return;
    const initialOpen=unmountLocal?.getState?.().doorsOpen??false;
    const view=currentView(),{selection:librarySelection,path:libraryPath,type:libraryType}=navigation.snapshot();viewKind=view.kind;updateNav(view);
    unmountLocal?.();shelfHost.replaceChildren();displayProgress();
    unmountLocal=mountShelf(shelfHost,view.entries,{
      ...placeholderState(),label:'Librero local',radial:true,theme:getTheme(),getTheme,initialId:librarySelection,initialOpen,keepDoorsOpen:initialOpen,onSelect:navigation.select,
      collectionMode:view.kind==='collections',faceForward:view.kind==='issues'&&(libraryPath.length>0||libraryType==='Cómics'),rangePager:view.kind==='issues',localOnlyPager:true,issueNumber:numberOf,
      onCollection:group=>{navigation.enter(group);drawShelf();},
      cabinetActions:()=>[
        {id:'import-local',label:'Importar desde dispositivo',icon:'local',run:()=>{if(!busy())input.click();},disabled:busy()},
        {id:'import-drive',label:'Importar desde Drive',icon:'drive',run:()=>runDrive(),disabled:busy()},
        {id:'search',label:'Buscar un libro',icon:'search',run:searchToggle},
        {id:'refresh',label:'Actualizar catálogo Drive',icon:'refresh',run:()=>runDrive(true),visible:driveState().connected,disabled:busy()}
      ],
      describe:book=>{
        const kind=book.demo?'Cuento de Bookhaven':book.format?.toUpperCase()||'Archivo';
        const author=book.metadata?.author;
        return kind+(book.metadata?.series?' · '+book.metadata.series+(book.metadata.number?' #'+book.metadata.number:''):'')+(author?' · '+author:'')+(book.driveId||book.driveIds?.length?' · Copia local de Drive':'');
      },
      hasRear:book=>!!(book.coverBack && ['assigned','pdf-back-cover'].includes(book.coverBackKind)),
      onAssignCover:async(book,side,file)=>{
        const actual=navigation.resolve(book);if(!actual)throw Error('Libro no disponible.');
        const patch=await libraryUseCases.assignCover(actual,side,file);
        Object.assign(book,patch);onCoverChanged();
      },
      actions:book=>[
       {id:'read',icon:'read',label:'Leer',run:()=>{onRead(book);},primary:true},
       ...(book.demo?[]:[{id:'move',icon:'move',label:'Mover a colección',run:()=>moveLocal(book),disabled:busy()},{id:'remove',icon:'remove',label:'Quitar del librero',run:()=>removeLocal(book),disabled:busy()}])
      ],
    });
  }
  search.addEventListener('input',()=>{navigation.setQuery(search.value);drawShelf();});
  clearSearch.onclick=()=>{clearFilter();drawShelf();};
  drawShelf();
  function destroy(){active=false;dialog?.close();searchHead.remove();progressView.destroy();onClose();unmountLocal?.();unmountLocal=null;}
  input.onchange=()=>{const files=Array.from(input.files||[]);input.value='';if(files.length)localStart(files);};
  return Object.freeze({refresh:refreshShelf,destroy});
}
