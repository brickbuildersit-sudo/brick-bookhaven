import {ARTIFACTS,DECOR_BY_ID} from './decor-catalog.mjs';
import {CAT_REST_HEIGHT} from './actor-polish.mjs';
import {perspectiveForCat} from './scene-world.mjs';
// Declarative actions and projected anchors. All effects are caller commands.
export function createRoomActions({layout,getConfig,getActors,getWindow,hasClip,pairApproved,drinkApproved,isActorBusy,cupVisible,contextCanPage,decorSpec,commands}){
function mushuActions(route){
 return {title:'Mushu',actions:[
  {id:'pet',icon:'pet',label:pairApproved()?'Acariciar a Mushu':'Llamar a Mushu',description:pairApproved()?'Mushu se acerca antes de que Massiel lo acaricie.':'Mushu responde con un maullido; la toma conjunta de la caricia está pendiente.',enabled:!isActorBusy()&&!route&&(hasClip('mushu/ask')||hasClip('mushu/pet')),run:commands.pet},
  {id:'cat-info',icon:'cat',label:'Conocer a Mushu',run:commands.catInfo}]};
}
function coffeeActions(){
 return {title:'Taza de café',actions:[
  {id:'drink',icon:'drink',label:'Tomar café',enabled:drinkApproved()&&!isActorBusy(),description:drinkApproved()?'':'Animación de Massiel pendiente',run:commands.tea},
  {id:'steam',icon:'steam',label:'Observar vapor',description:'El café aún está caliente.',run:commands.warmCup}]};
}
function windowActions(){

  const ws=getWindow();
  return {title:'Ventana',actions:[
   {id:'window-toggle',icon:ws.target?'window-close':'window-open',label:ws.closePending?'Esperando que pase la snitch':ws.target?'Cerrar ventana':'Abrir ventana',description:ws.flight==='inside'&&!ws.target?'Abre el cristal; después podrás liberar la snitch.':'Abre o cierra el cristal de la sala.',enabled:ws.canToggle,run:commands.toggleWindow},
   ...(ws.flight==='inside'?[{id:'snitch-release',icon:'snitch',label:'Liberar snitch',description:'La esfera sale solo cuando tú lo decides.',enabled:ws.canRelease,run:commands.releaseSnitch}]:[]),
   {id:'window-look',icon:'landscape',label:'Mirar por la ventana',description:hasClip('massiel/look')?'Massiel observa el paisaje.':'Animación de Massiel pendiente; abre para ver la noche.',enabled:ws.openForView&&hasClip('massiel/look')&&!isActorBusy(),run:commands.look}
  ]};
}
function massielActions(){
 return {title:'Massiel',actions:[
  {id:'read',icon:'read',label:'Seguir leyendo',run:commands.read},
  {id:'page',icon:'page',label:'Pasar página',enabled:hasClip('massiel/page')&&!isActorBusy()&&contextCanPage(),run:commands.page},
  {id:'audio',icon:'audio',label:'Escuchar audiolibro',run:commands.audio},
  {id:'wardrobe',icon:'wardrobe',label:'Cambiar vestuario',run:commands.wardrobe}
 ]};
}
function actionsFor(id){
 const {route}=getActors();
 switch(id){
  case 'library': return {title:'Librero',actions:[{id:'open-library',icon:'read',label:'Abrir biblioteca',run:commands.openLibrary}]};
  case 'mushu': return mushuActions(route);
  case 'coffee': return cupVisible()?coffeeActions():null;
  case 'telescope': return getConfig().telescope?{title:'Telescopio',actions:[{id:'observe',icon:'telescope',label:'Observar',description:'Ver el paisaje nocturno.',run:commands.observe},{id:'constellations',icon:'star',label:'Descubrir constelaciones',run:commands.constellations}]}:null;
  case 'window': return getConfig().window?windowActions():null;
  case 'fireplace': return {title:'Chimenea',actions:[{id:'fire-toggle',icon:getConfig().fire?'extinguish':'fire',label:getConfig().fire?'Apagar fuego':'Encender fuego',run:commands.toggleFire}]};
  case 'chair': return getConfig().chair?{title:'Sillón',actions:[{id:'read-chair',icon:'read',label:'Leer tranquilamente',run:commands.read},{id:'chair-cat',icon:'chair',label:'Invitar a Mushu al sillón',description:'Recorrido en profundidad pendiente',enabled:false}]}:null;
  case 'massiel': return massielActions();
  default: return null;
 }
}
// One registry of live object anchors and configured actions. Positions are
// scene coordinates; moving Mushu follows its own projected position.
const CONTEXT_OBJECTS=['massiel','mushu','fireplace','window','telescope','chair','coffee','library',...ARTIFACTS.map(i=>i.id)];
function contextSpec(id){const {cat}=getActors();
 if(DECOR_BY_ID[id]&&id!=='chair'&&id!=='telescope')return decorSpec(id)||null;
 const info=actionsFor(id);if(!info)return null;
 const tel=layout.telescope,chair=layout.chair;
 const anchors={
  massiel:{x:262,y:305,preferred:0,icon:'person'},
  library:{x:433,y:117,preferred:180,icon:'read'},
  mushu:{x:cat.x+12,y:cat.visualY-CAT_REST_HEIGHT*perspectiveForCat(cat.y,cat.onChair)-10,preferred:-90,icon:'cat'},
  fireplace:{x:42,y:158,preferred:0,icon:getConfig().fire?'fire':'extinguish'},
  window:{x:315,y:101,preferred:90,icon:getWindow().target?'window-close':'window-open'},
  telescope:{x:tel.x-7,y:tel.y-tel.height*.72,preferred:180,icon:'telescope'},
  chair:{x:chair.x-20,y:chair.y-chair.height*.68,preferred:180,icon:'chair'},
  coffee:{x:63,y:365,preferred:0,icon:'drink'}
 };
 const a=anchors[id];return a?{id,...info,...a}:null;
}
function contextObjects(){return CONTEXT_OBJECTS.map(contextSpec).filter(Boolean);}

return Object.freeze({contextSpec,contextObjects});
}