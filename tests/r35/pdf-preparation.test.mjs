import test from 'node:test';
import assert from 'node:assert/strict';
import {classifySourcePage,detectNarrationLanguage,nearestNarrablePage} from '../../prototype/pdf-audio.mjs';
import {sentenceSegments} from '../../prototype/reader-document.mjs';
test('rolling geometry classifies margins, headings, notes and stable page ids',()=>{
 const page=n=>({number:n,height:800,lines:[{text:'Running title',y:765,size:10},{text:'Capítulo '+n,y:660,size:18},{text:'Una historia que no se pierde.',y:620,size:12},{text:'Nota al pie: ejemplo.',y:100,size:10},{text:String(n),y:30,size:10}],annotations:[{id:'x',text:'Anotación de prueba'}]});
 const d=classifySourcePage([page(1),page(2),page(3)],2,'es');
 assert.deepEqual(d.blocks.map(b=>b.kind),['running-header','heading','paragraph','note','page-number','annotation']);
 assert.ok(d.blocks.every(b=>b.id.startsWith('p2-b')&&b.sourcePage===2));
 assert.deepEqual(sentenceSegments(d).map(s=>s.text),['Capítulo 2','Una historia que no se pierde.']);
 assert.equal(d.language,'es');
});
test('nearest page skips blank/non-text pages and permits forward/back navigation',()=>{
 const meta={textPages:[2,4,845]};assert.equal(nearestNarrablePage(meta,1),2);assert.equal(nearestNarrablePage(meta,2,1),4);assert.equal(nearestNarrablePage(meta,4,-1),2);assert.equal(nearestNarrablePage(meta,845,1),null);
});
test('conservative language matching never forces unidentified text to Spanish',()=>{
 assert.equal(detectNarrationLanguage('The book and the page are in the library. The story is with the reader and the author.'),'en');
 assert.equal(detectNarrationLanguage('La historia de la casa y el libro que se lee en el lugar es una historia para los lectores y las familias.'),'es');
 assert.equal(detectNarrationLanguage('Xyz zzz'), '');
});
