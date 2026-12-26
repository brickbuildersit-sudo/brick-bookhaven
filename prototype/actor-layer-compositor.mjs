// @ts-check
/** Compose only actor/furniture depth ordering. Drawing and motion remain
 * independent callbacks; no clip is invented or transformed here.
 * @param {{depth:string,paired:boolean,onChair:boolean,transfer:boolean}} state
 * @param {{mushu:()=>void,chair:()=>void,chairFront:()=>void,props:()=>void,massiel:()=>boolean,layer:(name:string)=>void}} render
 */
export function composeActorLayers({depth,paired,onChair,transfer},render){
  const {mushu,chair,chairFront,props,massiel,layer}=render;
  if(depth==='behind'&&!paired&&!onChair&&!transfer){
    mushu();layer('mushu-rear');chair();layer('chair');
  }else{
    chair();layer('chair-back');
    if(depth==='behind'&&!paired){
      mushu();layer('mushu-rear');
      if(onChair||transfer){chairFront();layer('chair-front-occlusion');}
    }
  }
  props();layer('room-props');
  const usedPair=massiel();layer(usedPair?'pair-contact':'massiel');
  if(depth==='front'&&!usedPair){mushu();layer('mushu-front');}
}
