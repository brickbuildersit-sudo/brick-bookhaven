import test from 'node:test';
import assert from 'node:assert/strict';
import {nextPreparationPage} from '../../prototype/pdf-preparation-state.mjs';
test('source page only advances after successful transaction, and preserves OCR counts',()=>{
 const meta={done:0,total:2,textPages:[],emptyPages:0,charCount:0,ocrPages:[],status:'preparing'};
 const first=nextPreparationPage(meta,1,{length:10},{extraction:'ocr',ocrAttempted:true,ocrConfidence:60},true);
 assert.deepEqual(first.textPages,[1]);assert.deepEqual(first.ocrPages,[1]);assert.equal(first.ocrLowConfidencePages,1);assert.equal(meta.done,0);
 const second=nextPreparationPage(first,2,{length:0},{extraction:'empty'},false);
 assert.equal(second.status,'ready');assert.equal(second.emptyPages,1);assert.deepEqual(second.textPages,[1]);assert.throws(()=>nextPreparationPage(meta,2,{length:1},{},true),/fuera de secuencia/);
});
