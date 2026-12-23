import {gateHeaders} from './render-gate.mjs';
// Never incorporate an entered password, recipient name, release status, or
// upstream response text into this page. It is safe for anonymous visitors.
const localArt=(v)=>typeof v==='string' && (/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(v)||/^\/christmas\/assets\/(?:denied-scene|hat-rest)\.webp$/.test(v));
const localMotion=(v)=>typeof v==='string'&&(/^data:video\/(?:webm|mp4);base64,[A-Za-z0-9+/=]+$/.test(v)||/^\/christmas\/assets\/hat-reaction\.(?:webm|mp4)$/.test(v));
const css=String.raw`
:root{color-scheme:dark;background:#180b0b;color:#f7d08b;font-family:Georgia,"Times New Roman",serif}
*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:#180b0b}
body{min-height:100svh;display:grid;place-items:center}
.stage{position:relative;isolation:isolate;overflow:hidden;width:min(100vw,720px,calc(100svh * 2 / 3));aspect-ratio:2/3;container-type:inline-size;background:#31090c}
.plate{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:-3}
.hat-rest,.hat{position:absolute;left:0;top:17.578125%;width:100%;height:37.5%;object-fit:fill;pointer-events:none;z-index:-1;mask-image:linear-gradient(to bottom,transparent,#000 1.5%,#000 98.5%,transparent)}.hat-rest{z-index:-2}.hat{background:transparent}
@media(prefers-reduced-motion:reduce){.hat{display:none}}
.code{position:absolute;top:6.8%;left:24%;right:24%;text-align:center;margin:0;font-size:16cqw;line-height:1;font-weight:700;color:#f6c366;text-shadow:0 1px #fff1bd,0 3px 0 #a85d22,0 4px 6px #361208}
h1{position:absolute;top:66.1%;left:10%;right:10%;font-weight:600;text-align:center;font-size:9cqw;line-height:.99;letter-spacing:-.045em;margin:0;color:#f6cd83;text-shadow:0 1px #fff0be,0 3px #8e4615,0 4px 6px #220607}
.caption{position:absolute;top:82.4%;left:5%;right:5%;font-size:4.4cqw;line-height:1.14;font-style:italic;text-align:center;margin:0;color:#f6d79f;text-shadow:0 2px 4px #210606}
.back{position:absolute;left:28.6%;top:88%;width:42.8%;height:max(6.6%,44px);border-radius:999px;display:flex;align-items:center;justify-content:center;gap:1.4cqw;text-decoration:none;color:#f8d28f;font-size:6cqw;text-shadow:0 2px 4px #210606;outline-offset:3px}
.back:hover{background:#eab55b22}.back:focus-visible{outline:2px solid #fff3ce}.back svg{width:5.8cqw;height:5.8cqw}
@media(max-width:640px){.stage{width:100vw;max-width:none}.back{top:calc(91.3% - max(3.3%,22px))}}
`;
// One reaction, six seconds to read, then another dismissive gesture.
export const HAT_REPLAY_DELAY_MS=6000;
const playback=String.raw`(()=>{const v=document.querySelector('.hat'),mq=matchMedia('(prefers-reduced-motion: reduce)');if(!v)return;let timer=0,count=0;
const delay=${HAT_REPLAY_DELAY_MS};
function allowed(){return !mq.matches&&!document.hidden}
function cancel(){if(timer)clearTimeout(timer);timer=0}
function play(){if(!allowed())return;if(v.ended){v.currentTime=0;count++;v.dataset.replays=String(count)}void v.play().catch(()=>{});}
function schedule(){cancel();if(allowed())timer=setTimeout(()=>{timer=0;play()},delay)}
function update(){if(!allowed()){cancel();v.pause();return}if(v.ended)schedule();else play()}
v.addEventListener('ended',schedule);mq.addEventListener('change',update);document.addEventListener('visibilitychange',update);
v.dataset.replays='0';update();})();`;
export function renderChristmasDenied({nonce,deniedSceneUrl,hatMotionUrl,hatMotionMp4Url,hatRestUrl}={}){
 if(!/^[A-Za-z0-9_-]{16,128}$/.test(nonce||''))throw new TypeError('Nonce required');
 if(![deniedSceneUrl,hatRestUrl].every(localArt)||![hatMotionUrl,hatMotionMp4Url].every(localMotion))throw new TypeError('Only local 404 artwork allowed');
 return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>404 · Acceso no disponible</title><style nonce="'+nonce+'">'+css+'</style></head><body><main class="stage" aria-label="Acceso no disponible"><img class="plate" src="'+deniedSceneUrl+'" alt="" aria-hidden="true"><img class="hat-rest" src="'+hatRestUrl+'" alt="Sombrero mágico con gesto de desaprobación"><video class="hat" muted playsinline preload="auto" poster="'+hatRestUrl+'" aria-hidden="true"><source src="'+hatMotionUrl+'" type="video/webm"><source src="'+hatMotionMp4Url+'" type="video/mp4"></video><p class="code" aria-label="Error 404">404</p><h1>Este regalo no es<br>para ti.</h1><p class="caption">Mmm… te enviaría a otra parte.</p><a class="back" href="/" aria-label="Volver a la entrada"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg>Volver</a></main><script nonce="'+nonce+'">'+playback+'</script></body></html>';
}
export function deniedHeaders(nonce){const headers=gateHeaders(nonce);headers['Content-Security-Policy']+="; media-src data: 'self'";return {...headers,'Cache-Control':'private, no-store, max-age=0'};}
