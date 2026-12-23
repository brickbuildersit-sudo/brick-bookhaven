// R22: one scene-space anatomy calibration, not a uniform bounding-box height.
// Massiel is seated (250 px, approx 100 cm); small adult cat seated approx
// 35 cm incl. ears. The Flow poses have different crops; calibrate per source
// using head/body landmarks, preserve the authored silhouette and foot anchor.
export const CAT_HEIGHT=Object.freeze({
 // The pet atlas includes a dipped tail in its authored crop; its body ends
 // at row 250 rather than the old anchor 264.5. 93 is a nominal crop-scale
 // parameter: actual paw-to-ear seated height remains about 88 px.
 'mushu/idle':88,'mushu/ask':88,'mushu/pet':93,'mushu/walk':86.5,'mushu/jump':86.5,
 'mushu/rise':87.2,'mushu/sit':86.5,'mushu/rest_to_sleep':88,'mushu/wake':53.7,'mushu/sleep':54
});
export const catHeight=(key,fallback=88)=>CAT_HEIGHT[key]??fallback;
export const CAT_WALK_SCALE=CAT_HEIGHT['mushu/walk']/150;
export const CAT_REST_HEIGHT=CAT_HEIGHT['mushu/idle'];
// Closest matching authored loop endpoints selected by premultiplied RGBA
// error. Six cels overlap into the matching next sequence instead of snapping.
// The calibrated walk cycle is deliberately excluded: its cadence is distance-locked.
export const LOOP_EDGES=Object.freeze({
 'massiel/read':{first:2,last:49,blend:6},
 'mushu/idle':{first:10,last:71,blend:6},
 'mushu/sleep':{first:15,last:70,blend:6}
});
export const eased=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
export function loopSample(key,info,elapsed,enabled=true){
 const e=LOOP_EDGES[key];if(!e||e.last>=info.count||!info.loop)return null;
 if(!enabled)return {frame:e.first+e.blend,blend:null};
 const len=e.last-e.first+1-e.blend, z=(Math.max(0,elapsed)*(info.fps||24))%len;
 const f=Math.floor(z)+e.first+e.blend;
 const offset=f-(e.last-e.blend+1);
 return {frame:f,blend:offset>=0?{frame:e.first+offset,weight:eased((offset+z%1)/e.blend)}:null};
}
