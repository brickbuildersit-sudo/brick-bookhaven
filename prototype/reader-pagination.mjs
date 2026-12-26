// @ts-check
/** @typedef {{id:string,text:string,kind?:string,sourcePage?:number}} Block */
/** @typedef {{block:string,offset:number}} Anchor */
/** @typedef {{block:string,start:number,end:number}} Interval */
/** @typedef {{append:(block:Block,start:number,end:number)=>void,removeLast:()=>void,height:()=>number,count:()=>number}} PageSurface */
/** The layout adapter measures rendered content; pagination logic remains
 * independent of DOM and never stores a mutated semantic document.
 * @param {Block[]} blocks @param {Anchor} pos @param {number} available @param {PageSurface} surface
 * @returns {Anchor|null}
 */
export function fitTextPage(blocks,pos,available,surface){
  let index=blocks.findIndex(block=>block.id===pos.block);
  if(index<0)index=0;
  for(let count=0;index<blocks.length&&count<90;index++,count++){
    const block=blocks[index];
    const offset=block.id===pos.block?Math.max(0,Math.min(block.text.length,pos.offset||0)):0;
    if(offset>=block.text.length)continue;
    surface.append(block,offset,block.text.length);
    if(surface.height()<=available+1)continue;
    surface.removeLast();
    let lo=offset+1,hi=block.text.length,best=offset;
    while(lo<=hi){
      const middle=(lo+hi)>>1;
      surface.append(block,offset,middle);
      const fits=surface.height()<=available+1;
      surface.removeLast();
      if(fits){best=middle;lo=middle+1;}else hi=middle-1;
    }
    if(best>offset){
      const word=block.text.lastIndexOf(' ',best);
      if(word>offset)best=word+1;
      surface.append(block,offset,best);
    }else if(surface.count()===0){
      best=Math.min(block.text.length,offset+1);
      surface.append(block,offset,best);
    }
    return best<block.text.length?{block:block.id,offset:best}:blocks[index+1]?{block:blocks[index+1].id,offset:0}:null;
  }
  return null;
}
/** Compute annotated/spoken text intervals; renderer never inserts source HTML.
 * @param {Block} block @param {number} start @param {number} end
 * @param {Interval[]} notes @param {Interval[]} sentences @param {Interval|null} spoken
 */
export function blockIntervals(block,start,end,notes,sentences,spoken){
  const ranges=notes.filter(note=>note.block===block.id),cuts=new Set([start,end]);
  for(const interval of [...sentences.filter(sentence=>sentence.block===block.id),...ranges]){
    if(interval.start>start&&interval.start<end)cuts.add(interval.start);
    if(interval.end>start&&interval.end<end)cuts.add(interval.end);
  }
  const points=[...cuts].sort((a,b)=>a-b);
  return points.slice(0,-1).map((a,i)=>{
    const z=points[i+1];
    return {start:a,end:z,text:block.text.slice(a,z),highlight:ranges.some(r=>r.start<z&&r.end>a),
      speaking:spoken?.block===block.id&&spoken.start<z&&spoken.end>a};
  });
}
/** @param {Block[]} blocks @param {Anchor} pos @param {Anchor[]} history */
export function priorAnchor(blocks,pos,history){
  if(history.length)return history.at(-1);
  const i=blocks.findIndex(block=>block.id===pos.block);
  return pos.offset>0?{block:pos.block,offset:0}:i>0?{block:blocks[i-1].id,offset:0}:null;
}
