import {rangeOf} from './apk-byte-stream.mjs';
import {GID,servePinnedArtifact} from './apk-private-artifact.mjs';
// A fixed approved release, never a user-supplied Drive ID or file name.
// The existing private gift-role service account and session remain authoritative.
export const APK_PATH='/__bookhaven/download/BookHaven.apk';
export const APK_NAME='BookHaven-5050.apk';
export const APK_VERSION='0.50.5';
export const APK_SIZE=126000425;
export const APK_SHA256='24f78648ad5b54f98d65b1eabe40689d9de9eae457040d53f23701c772a87a6a';
const policy={'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Robots-Tag':'noindex,nofollow,noarchive','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Vary':'Cookie','Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY'};
function reply(body,status,extra={}){return new Response(body,{status,headers:{...policy,...extra}})}
/** Request only after the original Worker has verified a valid session, not a role header from the client.
 * config and authorize are the existing private Worker callbacks, injected from its deployed source. */
export async function serveGiftApk(request,{role,now,release,env,config,authorize,fetcher=globalThis.fetch,allowPreview=false}){
 const u=new URL(request.url);
 if(u.pathname!==APK_PATH)return null;
 const permitted=(role==='gift'&&now>=release)||(role==='preview'&&allowPreview===true);
 if(u.protocol!=='https:'||u.search||!permitted)return reply(null,404);
 if(!['GET','HEAD'].includes(request.method))return reply(null,405,{'Allow':'GET, HEAD'});
 const range=rangeOf(request.headers.get('Range'),APK_SIZE);
 if(range===false)return reply(null,416,{'Content-Range':'bytes */'+APK_SIZE,'Accept-Ranges':'bytes'});
 // Developer preview grants this one pinned APK only; never changes the session role or exposes a gift library API.
 const c=config(env,'gift');if(!c||!GID.test(c.folder))return reply(null,404);
 return servePinnedArtifact(request,{c,expectedName:'massiel',artifact:{name:APK_NAME,size:APK_SIZE,sha256:APK_SHA256},range,now,authorize,fetcher,reply});
}
