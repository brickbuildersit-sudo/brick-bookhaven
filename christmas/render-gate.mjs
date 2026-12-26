import {css} from './style.mjs';
import {effectsScript} from './effects.mjs';
import {CHRISTMAS_RELEASE,clockParts,readableClock} from './clock.mjs';
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const clockScript=String.raw`
(()=>{const el=document.querySelector('#count');if(!el)return;
const start=performance.now(),server=Number(el.dataset.now),end=Number(el.dataset.end);
if(!Number.isFinite(server)||!Number.isFinite(end))return;
const units=[['día','días'],['hora','horas'],['minuto','minutos'],['segundo','segundos']];
const nodes=[...el.querySelectorAll('.digits')],accessible=document.querySelector('#clock-text');let prev=-1,timer;
function tick(){let s=Math.max(0,Math.ceil((end-server-(performance.now()-start))/1000));if(s===prev)return;prev=s;
const p=[Math.floor(s/86400),Math.floor(s%86400/3600),Math.floor(s%3600/60),s%60];nodes.forEach((n,i)=>n.textContent=String(p[i]).padStart(2,'0'));
accessible.textContent=p.map((v,i)=>v+' '+units[i][v===1?0:1]).join(', ');
if(!s){clearInterval(timer);location.reload();}}
timer=setInterval(tick,250);tick();})();
`;
// Existing icon vocabulary: compatible line icons, not emoji; all decorative.
const svg=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
function safeScene(src){if(src==='/christmas/assets/scene.webp'||/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(src))return src;throw new TypeError('Only local scene asset allowed')}
function gateOptions({now=Date.now(),release=CHRISTMAS_RELEASE,nonce,sceneUrl,recipientName='',message=''}={}){
 return {now,release,nonce,sceneUrl,recipientName,message};
}
export function renderChristmasGate(options=undefined){
 const {now,release,nonce,sceneUrl,recipientName,message}=gateOptions(options);
 if(!/^[A-Za-z0-9_-]{16,128}$/.test(nonce||''))throw new TypeError('Nonce required');
 const {parts,seconds}=clockParts(now,release),before=seconds>0;
 const label=before?'Clave de vista previa':'Clave de acceso';
 const nums=parts.map((v,i)=>'<span class="clock-cell"><span class="digits">'+String(v).padStart(2,'0')+'</span><span class="unit">'+['DÍAS','HORAS','MIN','SEG'][i]+'</span></span>').join('');
 const clock=before?'<time id="count" class="clock" datetime="'+new Date(release).toISOString()+'" data-now="'+now+'" data-end="'+release+'" aria-label="Cuenta regresiva"><span id="clock-text" class="sr-only">'+esc(readableClock(parts))+'</span><span class="sr-only">Hasta la apertura del regalo</span>'+nums+'</time>':'<div class="clock">Tu regalo ya está listo</div>';
 const recipient=String(recipientName||'').slice(0,32);
 return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="same-origin"><meta name="color-scheme" content="dark"><title>Una sorpresa de Navidad</title><style nonce="'+nonce+'">'+css+'</style></head><body><img class="ambient" alt="" aria-hidden="true" src="'+safeScene(sceneUrl)+'"><main class="stage'+(before?'':' released')+'" aria-label="Una sorpresa de Navidad"><img class="scene" alt="" aria-hidden="true" src="'+safeScene(sceneUrl)+'"><canvas class="snow" aria-hidden="true"></canvas><img class="scene-foreground" alt="" aria-hidden="true" src="'+safeScene(sceneUrl)+'"><canvas class="effects" aria-hidden="true"></canvas><header class="header"><p class="kicker">PARA TI</p><h1>Una sorpresa de Navidad</h1><p class="subtitle">'+(before?'Las mejores sorpresas merecen esperar.':'El momento que esperabas ha llegado.')+'</p></header><div class="tag"><span>Para</span><span>'+esc(recipient||'ti')+'</span></div>'+clock+'<p class="release-date">25 de diciembre · 00:00</p><form class="gate-form" method="post" action="/__bookhaven/login"><label class="sr-only" for="password">'+label+'</label><span class="form-key">'+svg('M7.5 14a4.5 4.5 0 1 1 4.2-2.8L21 21m-4-4 2-2m-5-1 2-2')+'</span><input id="password" name="password" type="password" autocomplete="current-password" maxlength="256" required placeholder="'+label+'"><button class="submit" type="submit" aria-label="'+(before?'Entrar a la vista previa':'Abrir mi sorpresa')+'">'+svg('M4 12h15m-6-6 6 6-6 6')+'</button></form>'+(message?'<p class="error" role="status">'+esc(message.slice(0,160))+'</p>':'')+'<button class="pause" type="button" aria-label="Pausar animación" aria-pressed="false">'+svg('M9 5v14m6-14v14')+'</button></main><script nonce="'+nonce+'">'+effectsScript+'</script>'+(before?'<script nonce="'+nonce+'">'+clockScript+'</script>':'')+'</body></html>';
}
export function gateHeaders(nonce) {
 return {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'"};
}
