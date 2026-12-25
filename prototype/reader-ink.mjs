// Narration is the authority: never infer timing from character count.
export function audioInkState({block,start,end},spoken,order){
 if(!spoken||!order.has(block)||!order.has(spoken.block))return null;
 const a=order.get(block),b=order.get(spoken.block);
 return a<b?'past':a>b?'future':end<=spoken.start?'past':start>=spoken.end?'future':'current';
}
export function applyAudioInk(nodes,spoken,order,byBlock,{notes=false}={}){
 for(const node of nodes){
  const block=node.dataset.block;
  const narrable=byBlock.has(block)&&(notes||!node.classList.contains('rv2-note'));
  for(const span of node.querySelectorAll('span[data-start][data-end]')){
   const state=narrable?audioInkState({block,start:Number(span.dataset.start),end:Number(span.dataset.end)},spoken,order):null;
   if(state){if(span.dataset.ink!==state)span.dataset.ink=state;}
   else delete span.dataset.ink;
  }
 }
}
