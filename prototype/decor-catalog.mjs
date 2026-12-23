/** R32 physical placement contract. Scene projection is fixed at 480×570.
 * Each approved mounting surface is distinct. Ground coordinates are feet;
 * wall coordinates are the bottom of the complete fixture. Dimensions are
 * projected world units, calibrated against Massiel, chair and telescope. */
const item=(id,name,category,asset,icon,anchors,actions)=>Object.freeze({id,name,category,asset,icon,anchors:Object.freeze(anchors),actions:Object.freeze(actions)});
const anchor=(id,x,y,height,maxWidth,surface,cm,footprint=null)=>Object.freeze({id,x,y,height,maxWidth,surface,cm,footprint:footprint&&Object.freeze(footprint)});
export const DECOR_DEPTH=Object.freeze({backWall:232,backFurniture:263,walkMin:288});
const A=Object.freeze({
 portrait:anchor('portrait-stone',144,144,80,34,'left-stone',40),
 time:anchor('time-stone-shelf',145,195,32,31,'left-stone',8),
 hat:anchor('hat-pillar-ground',190,243,104,50,'rear-floor',112,[167,232,213,243]),
 map:anchor('map-lectern-ground',249,263,87,59,'rear-floor',85,[227,253,271,263]),
 pensieve:anchor('pensieve-pillar-ground',319,266,92,59,'rear-floor',85,[295,253,343,266]),
 wand:anchor('wand-cabinet-side',465,104,17,27,'cabinet-side',30),
 broom:anchor('broom-cabinet-side',465,236,125,26,'cabinet-side',120)
});
export const DECOR_ITEMS=Object.freeze([
 item('chair','Sillón','furniture','props/chair_front','chair',[anchor('chair',111,405,175,163,'floor',90)],['read-chair','chair-cat']),
 item('telescope','Telescopio','furniture','props/telescope_3q','telescope',[anchor('telescope',405,295,134,91,'floor',120)],['observe','constellations']),
 item('sorting-hat','Sombrero Seleccionador','magic','decor32/hat-idle','hat',[A.hat],['sort','hat-story']),
 item('portrait','Retrato parlante','wall','decor32/portrait-frame','portrait',[A.portrait],['portrait-talk','portrait-wave','portrait-leave','portrait-return']),
 item('time-turner','Giratiempo','magic','decor32/time-pendant','clock',[A.time],['turn-time','restore-time']),
 item('wand','Varita','magic','decor32/wand-body','wand',[A.wand],['lumos','nox','accio']),
 item('broom','Escoba','furniture','decor32/broom-upright','broom',[A.broom],['broom-float','broom-land']),
 item('map','Mapa del Merodeador','magic','decor32/map-open','map',[A.map],['map-reveal','map-hide']),
 item('pensieve','Pensadero','magic','decor32/pensieve-base','memory',[A.pensieve],['memory-view','memory-swirl'])
]);
export const ARTIFACTS=Object.freeze(DECOR_ITEMS.slice(2));
export const DECOR_BY_ID=Object.freeze(Object.fromEntries(DECOR_ITEMS.map(x=>[x.id,x])));
export const DECOR_ASSETS=Object.freeze([...new Set([...ARTIFACTS.map(i=>i.asset),
 ...['hat-talk','hat-pillar','lectern','map-folded','map-half','pensieve-water','witch-idle','witch-talk','witch-turn','time-shelf','time-ring','wand-mount','broom-hook'].map(k=>'decor32/'+k)])]);
const OLD=Object.freeze({'sorting-hat':['banner-below','window-left'],portrait:['middle-wall','left-wall'],'time-turner':['left-wall','upper-wall'],wand:['upper-wall','banner-below'],broom:['broom-wall'],map:['window-left','window-right'],pensieve:['window-below']});
export function readDecoration(seed={}){
 const result={};for(const i of ARTIFACTS){const p=seed?.[i.id];if(!p)continue;const a=i.anchors.find(a=>a.id===p.anchor)||(OLD[i.id]?.includes(p.anchor)?i.anchors[0]:null);if(a)result[i.id]={anchor:a.id};}return result;
}
export function availableAnchors(id,placed={}){
 const item=DECOR_BY_ID[id];if(!item)return [];
 return item.anchors.filter(a=>!Object.entries(placed).some(([k,v])=>k!==id&&v.anchor===a.id));
}
export function placementFor(id,placed={}){
 const i=DECOR_BY_ID[id];return i?.anchors.find(a=>a.id===placed[id]?.anchor)||null;
}
export function placeDecoration(id,anchorId,placed){
 if(!ARTIFACTS.some(i=>i.id===id)||!availableAnchors(id,placed).some(a=>a.id===anchorId))return false;
 placed[id]={anchor:anchorId};return true;
}
export function decorFootprints(placed={}){
 return ARTIFACTS.flatMap(i=>{const a=placementFor(i.id,placed);if(!a?.footprint)return [];const [x1,y1,x2,y2]=a.footprint;return [{name:i.id,x1,y1,x2,y2}];});
}
