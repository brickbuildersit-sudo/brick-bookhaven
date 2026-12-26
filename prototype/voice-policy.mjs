// R46: separate the language of the actual text from the listener's preferred
// regional voice. Offline only, deterministic, small bounded text sample.
const aliases={spa:'es',eng:'en',por:'pt',fra:'fr',fre:'fr',deu:'de',ger:'de',ita:'it'};
export function normalizeLanguageTag(input){
 const raw=String(input||'').trim().replace(/_/g,'-');if(!/^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}$/i.test(raw))return '';
 const parts=raw.split('-');parts[0]=aliases[parts[0].toLowerCase()]||parts[0].toLowerCase();
 try{return Intl.getCanonicalLocales(parts.join('-'))[0]||'';}catch{return '';}
}
export function primaryLanguage(input){return normalizeLanguageTag(input).split('-')[0];}
const markers={
 es:new Set('el la los las de del que una un en por para con se sus y pero como había estaba eran había cuando donde esto entre también más porque'.split(' ')),
 en:new Set('the and of to in is was for that you with this from are it but had were there their she he i as an when which could would not have'.split(' ')),
 pt:new Set('os as uma dos das não com que para por isso são está também havia quando onde você ele ela então muito seus suas'.split(' ')),
 fr:new Set('les des une dans pour avec est sont qui pas sur mais nous vous était cette comme aux du lui elle il été parce que'.split(' ')),
 de:new Set('der die das und den dem des ein eine ist nicht mit von zu auf sich auch war hatte er sie es als für'.split(' ')),
 it:new Set('gli delle della dello degli una uno che non con per nel sulla cui sono era come quando questo quella loro molto'.split(' '))
};
export function detectNarrationLanguage(sample){
 const words=(String(sample||'').slice(0,24000).toLowerCase().match(/\p{L}+/gu)||[]).slice(0,1500);
 const ranked=Object.entries(markers).map(([lang,set])=>[lang,words.filter(w=>set.has(w)).length]).sort((a,b)=>b[1]-a[1]);
 return ranked[0][1]>=5&&ranked[0][1]>=ranked[1][1]*1.4?ranked[0][0]:'';
}
function textSample(doc){
 let sample='';for(const b of doc?.blocks||[]){if(!['paragraph','heading'].includes(b.kind)||!b.text)continue;sample+=' '+String(b.text).slice(0,16000-sample.length);if(sample.length>=16000)break;}return sample;
}
const regionalLanguage=lang=>lang==='es'?'es-419':lang;
function metadataLanguage(sourceMeta,doc,book){return normalizeLanguageTag(sourceMeta?.language||doc?.language||book?.metadata?.language);}
export function autoBookLanguage({doc,book,sourceMeta,override}={}){
 const explicit=normalizeLanguageTag(override);if(explicit)return explicit;
 // Prepared PDF stores book-level language across source pages. Avoid changing
 // the language on a title page or a short quotation.
 if(sourceMeta){const tag=metadataLanguage(sourceMeta,doc,book);if(tag)return regionalLanguage(primaryLanguage(tag));}
 const text=detectNarrationLanguage(textSample(doc));
 const metadata=metadataLanguage(null,doc,book);
 const lang=text||primaryLanguage(metadata);
 // The language of the copy, not the language in which it was first published.
 return regionalLanguage(lang);
}
const latinRegions=new Set('419 AR BO BR BZ CL CO CR CU DO EC GT HN MX NI PA PE PR PY SV UY VE US'.split(' '));
function regionOf(tag){return normalizeLanguageTag(tag).split('-').slice(1).find(p=>/^[A-Z]{2}$|^\d{3}$/.test(p))||'';}
export function voiceLocale(voice){
 const tag=normalizeLanguageTag(voice?.lang);if(!tag)return '';
 if(regionOf(tag))return tag;
 // Some engines label a voice lang="es" but its identifier gives the region.
 const name=String(voice?.voiceURI||voice?.name||'');
 const m=name.match(/(?:^|[^a-z])(es|en)[-_]([a-z]{2}|419)(?=$|[^a-z])/i);
 return m&&primaryLanguage(tag)===m[1].toLowerCase()?normalizeLanguageTag(m[1]+'-'+m[2]):tag;
}
function rankSpanishVoice(r,preferred){
   if(preferred==='ES')return r==='ES'?0:Infinity;
   // Spanish auto and any American preference never silently choose Spain
   // or an unspecified regional voice.
   if(!latinRegions.has(r))return Infinity;
   if(preferred&&preferred!=='419'&&r===preferred)return 0;
   if(r==='CL')return 1;if(r==='419')return 2;if(r==='MX')return 3;return 4;
  }
export function pickLocalVoices(values,requested){
 const request=normalizeLanguageTag(requested),lang=primaryLanguage(request),preferred=regionOf(request);
 if(!lang)return [];
 const matching=(Array.isArray(values)?values:[]).filter(v=>v?.localService===true&&primaryLanguage(voiceLocale(v))===lang&&String(v.voiceURI||v.name||''));
 const rank=v=>{
  const r=regionOf(voiceLocale(v));
  if(lang==='es')return rankSpanishVoice(r,preferred);
  if(preferred)return r===preferred?0:Infinity;
  if(lang==='en')return r==='US'?0:r==='GB'?1:2;
  return 0;
 };
 return matching.map(v=>({v,n:rank(v)})).filter(x=>Number.isFinite(x.n)).sort((a,b)=>a.n-b.n||String(a.v.voiceURI||a.v.name).localeCompare(String(b.v.voiceURI||b.v.name))).map(x=>x.v);
}
export function localVoiceInventory(host){
 try{return host.BookhavenAndroid?JSON.parse(host.BookhavenAndroid.availableVoices()):host.speechSynthesis?.getVoices()||[];}catch{return [];}
}
export function languageLabel(tag){
 if(tag==='es'||tag==='es-419')return 'español latinoamericano';
 try{return new Intl.DisplayNames(['es'],{type:'language'}).of(normalizeLanguageTag(tag))||tag;}catch{return tag||'idioma no identificado';}
}
