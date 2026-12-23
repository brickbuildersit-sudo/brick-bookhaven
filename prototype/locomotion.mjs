// R7: an audited lateral profile is not an eight-direction actor.
// Calibration references the immutable R6 Flow source and matte geometry.
// Measured broad visible paw contact motion: median +5.5 atlas px per cel
// (front 76 matches, rear 74; both medians 5.5).
const PROFILE_SHA='30ff255a61f5a8810b3ebeea7b3460b9f492dee8f51790add58d1343d8755195';
const PROFILE_BASELINE=[238,236,236,237,238,239,239,239,239,239,239,239,239,239,239,239,239,239,239,239,239,239,238,239,238,238,239,239,238,239,238,238,238,238,237,235,235,236,239,239,239,239,239,239,239,239,239,239,239,239,239,239,239,239,239,239,239,239,239,239,238,238,238,239,238,238,238,238,238,237,235,236];
export const WALK_POLICY='R7-calibrated-lateral-only';
export const PENDING_DIRECTIONS=Object.freeze(['toward','away','diagonal-toward-left','diagonal-away-left','chair-jump-depth','chair-descend-depth']);
export function walkHeading(from,to){
 const dx=to.x-from.x,dy=to.y-from.y;
 if(Math.abs(dx)<.5&&Math.abs(dy)<.5)return 'stationary';
 if(Math.abs(dy)>.5)return dy<0?'away':'toward'; // a side-only cel cannot move in depth
 return dx<0?'left':'right';
}
export function walkCalibration(info){
 if(!info||info.sourceSha256!==PROFILE_SHA||info.count!==72||info.fps!==24||info.w!==337||info.h!==246||info.contentHeight!==230||info.displayHeight!==150)return null;
 const atlasPxPerFrame=5.5;const cycleStart=35,cycleCount=36;
 return Object.freeze({atlasPxPerFrame,frames:72,fps:24,profileStride:atlasPxPerFrame*72*150/230,profileSpeed:atlasPxPerFrame*24*150/230,cycleStart,cycleCount,cycleStride:atlasPxPerFrame*cycleCount*150/230,baseline:PROFILE_BASELINE,sourceSha256:PROFILE_SHA});
}
export function walkKinematics(info,perspective=1){
 const g=walkCalibration(info);if(!g)return null;
 return {speed:g.profileSpeed*perspective,stride:g.cycleStride*perspective};
}
export function walkFrame(info,distance,scale=1){
 const g=walkKinematics(info,scale);if(!g)return null;
 const cycle=((distance/g.stride)%1+1)%1;
 const calibration=walkCalibration(info);
 // Use contiguous original cels 35..70 inclusive: near-identical seam
 // (premultiplied RGBA normalized MAE 0.01055 vs original 0.07151).
 const phase=(calibration.cycleStart+cycle*calibration.cycleCount)/info.count;
 return {phase,frame:Math.min(info.count-1,Math.floor(phase*info.count))};
}
export function groundYOffset(info,phase,scale=1){
 const g=walkCalibration(info);if(!g)return 0;
 const frame=Math.min(info.count-1,Math.floor(((phase%1+1)%1)*info.count));
 // Uniform translation of a whole authored cel, to eliminate matte/ground
 // jitter of at most four atlas px. Never stretch or deform the body.
 return (info.anchor[1]-g.baseline[frame])*(info.displayHeight/info.contentHeight)*scale;
}
export function unsupportedRoute(segments,start,info){
 let p=start;
 for(const s of segments){
  if(s.kind==='walk'){
   const heading=walkHeading(p,s.to);
   if(!['left','right','stationary'].includes(heading))return {heading,from:{x:p.x,y:p.y},to:s.to,why:'Falta una caminata animada con la perspectiva de ese recorrido.'};
   if(!walkCalibration(info))return {heading,from:{x:p.x,y:p.y},to:s.to,why:'La caminata lateral aún no tiene una calibración de pisadas verificable.'};
  }
  // Jump down/up in depth cannot be certified using the side jump source;
  // keep the room's state unchanged rather than sliding or teleporting.
  if(s.kind==='jump')return {heading:'chair-transfer',from:{x:p.x,y:p.y},to:s.to,why:'Falta una animación del salto con la profundidad del sillón.'};
  p=s.to;
 }
 return null;
}
