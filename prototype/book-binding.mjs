import {activePackItems,BASE_PACK_ID} from './pack-catalog.mjs';

// Pack-owned geometry and textures; the document's front/back images remain independent.
// Ring polygon leaves the centre open and protects the botanical embossed corners.
const wizardRing='polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, 33% 5%, 67% 5%, 83% 8%, 92.7% 20%, 92.7% 79%, 83% 92%, 67% 95%, 33% 95%, 17% 92%, 7.3% 79%, 7.3% 20%, 17% 8%, 33% 5%)';
export const WIZARD_BINDING=Object.freeze({
 id:BASE_PACK_ID,front:'cover-frame.png',back:'cover-frame.png',spine:'spine.png',paper:'paper.png',
 inset:[5,7.3,5,7.3],ring:wizardRing,color:'#111d29',edge:'#493623',text:'#f5d59a',rib:'#a87837',
 aspect:1.5,thickness:0.17
});
const filename=/^[a-z0-9][a-z0-9-]*\.(?:png|webp|jpg)$/i;
const id=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const hex=/^#[a-f0-9]{6}$/i;
function validateBindingAppearance(value){
 for(const key of ['front','back','spine','paper'])if(!filename.test(value[key]??''))throw Error('Invalid binding texture');
 for(const key of ['color','edge','text','rib'])if(!hex.test(value[key]??''))throw Error('Invalid binding colour');
}
function validateBindingGeometry(value){
 if(!Array.isArray(value.inset)||value.inset.length!==4||!value.inset.every(x=>Number.isFinite(x)&&x>=0&&x<=22))throw Error('Invalid cover margins');
 if(typeof value.ring!=='string'||value.ring.length>1500||!/^polygon\(evenodd, [0-9.% ,]+\)$/.test(value.ring))throw Error('Invalid binding mask');
 if(!Number.isFinite(value.aspect)||value.aspect<1.1||value.aspect>2||!Number.isFinite(value.thickness)||value.thickness<.08||value.thickness>.3)throw Error('Invalid binding geometry');
}
export function validateBinding(value,packId){
 if(!value||!id.test(packId)||value.id!==packId)throw Error('Invalid binding identifier');
 validateBindingAppearance(value);
 validateBindingGeometry(value);
 return Object.freeze({...value,inset:Object.freeze([...value.inset])});
}
export function resolveBinding(pack){
 if(pack?.id!==BASE_PACK_ID&&pack?.bookBinding){
   try{return validateBinding(pack.bookBinding,pack.id);}catch{/* safe packaged fallback */}
 }
 return validateBinding(WIZARD_BINDING,BASE_PACK_ID);
}
export function currentBookBinding(){
 let storage;try{storage=globalThis.localStorage;}catch{}
 return resolveBinding(activePackItems(storage).pack);
}
export function applyBookBinding(el,binding){
 const root=new URL('../assets/packs/'+binding.id+'/binding/',import.meta.url);
 for(const key of ['front','back','spine','paper'])el.style.setProperty('--binding-'+key,'url("'+new URL(binding[key],root).href+'")');
 for(const key of ['color','edge','text','rib','ring'])el.style.setProperty('--binding-'+key,binding[key]);
 el.style.setProperty('--binding-inset',binding.inset.map(x=>x+'%').join(' '));
 el.dataset.binding=binding.id;
}
