/** Bookhaven R10: local pack contract, deliberately separate from room unlocks. */
export const PACK_STATE_KEY = 'bookhaven.visual-packs.v1';
export const BASE_PACK_ID = 'bookhaven-wizarding-base';
export const PARTS = Object.freeze(['room','wardrobe','decoration','ambience']);
const base = Object.freeze({
  id:BASE_PACK_ID, name:'Harry Potter', classification:'base', theme:'wizarding',
  summary:'Estilo base de la Sala de la Luna: torre de magia, atuendo de Massiel, mobiliario y ambiente nocturno.',
  picture:'/assets/market/wizarding-room.png',
  wardrobe:Object.freeze([Object.freeze({id:'gryffindor-base',name:'Atuendo de la Torre del León',picture:'/assets/massiel/front.png',active:true})]),
  decoration:Object.freeze([Object.freeze({id:'chair',name:'Sillón',asset:'/assets/props/chair_front.png'}),Object.freeze({id:'telescope',name:'Telescopio',asset:'/assets/props/telescope_3q.png'})]),
  highlights:Object.freeze(['Sala de la Luna','Atuendo de Massiel','Decoración','Ambiente nocturno']),
});
const preview = (id,name,theme,glyph,summary) => Object.freeze({id,name,theme,glyph,summary,classification:'reference'});
export const PACK_CATALOG = Object.freeze([
  base,
  preview('medieval','Medieval','medieval','✠','Sala de castillo, indumentaria de viajero, mobiliario de forja y ambiente de antorchas.'),
  preview('middle-earth','El Señor de los Anillos','forest','♧','Sala de refugio, prendas de viaje, detalles de bosque y ambiente de hogar.'),
  preview('anime','Anime','anime','✦','Sala estilizada, atuendo y objetos compatibles con el rig, y ambientación propia.'),
  preview('steampunk','Steampunk','steampunk','⚙','Sala mecánica, indumentaria de exploración, decoración de latón y ambientes de vapor.'),
]);

// This registration list is release-owned. The package contains no second complete
// bundle and this release has no renderer that can apply a different whole pack.
const PACKAGED_ASSETS = Object.freeze([]);
const VERIFIED_PACK_ADAPTERS = Object.freeze(Object.create(null));
const safeRef = path => typeof path === 'string'
  && /^\/assets\/packs\/[a-z0-9-]+(?:\/[A-Za-z0-9_.-]+)+$/.test(path)
  && !path.split('/').some(part=>part==='.'||part==='..');
const safeId = id => typeof id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
const release = (options={}) => ({
  catalog:options.catalog??PACK_CATALOG, assets:options.assets??PACKAGED_ASSETS,
  adapters:options.adapters??VERIFIED_PACK_ADAPTERS,
});

export function checkPack(id, options) {
  const c = release(options), pack = c.catalog.find(p=>p.id===id);
  if (!pack || !safeId(id)) return {ready:false,reason:'unknown-pack'};
  if (id===BASE_PACK_ID && pack.classification==='base') return {ready:true,base:true,pack};
  if (pack.classification!=='bundled') return {ready:false,reason:'reference-only',pack};
  if (!Number.isSafeInteger(pack.version)||pack.version<1) return {ready:false,reason:'invalid-version',pack};
  const prefix='/assets/packs/'+id+'/';
  for (const part of PARTS) {
    const refs=pack.assets?.[part];
    if (!Array.isArray(refs)||!refs.length)
      return {ready:false,reason:'missing-part',part,pack};
    if (!refs.every(ref=>safeRef(ref)&&ref.startsWith(prefix)&&c.assets.includes(ref)))
      return {ready:false,reason:'unverified-asset',part,pack};
  }
  if (!Object.hasOwn(c.adapters,id)||typeof c.adapters[id]?.apply!=='function')
    return {ready:false,reason:'no-renderer',pack};
  return {ready:true,base:false,pack};
}

export function readPackState(storage,options) {
  try {
    const state=JSON.parse(storage?.getItem(PACK_STATE_KEY)||'null');
    const checked=checkPack(state?.activeId,options);
    if (state?.schema===1&&checked.ready&&(checked.base||state.version===checked.pack.version))
      return {activeId:checked.pack.id};
  } catch { /* Unavailable or damaged storage: keep the shipped scene. */ }
  return {activeId:BASE_PACK_ID};
}

/**
 * The caller must only register complete compiled adapters. An adapter must stage
 * all four changes atomically and leave the scene unchanged on a failed apply.
 * It returns an explicit undo function for rollback if persistence fails.
 */
export function activatePack(id,storage,options) {
  const c=release(options), checked=checkPack(id,c);
  if (!checked.ready) return {ok:false,reason:checked.reason};
  const previous=readPackState(storage,c);
  if (previous.activeId===id) return {ok:true,activeId:id,unchanged:true};
  // R10 cannot transition away from or restore a custom skin in production;
  // a future integrated release must register an actual default-scene adapter too.
  if (!Object.hasOwn(c.adapters,id)||typeof c.adapters[id]?.apply!=='function')
    return {ok:false,reason:'no-renderer'};
  if (typeof storage?.setItem!=='function') return {ok:false,reason:'storage-unavailable'};
  let undo;
  try { undo=c.adapters[id].apply(checked.pack); }
  catch { return {ok:false,reason:'renderer-rejected'}; }
  if (typeof undo!=='function') return {ok:false,reason:'renderer-rejected'};
  try {
    storage.setItem(PACK_STATE_KEY,JSON.stringify({schema:1,activeId:id,version:checked.pack.version??0}));
  } catch {
    undo();
    return {ok:false,reason:'storage-unavailable'};
  }
  return {ok:true,activeId:id};
}

// One release-owned theme vocabulary for the market, wardrobe and decoration.
export function activePackItems(storage,options) {
  const c=release(options);
  const {activeId}=readPackState(storage,c);
  const pack=c.catalog.find(entry=>entry.id===activeId);
  return {pack,wardrobe:pack?.wardrobe??[],decoration:pack?.decoration??[]};
}
