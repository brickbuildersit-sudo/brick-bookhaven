import {mountBookCovers} from './book-covers.mjs';
const node=(tag,text,style)=>{const t=document.createElement(tag);if(text)t.textContent=text;if(style)t.className=style;return t;};
const tones=['burgundy','pine','navy','umber','plum','teal'];
function tone(value){return tones[Array.from(value||'').reduce((n,s)=>n+s.codePointAt(0),0)%tones.length];}
const format=b=>b.demo?'Cuento':b.format?.toUpperCase()||'PDF';
function facsimile(book,{rear=false,preview}={}){
  const cover=node('span',null,'shelf-cover');
  cover.dataset.tone=tone(book.title);
  const label=node('span',book.title,'shelf-cover-title');
  const mark=node('span',rear?'✧':'✦','shelf-cover-mark');
  mark.setAttribute('aria-hidden','true');
  cover.append(mark,label,node('span',format(book),'shelf-format'));
  const looks=book.pdfKey||book.coverFront||book.coverBack||book.coverKey;
  if((looks&&(!rear||book.pdfKey||book.coverBack))||preview){
    const art=node('span',null,'shelf-cover-art');
    cover.append(art);
    const cleanup=looks?mountBookCovers(art,book,{rear}):preview(art,book,{rear});
    return {cover,cleanup};
  }
  return {cover,cleanup:()=>{}};
}
function action(text,fn,{primary=false,disabled=false}={}){
  const b=node('button',text,primary?'shelf-action is-primary':'shelf-action');b.type='button';b.disabled=disabled;b.onclick=fn;return b;
}
let serial=0;
export function mountShelf(host,books,{label,describe,actions,pageSize=12,preview,hasRear,requestPreview,initialId,onSelect}){
  const id='book-shelf-'+(++serial);
  const region=node('section',null,'book-shelving');region.setAttribute('aria-label',label);
  const board=node('div',null,'shelf-board');
  const detail=node('section',null,'shelf-detail');detail.id=id;detail.hidden=true;
  const pages=node('div',null,'shelf-pagination');
  region.append(board,detail,pages);host.append(region);
  const start=initialId?books.findIndex(book=>book.id===initialId):-1;
  let page=Math.floor(Math.max(0,start)/pageSize),selected=start,coverCleanups=[],detailCleanup,expandedCleanup;
  function select(i,{scroll=true}={}){
    selected=selected===i?-1:i;onSelect?.(books[selected]?.id??null);drawDetail(scroll);
  }
  function drawDetail(scroll){
    expandedCleanup?.();expandedCleanup=null;detailCleanup?.();detail.replaceChildren();detail.hidden=selected<0;
    [...board.children].forEach((b,i)=>b.setAttribute('aria-expanded',String(page*pageSize+i===selected)));
    if(selected<0)return;
    const book=books[selected], heading=node('h4',book.title,'shelf-detail-title');heading.id=id+'-title';
    detail.setAttribute('aria-labelledby',heading.id);
    const meta=node('p',describe(book),'shelf-detail-meta');
    const coverHost=node('div',null,'shelf-detail-cover');
    const text=node('div',null,'shelf-detail-text');
    text.append(heading,meta);
    const controls=node('div',null,'shelf-actions');
    for(const {label:labelText,run,primary,disabled} of actions(book))controls.append(action(labelText,run,{primary,disabled}));
    text.append(controls);detail.append(coverHost,text);
    let rear=false;
    const fillCover=()=>{detailCleanup?.();coverHost.replaceChildren();const view=facsimile(book,{rear,preview});detailCleanup=view.cleanup;coverHost.append(view.cover);};
    fillCover();
    if(book.pdfKey||book.coverBack||hasRear?.(book)){
      const flip=action(book.coverBack?'Contraportada':'Última página',()=>{
        rear=!rear;fillCover();
        flip.textContent=rear?'Portada':book.coverBack?'Contraportada':'Última página';
        flip.setAttribute('aria-pressed',String(rear));
      });
      flip.classList.add('shelf-flip');flip.setAttribute('aria-pressed','false');
      text.append(flip);
    }
    if(requestPreview){
      const request=action('Ver cubiertas',()=>{
        const gallery=node('div',null,'shelf-cover-gallery');
        const status=node('p','Buscando primera y última página…','shelf-detail-meta');
        status.setAttribute('role','status');
        const makeSide=label=>{const figure=node('figure');figure.hidden=true;const art=node('div',null,'shelf-preview-side');figure.append(art,node('figcaption',label));gallery.append(figure);return {figure,art};};
        const front=makeSide('Primera página'),rear=makeSide('Última página');
        gallery.append(status);detail.append(gallery);request.disabled=true;
        const observer=new MutationObserver(()=>{
          front.figure.hidden=!front.art.querySelector('img');rear.figure.hidden=!rear.art.querySelector('img');
          if(!front.figure.hidden||!rear.figure.hidden)status.textContent='';
        });
        observer.observe(gallery,{childList:true,subtree:true});
        const timer=setTimeout(()=>{if(front.figure.hidden&&rear.figure.hidden)status.textContent='No se pudo obtener una vista previa de este PDF.';},25000);
        expandedCleanup=()=>{observer.disconnect();clearTimeout(timer);};
        if(!requestPreview(front.art,book,rear.art)){expandedCleanup();status.textContent='La vista de cubiertas no está disponible para este libro.';}
        if(gallery.isConnected)gallery.scrollIntoView({block:'nearest',behavior:'instant'});
      });
      request.classList.add('shelf-flip');text.append(request);
    }
    if(scroll)requestAnimationFrame(()=>{if(detail.isConnected&&!detail.hidden)detail.scrollIntoView({block:'nearest',behavior:'instant'});});
  }
  function drawPage(){
    for(const cleanup of coverCleanups)cleanup();
    coverCleanups=[];board.replaceChildren();pages.replaceChildren();
    for(let i=page*pageSize;i<Math.min(books.length,(page+1)*pageSize);i++){
      const book=books[i];
      const tile=node('button',null,'shelf-book');tile.type='button';
      tile.setAttribute('aria-label','Abrir ficha de '+book.title);
      tile.setAttribute('aria-controls',id);tile.setAttribute('aria-expanded','false');
      const art=facsimile(book,{preview});tile.append(art.cover);coverCleanups.push(art.cleanup);
      tile.onclick=()=>select(i);board.append(tile);
    }
    if(books.length>pageSize){
      const last=Math.ceil(books.length/pageSize)-1;
      pages.append(action('‹',()=>{page--;selected=-1;onSelect?.(null);drawPage();},{disabled:page===0}),
        node('span',`${page+1} / ${last+1}`),
        action('›',()=>{page++;selected=-1;onSelect?.(null);drawPage();},{disabled:page>=last}));
      pages.firstElementChild.setAttribute('aria-label','Página anterior del librero');
      pages.lastElementChild.setAttribute('aria-label','Página siguiente del librero');
    }
    drawDetail(false);
  }
  drawPage();
  return ()=>{for(const cleanup of coverCleanups)cleanup();detailCleanup?.();expandedCleanup?.();};
}
