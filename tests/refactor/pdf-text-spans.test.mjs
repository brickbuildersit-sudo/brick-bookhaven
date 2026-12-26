import test from 'node:test';
import assert from 'node:assert/strict';
import {pdfTextSpans} from '../../prototype/pdf-text-spans.mjs';
test('legacy spans preserve positioned rows and ignore non-text PDF operations',()=>{
 const result=pdfTextSpans([{str:'Una',height:12,transform:[1,0,0,12,0,100]},{str:'historia',height:12,transform:[1,0,0,12,30,100],hasEOL:true},{type:'ignored'},{str:'Otra',height:12,transform:[1,0,0,12,0,80]}]);
 assert.equal(result.row.join(''),'Una historia\nOtra');assert.equal(result.lines.length,2);assert.equal(result.lines[0].text,'Una historia');
});
