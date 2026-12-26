import {rangeOf} from './apk-byte-stream.mjs';
import {GID,servePinnedArtifact} from './apk-private-artifact.mjs';
const policy={'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Robots-Tag':'noindex,nofollow,noarchive','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Vary':'Authorization','Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY'};
function reply(body,status,extra={}){return new Response(body,{status,headers:{...policy,...extra}})}
/** Request only after the original Worker has verified a valid session, not a role header from the client.
 * config and authorize are the existing private Worker callbacks, injected from its deployed source. */
function validArtifact(artifact){
 return /^BookHaven-[0-9]{4,10}\.apk$/.test(artifact.name)&&Number.isSafeInteger(artifact.size)&&artifact.size>=1&&artifact.size<=150*1024*1024&&/^[a-f0-9]{64}$/.test(artifact.sha256);
}
function permittedUpdateRole(role,now,release,previewOnly){return now>=release&&(role==='preview'||(!previewOnly&&role==='gift'));}
export async function serveUpdateApk(request,{role,now,release,env,config,authorize,fetcher=globalThis.fetch,previewOnly=true},artifact){
 const u=new URL(request.url);
 if(!artifact||u.pathname!==artifact.path)return null;
 if(!validArtifact(artifact))return reply(null,404);
 const permitted=permittedUpdateRole(role,now,release,previewOnly);
 if(u.protocol!=='https:'||u.search||!permitted)return reply(null,404);
 if(!['GET','HEAD'].includes(request.method))return reply(null,405,{'Allow':'GET, HEAD'});
 const range=rangeOf(request.headers.get('Range'),artifact.size);
 if(range===false)return reply(null,416,{'Content-Range':'bytes */'+artifact.size,'Accept-Ranges':'bytes'});
 // Developer preview grants this one pinned APK only; never changes the session role or exposes a gift library API.
 const c=config(env,previewOnly?'preview':'gift');if(!c||!GID.test(c.folder))return reply(null,404);
 return servePinnedArtifact(request,{c,expectedName:previewOnly?'berna':'massiel',artifact,range,now,authorize,fetcher,reply});
}
