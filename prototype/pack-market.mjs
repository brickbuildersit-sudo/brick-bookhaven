import {PACK_CATALOG,BASE_PACK_ID,checkPack,readPackState} from './pack-catalog.mjs';
const item = (tag,text,classes) => {
  const el=document.createElement(tag);
  if (text) el.textContent=text;
  if (classes) el.className=classes;
  return el;
};
const parts=['Sala','Vestuario','Decoración','Ambiente'];
function pill(label) { return item('span',label,'pack-pill'); }
function card(pack,active,onRoom,release,select) {
  const ref=pack.classification==='reference', readiness=checkPack(pack.id,release);
  const el=item('article',null,'pack-card');
  el.dataset.packId=pack.id;
  el.dataset.packState=ref?'reference':readiness.base?'base':readiness.ready?'bundled':'not-available';
  const picture=item('div',null,'pack-art');
  picture.dataset.theme=pack.theme;
  if (pack.picture) {
    const image=item('img');
    image.src=pack.picture;
    image.alt='Sala de la Luna, estilo mágico base de Bookhaven';
    image.decoding='async';
    picture.append(image);
  } else {
    const glyph=item('span',pack.glyph,'pack-glyph');
    glyph.setAttribute('aria-hidden','true');
    picture.append(glyph,item('small','Referencia visual · no incluida','pack-art-label'));
  }
  picture.append(item('span',ref?'Pendiente':active?'Activo · incluido':'Incluido','pack-badge'));
  const content=item('div',null,'pack-body');
  content.append(item('h3',pack.name),item('p',pack.summary));
  const list=item('div',null,'pack-pills');
  (pack.highlights||parts).forEach(label=>list.append(pill(label)));
  content.append(list);
  if (ref) {
    const unavailable=item('button','No disponible en este prototipo','pack-action');
    unavailable.type='button'; unavailable.disabled=true;
    content.append(unavailable);
  } else if (active&&pack.id===BASE_PACK_ID) {
    const link=item('button','Ver en la Sala de la Luna','pack-action');
    link.type='button'; link.onclick=onRoom;
    content.append(link);
  } else if(readiness.ready){
    const action=item('button',active?'Ver en la sala':'Activar pack','pack-action');action.type='button';
    action.onclick=()=>{if(active){onRoom();return;}const result=select?.(pack.id);if(!result?.ok)action.textContent='No se pudo activar';};content.append(action);
  }
  el.append(picture,content);
  return el;
}
export function buildPackMarket(onRoom,{release,select}={}) {
  let storage;
  try { storage=window.localStorage; } catch { /* The scene remains unchanged. */ }
  const active=readPackState(storage,release).activeId;
  const catalog=release?.catalog??PACK_CATALOG;
  const section=item('section',null,'pack-market');
  section.id='visual-pack-market';
  section.setAttribute('aria-labelledby','visual-pack-title');
  const title=item('h2','Packs de estilo');
  title.id='visual-pack-title';
  section.append(title,item('p','El mercado reúne packs completos: sala, objetos, vestuario, recursos visuales y ambiente. Los atuendos de Massiel se consultan en Vestuario, no se compran por separado.'));
  const base=catalog.find(p=>p.id===BASE_PACK_ID);
  section.append(card(base,active===base.id,onRoom,release,select));
  catalog.filter(p=>p.classification==='bundled').forEach(p=>section.append(card(p,active===p.id,onRoom,release,select)));
  const refs=item('details',null,'pack-previews');
  refs.append(item('summary','Ver temas en preparación'));
  const grid=item('div',null,'pack-grid');
  catalog.filter(p=>p.classification==='reference').forEach(p=>grid.append(card(p,false,onRoom,release,select)));
  refs.append(grid);
  section.append(refs);
  return section;
}
