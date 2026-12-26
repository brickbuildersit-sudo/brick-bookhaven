import {wrapChristmasGuard} from './worker-adapter.mjs';
import {renderChristmasDenied,deniedHeaders} from './render-denied.mjs';
import {renderIllustratedLetter} from './illustrated-letter.mjs';
import {renderGiftReveal} from './gift-reveal.mjs';
import {serveGiftApk,APK_PATH,APK_VERSION,APK_SIZE} from './secure-apk.mjs';
import {CHRISTMAS_RELEASE} from './clock.mjs';
export const CARD='/__bookhaven/carta';
export const VIDEO=CARD+'/owl.mp4';
export const POSTER=CARD+'/owl.jpg';
export const PAPER=CARD+'/papel.webp';
export const GIFT_ART=CARD+'/regalo.webp';
export const REVEAL='/__bookhaven/regalo';
export const REVEAL_ART=REVEAL+'/sala.webp';
const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(18)),x=>x.toString(16).padStart(2,'0')).join('');
const privacy={'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Robots-Tag':'noindex,nofollow,noarchive','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin','Vary':'Cookie'};
const hidden=()=>new Response(null,{status:404,headers:privacy});
const giftPaths=[CARD,VIDEO,POSTER,PAPER,GIFT_ART];
const revealPaths=[REVEAL,REVEAL_ART,APK_PATH];
const readMethod=method=>['GET','HEAD'].includes(method);
function methodDenied(){return new Response(null,{status:405,headers:{...privacy,Allow:'GET, HEAD'}});}
function wrappedPath(p){
 return p==='/'||p==='/__bookhaven/login'||p==='/__bookhaven/logout'||p==='/__bookhaven/catalog'||p.startsWith('/__bookhaven/pdf/')||p==='/__bookhaven/v2/catalog'||/^\/__bookhaven\/v2\/file\/[A-Za-z0-9_-]{1,512}$/.test(p);
}
async function loginLimit(req,env,requireLimiter,reject){
 const limiter=env.GIFT_LOGIN_LIMIT;
 if(limiter&&typeof limiter.limit==='function'){
  try{const r=await limiter.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!r.success)return reject(429)}catch{return new Response(null,{status:503,headers:privacy})}
 }else if(requireLimiter)return new Response(null,{status:503,headers:privacy});
 return null;
}
function mediaResponse(req,media,p){
 const item=media?.[p];if(!item)return hidden();
 return new Response(req.method==='HEAD'?null:item.data,{headers:{...privacy,'Content-Type':item.type,'Content-Length':String(item.data.byteLength)}});
}
function htmlResponse(req,body,n,form){
 return new Response(req.method==='HEAD'?null:body,{headers:{...privacy,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action '"+form+"'; style-src 'nonce-"+n+"'; script-src 'nonce-"+n+"'; img-src 'self'"}});
}
function revealResponse(req,u,env,{media,cardDetails,preview}){
 if(u.search&&u.pathname!=='/')return hidden();
 if(!readMethod(req.method))return methodDenied();
 if(u.pathname===REVEAL_ART)return mediaResponse(req,media,u.pathname);
 const n=nonce(),body=renderGiftReveal({...cardDetails(env),artUrl:REVEAL_ART,apkUrl:APK_PATH,nonce:n,preview,version:APK_VERSION,sizeMB:Math.round(APK_SIZE/1000000)});
 return htmlResponse(req,body,n,'self');
}
function cardResponse(req,u,env,{media,cardDetails}){
 if(u.search)return hidden();
 if(!readMethod(req.method))return methodDenied();
 if([VIDEO,POSTER,PAPER,GIFT_ART].includes(u.pathname))return mediaResponse(req,media,u.pathname);
 const n=nonce(),body=renderIllustratedLetter({...cardDetails(env),artUrl:PAPER,secondArtUrl:GIFT_ART,apkUrl:APK_PATH,backUrl:'/',nonce:n});
 return htmlResponse(req,body,n,'none');
}
function accessDenied(giftOnly,revealPath,gift,reveal){return giftOnly&&!gift||revealPath&&!reveal;}
function revealSelection(reveal,p){return reveal&&(p===REVEAL||p==='/'||p===REVEAL_ART);}
async function protectedResponse(req,u,env,now,{available,session,release,config,authorize,fetcher,media,cardDetails}){
 const p=u.pathname,giftOnly=giftPaths.includes(p),revealPath=revealPaths.includes(p);
 if(!giftOnly&&!revealPath&&p!=='/')return null;
 let role=false;
 if(available(env,now))role=await session(req,env,u.origin,now);
 const gift=role==='gift'&&now>=release,preview=role==='preview',reveal=gift||preview;
 if(accessDenied(giftOnly,revealPath,gift,reveal))return hidden();
 if(p===APK_PATH)return serveGiftApk(req,{role,now,release,env,config,authorize,fetcher,allowPreview:preview});
 if(revealSelection(reveal,p))return revealResponse(req,u,env,{media,cardDetails,preview});
 if(giftOnly)return cardResponse(req,u,env,{media,cardDetails});
 return null;
}
export function createGiftRouter({handle,available,session,config,authorize,sceneUrl,deniedArt,cardDetails=()=>({}),media,clock=()=>Date.now(),release=CHRISTMAS_RELEASE,fetcher=globalThis.fetch,requireLimiter=false}){
 const wrapped=wrapChristmasGuard((req,env)=>handle(req,env,clock(),fetcher),{sceneUrl,deniedArt,clock,release});
 const reject=(status=404)=>{const n=nonce();return new Response(renderChristmasDenied({nonce:n,...deniedArt}),{status,headers:{...deniedHeaders(n),...(status===429?{'Retry-After':'60'}:{})}})};
 return async (req,env,ctx)=>{
  const u=new URL(req.url),now=clock(),p=u.pathname;
  if(u.protocol!=='https:')return wrapped(req,env,ctx);
  if(p==='/__bookhaven/login'&&req.method==='POST'){
   const rejection=await loginLimit(req,env,requireLimiter,reject);if(rejection)return rejection;
  }
  if(p==='/index.html'&&readMethod(req.method))return new Response(null,{status:303,headers:{...privacy,Location:'/'}});
  const protectedResult=await protectedResponse(req,u,env,now,{available,session,release,config,authorize,fetcher,media,cardDetails});if(protectedResult)return protectedResult;
  // Do not serve the superseded 3D Web UI or its assets. Existing native-client
  // auth, catalog and PDF routes are retained with their original role checks.
  if(wrappedPath(p))return wrapped(req,env,ctx);
  return hidden();
 };
}
