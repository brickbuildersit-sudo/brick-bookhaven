import {fitTextPage,blockIntervals} from './reader-pagination.mjs';
import {visibleBlocks,sentenceSegments,locate} from './reader-document.mjs';
import {applyAudioInk} from './reader-ink.mjs';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const el=(tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!=null)x.textContent=text;return x;};

export function createTextReaderSurface({host,page,body,foot,doc,book,blocks,sourceMeta,session,getPrefs,getAudio,getSpoken}){
 const fixedSource=!!sourceMeta,segments=sentenceSegments(doc,{notes:true}),byBlock=new Map();
 const inkOrder=new Map(doc.blocks.map((b,i)=>[b.id,i]));
 for(const segment of segments){if(!byBlock.has(segment.block))byBlock.set(segment.block,[]);byBlock.get(segment.block).push(segment);}
 function followSpoken(){const n=body.querySelector('.rv2-speaking');if(!n)return;const rect=n.getBoundingClientRect(),view=body.getBoundingClientRect();if(rect.top<view.top+12||rect.bottom>view.bottom-12)body.scrollTop+=rect.top-view.top-Math.min(80,view.height*.22);}
 function scrollAnchor(anchor){if(!fixedSource||!anchor?.block)return;const block=[...body.querySelectorAll('[data-block]')].find(n=>n.dataset.block===anchor.block);if(!block)return;const span=[...block.querySelectorAll('span[data-start]')].find(n=>Number(n.dataset.end)>Number(anchor.offset||0))||block;body.scrollTop+=span.getBoundingClientRect().top-body.getBoundingClientRect().top;}
 function blockNode(b,start,end){
  const n=el(b.kind==='heading'?'h2':b.kind==='note'||b.kind==='annotation'?'aside':'p','rv2-block rv2-'+b.kind);
  n.dataset.block=b.id;n.dataset.start=String(start);n.tabIndex=-1;
  // Sentence and annotation segmentation without HTML injection.
  for(const interval of blockIntervals(b,start,end,session.readModel.notes,byBlock.get(b.id)||[],getSpoken())){
   const span=el('span',null,interval.text);span.dataset.start=String(interval.start);span.dataset.end=String(interval.end);
   if(interval.highlight)span.classList.add('rv2-highlight');
   if(interval.speaking)span.classList.add('rv2-speaking');
   n.append(span);
  }
  return n;
 }
 function fitFixedSource(){
   const scroll=body.scrollTop;body.replaceChildren();session.setNext(null);
   for(const b of doc.blocks)if(b.text){const n=blockNode(b,0,b.text.length);if(b.kind==='page-number'&&b.text.trim()===String(sourceMeta.page))n.hidden=true;body.append(n);}
   if(!sourceMeta.hasText){const notice=el('p','rv2-no-text','Esta página no tiene texto narrable. Puedes verla en el PDF original.');body.append(notice);}
   body.scrollTop=scroll;foot.textContent='Pág. '+sourceMeta.page+' / '+sourceMeta.total+' (original)';host.dataset.progress=String(Math.floor(sourceMeta.page/sourceMeta.total*100));host.dataset.block=session.position().block||'';
 }
 function fit(){
  const active=body.ownerDocument.activeElement;
  if(active?.parentElement===body&&active.matches('.rv2-block[data-block]'))body.focus({preventScroll:true});
  if(fixedSource){fitFixedSource();return;}
  body.replaceChildren();
  session.setNext(fitTextPage(blocks,session.position(),Math.max(80,body.clientHeight),{
   append:(block,start,end)=>body.append(blockNode(block,start,end)),
   removeLast:()=>body.lastElementChild?.remove(),
   height:()=>body.scrollHeight,
   count:()=>body.childElementCount
  }));
  const pos=session.position(),b=locate(doc,pos),fraction=((b?.offset||0)+(pos.offset||0))/Math.max(1,doc.length),percent=Math.min(100,Math.max(0,Math.round((sourceMeta?(sourceMeta.page-1+fraction)/sourceMeta.total:fraction)*100)));
  foot.textContent=book.title+' · '+(sourceMeta?'Pág. '+sourceMeta.page+' / '+sourceMeta.total+' (original) · ':b?.sourcePage?'Pág. '+b.sourcePage+' (original) · ':'')+percent+' %';
  host.dataset.progress=String(percent);host.dataset.block=pos.block||'';
 }
 function updateMagic(){
  const nodes=[...body.children],prefs=getPrefs(),audio=getAudio(),spoken=getSpoken(),activeInk=Boolean(audio&&spoken&&prefs.audioEnchanted);
  host.dataset.audioInk=String(activeInk);
  applyAudioInk(nodes,activeInk?spoken:null,inkOrder,byBlock,{notes:prefs.notes});
  if(audio||fixedSource||!prefs.enchanted){for(const n of nodes)delete n.dataset.magic;return;}
  const index=clamp(session.magicIndex(),0,Math.max(0,nodes.length-1));
  nodes.forEach((n,i)=>{const state=i<index?'past':i>index?'future':'current';if(n.dataset.magic!==state)n.dataset.magic=state;});
 }
 function render(){fit();updateMagic();}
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
 function hasSegment(s){return [...body.querySelectorAll('[data-block]')].some(n=>n.dataset.block===s.block&&Number(n.dataset.start)<=s.start&&Number(n.dataset.start)+n.textContent.length>s.start);}
 function paintSegment(s){for(const span of body.querySelectorAll('span[data-start]')){const n=span.closest('[data-block]');span.classList.toggle('rv2-speaking',n?.dataset.block===s.block&&s.start<Number(span.dataset.end)&&s.end>Number(span.dataset.start));}updateMagic();}
 function apply(){const prefs=getPrefs();host.dataset.enchanted=String(prefs.enchanted);host.dataset.theme=prefs.theme;host.style.setProperty('--rv2-size',prefs.size+'px');host.style.setProperty('--rv2-space',String(prefs.spacing));host.style.setProperty('--rv2-margin',prefs.margin+'px');host.style.setProperty('--rv2-brightness',String(prefs.brightness));}
 return Object.freeze({fit,updateMagic,render,sourceSnapshot,followSpoken,scrollAnchor,hasSegment,paintSegment,apply,paragraphCount:()=>body.childElementCount,text:()=>body.textContent});
}
