import {emitSound} from './sound-mixer.mjs';
import {mountEnchantment,centerThumb} from './enchantment-vfx.mjs';
// R17 - wardrobe belongs to the current thematic pack, never a separate purchase.
export const OUTFIT_KEY='bookhaven.wardrobe.v1';
export const WIZARD_OUTFITS=Object.freeze([
 {id:'gryffindor-base',name:'Gryffindor',sub:'Coraje y determinación',picture:'/assets/wardrobe/gryffindor.png',tone:'#c65f42',material:'red',playable:true},
 {id:'ravenclaw',name:'Ravenclaw',sub:'Ingenio y sabiduría',picture:'/assets/wardrobe/ravenclaw.png',tone:'#6fa1d3',material:'blue',playable:true},
 {id:'hufflepuff',name:'Hufflepuff',sub:'Lealtad y paciencia',picture:'/assets/wardrobe/hufflepuff.png',tone:'#d6ae46',material:'gold',playable:true},
 {id:'slytherin',name:'Slytherin',sub:'Ambición y astucia',picture:'/assets/wardrobe/slytherin.png',tone:'#70af8b',material:'green',playable:true},
 {id:'casual',name:'Ropa de descanso',sub:'Suéter tejido y pantalones',picture:'/assets/wardrobe/casual.png',tone:'#d9bd92',playable:true}
].map(Object.freeze));
export const BASE_OUTFIT=WIZARD_OUTFITS[0].id;
export function readOutfit(storage, wardrobe=WIZARD_OUTFITS){
 try{const id=storage.getItem(OUTFIT_KEY);if(wardrobe.some(x=>x.id===id&&x.playable))return id;}catch{}
 return BASE_OUTFIT;
}
export function equipOutfit(id,storage,wardrobe=WIZARD_OUTFITS){
 const outfit=wardrobe.find(x=>x.id===id);
 if(!outfit?.playable)return {ok:false,reason:'missing-animation'};
 try{storage.setItem(OUTFIT_KEY,id);return {ok:true,id};}catch{return {ok:false,reason:'storage-unavailable'};}
}
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
export function mountWardrobe(root,{wardrobe,activeId,onEquip}){
 const stage=make('section','enchanted-dressing');
 const intro=make('p','wardrobe-kicker','EL ARMARIO ENCANTADO');
 const display=make('div','enchanted-mirror'), canvas=make('canvas','wardrobe-vfx');canvas.setAttribute('aria-hidden','true');
 const caption=make('div','wardrobe-caption'),name=make('h3'),sub=make('p');caption.append(name,sub);
 display.append(canvas,caption);
 const racks=make('div','wardrobe-rack');racks.setAttribute('aria-label','Atuendos del pack');
 const equip=make('button','wardrobe-equip');equip.type='button';
 const status=make('p','wardrobe-status');status.setAttribute('role','status');
 stage.append(intro,display,racks,equip,status);root.append(stage);
 let chosen=wardrobe.find(o=>o.id===activeId)||wardrobe[0], busy=false, selectSerial=0;
 const buttons=new Map();
 const enchantment=mountEnchantment(canvas,chosen,{onState:state=>{if(state==='equip')emitSound('wardrobe:cast',{durationMs:1250});}});
 const refresh=()=>{
  stage.style.setProperty('--house',chosen.tone);name.textContent=chosen.name;sub.textContent=chosen.sub;
  for(const o of wardrobe){const b=buttons.get(o.id);b.setAttribute('aria-pressed',String(o.id===chosen.id));b.dataset.equipped=String(o.id===activeId);b.querySelector('small').textContent=o.id===activeId?'Equipado':o.playable?'Disponible':'Próximamente';}
  equip.disabled=chosen.id===activeId||!chosen.playable||busy;equip.textContent=chosen.id===activeId?'Atuendo equipado':chosen.playable?'Encantar atuendo':'Ropa de descanso · vista previa';
  status.textContent=chosen.playable?(chosen.id==='casual'?'Ropa de descanso, tapiz de lino y menú neutro. La lectura ambiental está animada; los gestos nuevos se habilitarán cuando sus tomas sean aprobadas.':'Las túnicas conservan sus animaciones al cambiar de casa.'):'Vista animada del conjunto. Para equiparlo faltan los movimientos de Massiel.';
 };
 for(const outfit of wardrobe){
  const b=make('button','wardrobe-choice');b.type='button';b.style.setProperty('--accent',outfit.tone);b.setAttribute('aria-label',outfit.name);
  const im=make('img');im.src=outfit.picture;im.alt='';centerThumb(im,outfit).catch(()=>{});
  b.append(im,make('strong',null,outfit.name),make('small'));racks.append(b);buttons.set(outfit.id,b);
  b.addEventListener('click',async()=>{
   if(busy||chosen.id===outfit.id)return;
   const ticket=++selectSerial;const ok=await enchantment.select(outfit).catch(()=>false);
   if(ok&&ticket===selectSerial&&stage.isConnected){chosen=outfit;refresh();}
  });
 }
 equip.addEventListener('click',async()=>{
  if(busy||!chosen.playable||chosen.id===activeId)return;
  busy=true;equip.disabled=true;status.textContent='Encantando el atuendo…';const id=chosen.id;
  let outcome=false;
  try{
   await enchantment.cast();
   const result=await onEquip(id);outcome=!!result?.ok;
   if(outcome)activeId=id;
  }finally{busy=false;if(stage.isConnected){refresh();status.textContent=outcome?chosen.name+' equipado. Vuelve a la sala para verlo.':'No se pudo equipar. Se conservó el atuendo anterior.';}}
 });
 refresh();
 return stage;
}
