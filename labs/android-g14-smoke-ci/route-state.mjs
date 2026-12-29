// Read-only actual app DOM witnesses. Finite values only; no product state mutation.
export function routeDecision(s){
 if(s?.surface==='ROOM')return 'OPEN_LIBRARY';
 if(s?.surface!=='LIBRARY')return 'WAIT_SURFACE';
 if(s.shelves!==1||s.moons!==1)return 'WAIT_SHELF';
 if(!['ready','inspecting'].includes(s.phase))return 'WAIT_TRANSITION';
 if(s.phase==='inspecting'){
  if(s.doors!=='open'||s.selectedFixture!==1||s.inspectionFixture!==1||s.readVisible>1)return 'REFUSE_OTHER_SELECTION';
  return s.readVisible===1?'PREVIEW_READY':'WAIT_MENU';
 }
 if(s.selectedFixture!==0||s.inspectionFixture!==0)return 'REFUSE_INCONSISTENT';
 if(s.doors==='closed'&&s.moonExpanded===false&&s.moonVisible===1)return 'OPEN_MOON';
 if(s.doors!=='open'||s.moonExpanded!==true)return 'REFUSE_INCONSISTENT';
 if(s.titleVisible===1&&s.titleTotal===1)return 'OPEN_TITLE';
 if(s.titleTotal>1||s.titleVisible>1)return 'REFUSE_AMBIGUOUS';
 if(s.titleTotal===1)return 'WAIT_TITLE';
 if(s.searchVisible===1&&s.searchInputVisible===0)return 'OPEN_SEARCH';
 if(s.searchInputVisible===1&&s.searchEmpty===true)return 'TYPE_SEARCH';
 if(s.searchInputVisible===1&&s.searchExact===true)return 'WAIT_TITLE';
 return 'REFUSE_UNKNOWN_SEARCH';
}
export function navigationProbe(win=window){
 const d=win.document,p=d.querySelector('#sheet');
 const visible=n=>{if(!n||n.disabled||n.getAttribute('aria-disabled')==='true'||n.closest('[hidden],[inert]'))return false;const r=n.getBoundingClientRect(),s=win.getComputedStyle(n),x=r.x+r.width/2,y=r.y+r.height/2;return r.width>10&&r.height>10&&x>0&&y>0&&x<win.innerWidth&&y<win.innerHeight&&s.visibility==='visible'&&s.display!=='none'&&Number(s.opacity)>0&&n.contains(d.elementFromPoint(x,y))};
 const select=(root,q)=>[...(root?.querySelectorAll(q)||[])];
 const library=p?.dataset.panel==='library'&&p.querySelector('#sheetTitle')?.textContent.trim()==='Biblioteca';
 if(p?.hidden===true)return {surface:'ROOM'};
 if(!library||p.hidden)return {surface:'OTHER'};
 const shelves=select(p,'section.physical-shelf[aria-label="Librero local"]'),s=shelves.length===1?shelves[0]:null;
 const phases=['loading','door-opening','door-closing','extracting','return-menu','returning','book-opening','book-closing','arriving','ready','inspecting','book-open','unavailable'];
 const moons=select(s,'button[aria-label="Luna del librero"]'),moon=moons.length===1?moons[0]:null;
 const titles=select(s,'button[aria-label="Abrir ficha de new PDF fixture"]'),selection=select(s,'button[aria-label="Abrir ficha de new PDF fixture"][aria-expanded="true"]');
 const fronts=select(s,'.physical-shelf-front[aria-label="Girar new PDF fixture con flechas; también puedes deslizar."] .physical-book-object[data-location="inspection"]');
 const search=select(p,'input[type="search"][aria-label="Buscar un libro"]');
 return {surface:'LIBRARY',shelves:shelves.length,moons:moons.length,phase:phases.includes(s?.dataset.phase)?s.dataset.phase:'unknown',doors:['closed','open'].includes(s?.dataset.doors)?s.dataset.doors:'unknown',
 moonExpanded:moon?.getAttribute('aria-expanded')==='true'?true:moon?.getAttribute('aria-expanded')==='false'?false:null,moonVisible:moons.filter(visible).length,
 selectedFixture:selection.length,inspectionFixture:fronts.length,readVisible:select(s,'button[aria-label="Leer"]').filter(visible).length,
 titleTotal:titles.length,titleVisible:titles.filter(visible).length,searchVisible:select(p,'button[aria-label="Buscar en la biblioteca"]').filter(visible).length,searchInputVisible:search.filter(visible).length,
 searchEmpty:search.length===1&&search[0].value==='',searchExact:search.length===1&&search[0].value==='new PDF fixture'};
}

// Exact completion emitted only after localNext awaits animateArrival and localFinish.
export function importSettledProbe(win=window){
 const d=win.document,p=d.querySelector('#sheet'),s=p?.querySelector('section.physical-shelf[aria-label="Librero local"]'),strip=p?.querySelector('section.library-sync-strip[aria-label="Progreso de importación"]');
 const title=s?.querySelectorAll('button[aria-label="Abrir ficha de new PDF fixture"]');
 const r=title?.length===1?title[0].getBoundingClientRect():null;
 return {library:p?.hidden===false&&p.dataset.panel==='library',complete:strip?.dataset.complete==='true',oneNew:strip?.querySelector('.library-sync-title')?.textContent.trim()==='1 nuevo(s)',phase:s?.dataset.phase==='ready'?'READY':'NOT_READY',doors:s?.dataset.doors==='open'?'OPEN':'NOT_OPEN',exactTitleCount:title?.length??0,fixtureInViewport:!!(r&&r.width>10&&r.height>10&&r.right>0&&r.left<win.innerWidth&&r.bottom>0&&r.top<win.innerHeight)};
}
export function importSettled(s){return s?.library===true&&s.complete===true&&s.oneNew===true&&s.phase==='READY'&&s.doors==='OPEN'&&s.exactTitleCount===1&&s.fixtureInViewport===true}
