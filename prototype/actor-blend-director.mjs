function mayBlend(before,key,ready){
  return Boolean(before?.ready&&!before.clip.startsWith('pair/pet')&&!key.startsWith('pair/pet')&&ready(before.clip));
}
function blendDuration(key,previous){
  return (key==='massiel/drink'||previous==='massiel/drink') ? .12 : .25;
}
/** Transition policy for authored actor clips. The renderer and atlas lifecycle
 * are injected; no canvas or DOM access in the director. */
export function createActorBlendDirector({blends,priorActors,clock,ready,renderClip,ease,refreshPins}){
  return function draw(actor,key,x,y,elapsed,options={}){
    const now=clock(),before=priorActors[actor];
    if(before?.clip!==key){
      if(mayBlend(before,key,ready)){
        blends[actor]={...before,start:now};
        refreshPins();
      }else blends[actor]=null;
    }
    const blend=blends[actor],age=blend?now-blend.start:1;
    // Authored drink atlas owns the cup; preserve its shorter handoff.
    const seconds=blendDuration(key,blend?.clip);
    const transition=blend&&age<seconds?{...blend,weight:1-ease(age/seconds)}:null;
    const result=renderClip(key,x,y,elapsed,{...options,transition});
    if(result)priorActors[actor]=result;
    if(blend&&age>=seconds){blends[actor]=null;refreshPins();}
    return result;
  };
}
