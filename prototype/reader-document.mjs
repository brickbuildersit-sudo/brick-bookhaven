// Canonical document model. Reflow and speech share these stable source anchors.
export const STRUCTURE_VERSION=1;
const clean=s=>String(s||'').replace(/[\t\u00a0]+/g,' ').trim();
const heading=s=>/^(?:cap[ií]tulo|chapter|pr[oó]logo|ep[ií]logo|parte|section|secci[oó]n)\b/i.test(s)&&s.length<150;
export function documentFromBlocks(input,format='txt'){
 let cursor=0,chapter=null,blocks=[],chapters=[];
 for(const raw of input){
  const text=clean(raw.text);if(!text)continue;
  const id='b'+blocks.length,kind=raw.kind||'paragraph';
  if(kind==='heading'){chapter=id;chapters.push({id,title:text});}
  blocks.push({id,kind,text,sourcePage:raw.sourcePage??null,chapter,offset:cursor,sourceRef:raw.sourceRef??null});
  cursor+=text.length+2;
 }
 return {version:STRUCTURE_VERSION,format,blocks,chapters,length:cursor};
}
export function documentFromText(text,format='txt'){
 const blocks=[];
 for(const para of String(text||'').replace(/\r\n?/g,'\n').split(/\n{2,}/)){
  let acc=[];
  const flush=()=>{if(acc.length){blocks.push({kind:'paragraph',text:acc.join(' ')});acc=[];}};
  for(const line of para.split('\n').map(clean).filter(Boolean)){
   if(heading(line)){flush();blocks.push({kind:'heading',text:line});}
   else if(/^\d+$/.test(line)){flush();blocks.push({kind:'page-number',text:line});}
   else if(/^(?:\d+\s+)?(?:nota al pie|nota editorial|footnote)\b/i.test(line)){flush();blocks.push({kind:'note',text:line});}
   else acc.push(line);
  }flush();
 }
 return documentFromBlocks(blocks,format);
}
export function pdfBlocks(pages){
 // Repeated running margins only: never remove repeated text in the body.
 const occurrences=new Map();
 for(const page of pages){
  const seen=new Set(page.lines.filter(l=>l.y>page.height*.92||l.y<page.height*.085).map(l=>clean(l.text).toLocaleLowerCase('es')));
  for(const x of seen)occurrences.set(x,(occurrences.get(x)||0)+1);
 }
 const result=[];
 for(const page of pages){
  const sizes=page.lines.filter(l=>l.y<page.height*.92&&l.y>page.height*.085).map(l=>l.size).filter(Number.isFinite).sort((a,b)=>a-b);
  const typical=sizes[Math.floor(sizes.length/2)]||12;let paragraph=[],last=null;
  const flush=()=>{if(paragraph.length){result.push({kind:'paragraph',text:paragraph.join(' '),sourcePage:page.number});paragraph=[];}};
  for(const line of page.lines){
   const text=clean(line.text);if(!text)continue;
   const margin=line.y>page.height*.92||line.y<page.height*.085;
   let kind='paragraph';
   if(margin&&/^\d+$/.test(text))kind='page-number';
   else if(margin&&(occurrences.get(text.toLocaleLowerCase('es'))||0)>=2)kind='running-header';
   else if(heading(text)||(line.size>typical*1.25&&text.length<130))kind='heading';
   else if(/^(?:\d+\s+)?(?:nota al pie|nota editorial|footnote)\b/i.test(text)||(line.y<page.height*.20&&line.size<typical*.80&&/^(?:\d+[.)]?|[*†‡])\s+\p{L}/u.test(text)))kind='note';
   if(kind!=='paragraph'){flush();result.push({kind,text,sourcePage:page.number});last=null;continue;}
   if(last&&(Math.abs(last.y-line.y)>typical*1.8||last.region!==line.region||(last.paragraphGroup&&line.paragraphGroup&&last.paragraphGroup!==line.paragraphGroup)))flush();
   paragraph.push(text);last=line;
  }flush();
  for(const a of page.annotations||[])if(a.text)result.push({kind:'annotation',text:a.text,sourcePage:page.number,sourceRef:a.id});
 }
 return documentFromBlocks(result,'pdf');
}
const skip=new Set(['page-number','running-header','annotation']);
export function visibleBlocks(doc){return doc.blocks.filter(b=>!['page-number','running-header'].includes(b.kind));}
export function sentenceSegments(doc,{notes=false}={}){
 const parts=[];
 for(const b of doc.blocks){
  if(skip.has(b.kind)||(!notes&&b.kind==='note'))continue;
  const segments=b.kind==='heading'?[{segment:b.text,index:0}]:typeof Intl.Segmenter==='function'?[...new Intl.Segmenter(doc.language||'es',{granularity:'sentence'}).segment(b.text)]:[{segment:b.text,index:0}];
  segments.forEach((s,i)=>{
   const text=s.segment.trim();if(!text)return;
   // Bound native utterance length, without altering the original text.
   const shift=s.segment.indexOf(text);let start=s.index+shift;
   if(text.length<=1500)parts.push({block:b.id,start,end:start+text.length,text,pause:i===segments.length-1?(b.kind==='heading'?1000:520):180});
   else for(let at=0;at<text.length;){let end=Math.min(text.length,at+1500);if(end<text.length){const space=text.lastIndexOf(' ',end);if(space>at)end=space;}const v=text.slice(at,end);if(v.trim())parts.push({block:b.id,start:start+at,end:start+end,text:v,pause:end===text.length?520:120});at=end;}
  });
 }
 return parts;
}
export function locate(doc,anchor){return doc.blocks.find(b=>b.id===anchor?.block)||visibleBlocks(doc)[0]||null;}
export function searchDocument(doc,query){const q=clean(query).toLocaleLowerCase('es');if(!q)return [];const result=[];for(const b of visibleBlocks(doc)){const text=b.text.toLocaleLowerCase('es');let at=text.indexOf(q);while(at>=0&&result.length<100){result.push({block:b.id,start:at,end:at+q.length,snippet:b.text.slice(Math.max(0,at-28),Math.min(b.text.length,at+q.length+45)),sourcePage:b.sourcePage});at=text.indexOf(q,at+Math.max(q.length,1));}if(result.length===100)break;}return result;}
