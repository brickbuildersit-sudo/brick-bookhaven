export const CONTACT_CLIP='pair/pet47';
export function chooseContactHome(collision,config,pet){
 return [404,410,398,390].map(x=>({x,y:pet.y})).find(p=>Math.abs(p.x-pet.x)>=18&&!collision(p.x,p.y,config))||{...pet};
}
function approvedContactSource(info,c){
 return !(info?.approvedContact!==true || c?.schema!=='bookhaven-contact-r47' || c.review!=='approved' || !/^[a-f\d]{64}$/.test(info.sourceSha256||''));
}
function validContactGeometry(info,finite){
 return !(!finite(info.anchor)||!finite(info.secondaryAnchor)||!Number.isFinite(info.contentHeight)||info.contentHeight<=0||info.displayHeight!==250||info.loop!==false||info.fps!==24||!Number.isInteger(info.count));
}
export function contactApproval(info,anchor,pet,collision,config){
 const c=info?.contactContract;const finite=a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite);
 if(!approvedContactSource(info,c)||!validContactGeometry(info,finite))return false;
 if(!Array.isArray(c.catEarToPawScenePx)||c.catEarToPawScenePx.length!==2||c.catEarToPawScenePx.some(x=>!Number.isFinite(x)||x<82||x>94))return false;
 const frames=[c.reach,c.touch,c.strokeEnd,c.release,c.bookReturn];if(frames.some((v,i)=>!Number.isInteger(v)||v<=0||v>=info.count||(i&&v<=frames[i-1])))return false;
 const s=info.displayHeight/info.contentHeight;const x=anchor.x+(info.secondaryAnchor[0]-info.anchor[0])*s,y=anchor.y+(info.secondaryAnchor[1]-info.anchor[1])*s;
 return Math.hypot(x-pet.x,y-pet.y)<=3&&!collision(x,y,config);
}
