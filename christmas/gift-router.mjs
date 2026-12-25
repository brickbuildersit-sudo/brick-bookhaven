import {wrapChristmasGuard} from './worker-adapter.mjs';
import {renderChristmasDenied,deniedHeaders} from './render-denied.mjs';
import {renderIllustratedLetter} from './illustrated-letter.mjs';
import {serveGiftApk,APK_PATH} from './secure-apk.mjs';
import {createPrivateUpdates} from './private-updates.mjs';
import {CHRISTMAS_RELEASE} from './clock.mjs';
export const CARD='/__bookhaven/carta';
export const VIDEO=CARD+'/owl.mp4';
export const POSTER=CARD+'/owl.jpg';
export const PAPER=CARD+'/papel.webp';
export const GIFT_ART=CARD+'/regalo.webp';
const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(18)),x=>x.toString(16).padStart(2,'0')).join('');
const privacy={'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Robots-Tag':'noindex,nofollow,noarchive','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin','Vary':'Cookie'};
const hidden=()=>new Response(null,{status:404,headers:privacy});
export function createGiftRouter({handle,available,session,config,authorize,sceneUrl,deniedArt,cardDetails=()=>({}),media,clock=()=>Date.now(),release=CHRISTMAS_RELEASE,fetcher=globalThis.fetch,requireLimiter=false}){
 const updates=createPrivateUpdates({available,session,config,authorize,clock,release,fetcher});
 const wrapped=wrapChristmasGuard((req,env)=>handle(req,env,clock(),fetcher),{sceneUrl,deniedArt,clock,release});
 const reject=(status=404)=>{const n=nonce();return new Response(renderChristmasDenied({nonce:n,...deniedArt}),{status,headers:{...deniedHeaders(n),...(status===429?{'Retry-After':'60'}:{})}})};
 return async (req,env,ctx)=>{
  const u=new URL(req.url),now=clock(),p=u.pathname;
  if(u.protocol!=='https:')return wrapped(req,env,ctx);
  const update=await updates(req,env);if(update)return update;
  if(p==='/__bookhaven/login'&&req.method==='POST'){
   const limiter=env.GIFT_LOGIN_LIMIT;
   if(limiter&&typeof limiter.limit==='function'){
    try{const r=await limiter.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!r.success)return reject(429)}catch{return new Response(null,{status:503,headers:privacy})}
   }else if(requireLimiter)return new Response(null,{status:503,headers:privacy});
  }
  const protectedPath=[CARD,VIDEO,POSTER,PAPER,GIFT_ART,APK_PATH].includes(p);
  if(protectedPath||p==='/'){
   let role=false;
   if(available(env,now))role=await session(req,env,u.origin,now);
   const gift=role==='gift'&&now>=release;
   if(protectedPath&&!gift)return hidden();
   if(p===APK_PATH)return serveGiftApk(req,{role,now,release,env,config,authorize,fetcher});
   if(protectedPath||gift&&p==='/'&&['GET','HEAD'].includes(req.method)){
    if(u.search&&protectedPath)return hidden();
    if(!['GET','HEAD'].includes(req.method))return new Response(null,{status:405,headers:{...privacy,Allow:'GET, HEAD'}});
    if([VIDEO,POSTER,PAPER,GIFT_ART].includes(p)){
     const item=media?.[p];if(!item)return hidden();
     return new Response(req.method==='HEAD'?null:item.data,{headers:{...privacy,'Content-Type':item.type,'Content-Length':String(item.data.byteLength)}});
    }
    const n=nonce(),body=renderIllustratedLetter({...cardDetails(env),artUrl:PAPER,secondArtUrl:GIFT_ART,apkUrl:APK_PATH,backUrl:'/index.html',nonce:n});
    return new Response(req.method==='HEAD'?null:body,{headers:{...privacy,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; style-src 'nonce-"+n+"'; script-src 'nonce-"+n+"'; img-src 'self'"}});
   }
  }
  return wrapped(req,env,ctx);
 };
}
