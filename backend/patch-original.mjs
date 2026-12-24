const marker='  const driveResponse = await serveServerDrive(request, env, now, role, driveFetch);';
const auth='  const role = available(env, now) && await session(request, env, url.origin, now);';
const gate='  if (!role) return response(null, 404);';
const injection='  const v2Response = await serveDriveV2(request, env, now, role, {config, authorize, fetcher: driveFetch});\n  if (v2Response) return v2Response;\n';
const imports="import {serveDriveV2} from './drive-v76-adapter.mjs';\n";
const once=(s,x)=>s.indexOf(x)!==-1&&s.indexOf(x)===s.lastIndexOf(x);
export function patchOriginal(original){
 if(typeof original!=='string'||!once(original,marker)||!once(original,auth)||!once(original,gate)||original.indexOf(auth)>original.indexOf(gate)||original.indexOf(gate)>original.indexOf(marker)||original.includes('serveDriveV2'))throw Error('v76 anchor mismatch; refuse patch');
 return imports+original.replace(marker,injection+marker);
}
export function restoreOriginal(patched){if(!patched.startsWith(imports)||!once(patched,injection))throw Error('invalid patch');return patched.slice(imports.length).replace(injection,'');}
const v1Gate="if(p==='/'||p==='/__bookhaven/login'||p==='/__bookhaven/logout'||p==='/__bookhaven/catalog'||p.startsWith('/__bookhaven/pdf/'))return wrapped(req,env,ctx);";
const v2Gate=v1Gate.replace("p.startsWith('/__bookhaven/pdf/'))","p.startsWith('/__bookhaven/pdf/')||p==='/__bookhaven/v2/catalog'||/^\\/__bookhaven\\/v2\\/file\\/[A-Za-z0-9_-]{1,512}$/.test(p))");
export function patchGiftRouter(original){if(!once(original,v1Gate)||original.includes('/__bookhaven/v2/'))throw Error('v76 router mismatch');return original.replace(v1Gate,v2Gate);}
export function restoreGiftRouter(patched){if(!once(patched,v2Gate))throw Error('invalid router patch');return patched.replace(v2Gate,v1Gate);}
