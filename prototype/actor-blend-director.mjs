/** Transition policy for authored actor clips. The renderer and atlas lifecycle
 * are injected; no canvas or DOM access in the director. */
export function createActorBlendDirector({blends,priorActors,clock,ready,renderClip,ease,refreshPins}){
  return function draw(actor,key,x,y,elapsed,options={}){
    const now=clock(),before=priorActors[actor];
    if(before?.clip!==key){
      if(before?.ready&&!before.clip.startsWith('pair/pet')&&!key.startsWith('pair/pet')&&ready(before.clip)){
        blends[actor]={...before,start:now};
        refreshPins();
      }else blends[actor]=null;
    }
    const blend=blends[actor],age=blend?now-blend.start:1;
    // Authored drink atlas owns the cup; preserve its shorter handoff.
    const seconds=(key==='massiel/drink'||blend?.clip==='massiel/drink')?.12:.25;
    const transition=blend&&age<seconds?{...blend,weight:1-ease(age/seconds)}:null;
    const result=renderClip(key,x,y,elapsed,{...options,transition});
    if(result)priorActors[actor]=result;
    if(blend&&age>=seconds){blends[actor]=null;refreshPins();}
    return result;
  };
}
