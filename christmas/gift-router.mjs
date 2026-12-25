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
export function createGiftRouter({handle,available,session,config,authorize,sceneUrl,deniedArt,cardDetails=()=>({}),media,clock=()=>Date.now(),release=CHRISTMAS_RELEASE,fetcher=globalThis.fetch,requireLimiter=false}){
 const wrapped=wrapChristmasGuard((req,env)=>handle(req,env,clock(),fetcher),{sceneUrl,deniedArt,clock,release});
 const reject=(status=404)=>{const n=nonce();return new Response(renderChristmasDenied({nonce:n,...deniedArt}),{status,headers:{...deniedHeaders(n),...(status===429?{'Retry-After':'60'}:{})}})};
 return async (req,env,ctx)=>{
  const u=new URL(req.url),now=clock(),p=u.pathname;
  if(u.protocol!=='https:')return wrapped(req,env,ctx);
  if(p==='/__bookhaven/login'&&req.method==='POST'){
   const limiter=env.GIFT_LOGIN_LIMIT;
   if(limiter&&typeof limiter.limit==='function'){
    try{const r=await limiter.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!r.success)return reject(429)}catch{return new Response(null,{status:503,headers:privacy})}
   }else if(requireLimiter)return new Response(null,{status:503,headers:privacy});
  }
  if(p==='/index.html'&&['GET','HEAD'].includes(req.method))return new Response(null,{status:303,headers:{...privacy,Location:'/'}});
  const giftOnly=[CARD,VIDEO,POSTER,PAPER,GIFT_ART].includes(p);
  const revealPath=[REVEAL,REVEAL_ART,APK_PATH].includes(p);
  const protectedPath=giftOnly||revealPath;
  if(protectedPath||p==='/'){
   let role=false;
   if(available(env,now))role=await session(req,env,u.origin,now);
   const gift=role==='gift'&&now>=release;
   const preview=role==='preview';
   const reveal=gift||preview;
   if(giftOnly&&!gift||revealPath&&!reveal)return hidden();
   if(p===APK_PATH)return serveGiftApk(req,{role,now,release,env,config,authorize,fetcher,allowPreview:preview});
   if(reveal&&(p===REVEAL||p==='/'||p===REVEAL_ART)){
    if(u.search&&p!=='/')return hidden();
    if(!['GET','HEAD'].includes(req.method))return new Response(null,{status:405,headers:{...privacy,Allow:'GET, HEAD'}});
    if(p===REVEAL_ART){const item=media?.[p];if(!item)return hidden();return new Response(req.method==='HEAD'?null:item.data,{headers:{...privacy,'Content-Type':item.type,'Content-Length':String(item.data.byteLength)}})}
    const n=nonce(),body=renderGiftReveal({...cardDetails(env),artUrl:REVEAL_ART,apkUrl:APK_PATH,nonce:n,preview,version:APK_VERSION,sizeMB:Math.round(APK_SIZE/1000000)});
    return new Response(req.method==='HEAD'?null:body,{headers:{...privacy,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; style-src 'nonce-"+n+"'; script-src 'nonce-"+n+"'; img-src 'self'"}});
   }
   if(giftOnly){
    if(u.search&&protectedPath)return hidden();
    if(!['GET','HEAD'].includes(req.method))return new Response(null,{status:405,headers:{...privacy,Allow:'GET, HEAD'}});
    if([VIDEO,POSTER,PAPER,GIFT_ART].includes(p)){
     const item=media?.[p];if(!item)return hidden();
     return new Response(req.method==='HEAD'?null:item.data,{headers:{...privacy,'Content-Type':item.type,'Content-Length':String(item.data.byteLength)}});
    }
    const n=nonce(),body=renderIllustratedLetter({...cardDetails(env),artUrl:PAPER,secondArtUrl:GIFT_ART,apkUrl:APK_PATH,backUrl:'/',nonce:n});
    return new Response(req.method==='HEAD'?null:body,{headers:{...privacy,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; style-src 'nonce-"+n+"'; script-src 'nonce-"+n+"'; img-src 'self'"}});
   }
  }
  // Do not serve the superseded 3D Web UI or its assets. Existing native-client
  // auth, catalog and PDF routes are retained with their original role checks.
  if(p==='/'||p==='/__bookhaven/login'||p==='/__bookhaven/logout'||p==='/__bookhaven/catalog'||p.startsWith('/__bookhaven/pdf/')||p==='/__bookhaven/v2/catalog'||/^\/__bookhaven\/v2\/file\/[A-Za-z0-9_-]{1,512}$/.test(p))return wrapped(req,env,ctx);
  return hidden();
 };
}

