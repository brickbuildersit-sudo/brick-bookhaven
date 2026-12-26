/** A committed page advances the durable resume cursor exactly once. */
function ocrProgress(meta,i,current){
 return {ocrPages:current.extraction==='ocr'?[...(meta.ocrPages||[]),i]:(meta.ocrPages||[]),ocrAttemptedPages:(meta.ocrAttemptedPages||0)+(current.ocrAttempted?1:0),ocrLowConfidencePages:(meta.ocrLowConfidencePages||0)+(current.extraction==='ocr'&&Number.isFinite(current.ocrConfidence)&&current.ocrConfidence<75?1:0)};
}
export function nextPreparationPage(meta,i,parsed,current,narrable){
 if(i!==meta.done+1||i<1||i>meta.total)throw Error('Página fuera de secuencia.');
 const next={...meta,done:i,textPages:narrable?[...meta.textPages,i]:meta.textPages,emptyPages:meta.emptyPages+(narrable?0:1),charCount:meta.charCount+parsed.length,...ocrProgress(meta,i,current)};
 if(i===meta.total)next.status=next.textPages.length?'ready':'no-text';
 return next;
}
