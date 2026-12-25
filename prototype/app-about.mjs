import {actionIcon} from './radial-icons.mjs';
// Validated against the Android manifest in the packaging script.
export const APP_VERSION='0.49.6-preview';
export const APP_BUILD=4960;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
export function addAboutSettings(target,onOpen){
 const b=el('button',null,'bh-about-entry');b.type='button';b.setAttribute('aria-label','Acerca de BookHaven');
 const label=el('span');label.append(el('strong','Acerca de BookHaven'),el('small','Versión '+APP_VERSION));b.append(actionIcon('info'),label,actionIcon('right'));b.onclick=onOpen;target.append(b);
}
export function mountAbout(target,onBack){
 const card=el('article',null,'bh-about-card'),heading=el('div',null,'bh-about-heading');
 const back=el('button',null,'bh-about-back');back.type='button';back.setAttribute('aria-label','Volver a Ajustes');back.append(actionIcon('left'));back.onclick=onBack;
 heading.append(back,el('span','BOOKHAVEN','bh-about-eyebrow'));card.append(heading,el('h2','Un rincón para tus historias'),el('p','Versión '+APP_VERSION+' · compilación '+APP_BUILD,'bh-about-version'),el('p','Desarrollado por Ramón Bernabé Muñoz Navarrete, con asistencia de Prisma y Nexo. Un regalo personal para Massiel.','bh-about-intro'));
 const section=(title,content)=>{const x=el('section',null,'bh-about-section');x.append(el('h3',title),el('p',content));card.append(x);};
 section('Uso privado · No comercial','BookHaven es un regalo de uso personal. No está a la venta ni se ofrece como producto comercial. No es una aplicación oficial de ninguna franquicia. El acceso y los recursos privados no se redistribuyen.');
 section('Licencias y derechos','El uso personal no concede derechos sobre libros, personajes, imágenes, música ni otros recursos de terceros. Cada componente conserva su propia licencia. El código propio no tiene una licencia pública de distribución declarada.');
 section('Tecnología','Android (Java, WebView y TTS local), HTML, CSS, JavaScript y Canvas 2D. Almacenamiento local IndexedDB/SQLite, PDF.js, Tesseract OCR, fflate, libarchive/WASM y StPageFlip. Integración autorizada de Google Drive mediante Cloudflare Workers.');
 const details=el('details',null,'bh-about-credits');details.append(el('summary','Componentes y licencias'));
 const libs=[['PDF.js','Apache-2.0','vendor/pdfjs/LICENSE'],['Tesseract.js y OCR','Apache-2.0','vendor/ocr/LICENSE-TESSERACT-JS.md'],['fflate','MIT','vendor/fflate/LICENSE'],['StPageFlip','MIT','vendor/page-flip/LICENSE'],['WASM Zoo / libarchive','MIT y avisos de terceros','vendor/libarchive-r49/LICENSE']];
 for(const [name,license,path] of libs){const item=el('div',null,'bh-about-license');const button=el('button',name+' · '+license);button.type='button';button.setAttribute('aria-expanded','false');const pre=el('pre');pre.hidden=true;button.onclick=async()=>{if(!pre.hidden){pre.hidden=true;button.setAttribute('aria-expanded','false');return;}pre.hidden=false;button.setAttribute('aria-expanded','true');if(pre.textContent)return;try{const r=await fetch(new URL(path,import.meta.url));if(!r.ok)throw Error();pre.textContent=await r.text();}catch{pre.textContent='Aviso de licencia incluido en los archivos locales de la aplicación.';}};item.append(button,pre);details.append(item);}
 card.append(details,el('p','Hecho con cariño · Navidad 2026','bh-about-footer'));target.append(card);
}
