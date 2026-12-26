import assert from 'node:assert/strict';import test from 'node:test';
import {pdfBlocks,documentFromText,sentenceSegments,searchDocument} from '../../prototype/reader-document.mjs';
import {orderComicPages} from '../../prototype/comic-library.mjs';
test('PDF repeated headers and page numbers excluded from narration',()=>{
 const p=n=>({number:n,height:792,lines:[{text:'CORRIENTE',y:770,size:10},{text:'CAPÍTULO '+n,y:700,size:24},{text:'Primer párrafo.',y:660,size:12},{text:'Otra línea del párrafo.',y:645,size:12},{text:'Segundo párrafo.',y:590,size:12},{text:'1 Nota al pie: ejemplo.',y:90,size:9},{text:String(n),y:40,size:10}],annotations:[{id:'a',text:'Comentario'}]});
 const d=pdfBlocks([p(1),p(2)]);assert.equal(d.chapters.length,2);const s=sentenceSegments(d);assert.ok(s.some(x=>x.pause===1000));assert.equal(s.filter(x=>x.text==='CORRIENTE').length,0);assert.equal(s.filter(x=>x.text.includes('Nota al pie')).length,0);assert.equal(s.filter(x=>x.text==='Comentario').length,0);assert.ok(sentenceSegments(d,{notes:true}).some(x=>x.text.includes('Nota al pie')));assert.equal(searchDocument(d,'segundo').length,2);
});
test('TXT paragraphs, chapter anchors, notes and natural archive sorting',()=>{const d=documentFromText('Capítulo I\n\nTexto inicial. Otra frase.\n\nNota al pie: ejemplo.');assert.equal(d.chapters.length,1);assert.equal(sentenceSegments(d).length,3);assert.deepEqual(orderComicPages(['10.png','2.png','1.png']),['1.png','2.png','10.png']);});
import {detectGutterPanels} from '../../prototype/comic-panels.mjs';
test('conservative panel detector detects two rows with white gutter',()=>{
 const w=120,h=160,rgba=new Uint8Array(w*h*4).fill(255);
 for(let y=10;y<150;y++)for(let x=8;x<112;x++)if(y<76||y>83){const i=(y*w+x)*4;rgba[i]=(x+y)%120+45;rgba[i+1]=105;rgba[i+2]=100;}
 const p=detectGutterPanels(rgba,w,h);assert.equal(p.length,2);assert.ok(p[0].y<p[1].y);
});
test('PDF semantic boundaries preserve source pages, reading order and repeated body text',()=>{
 const make=(number)=>({number,height:800,lines:[
  {text:'Running header',y:770,size:10},
  {text:'Common body',y:620,size:12,region:'left',paragraphGroup:1},
  {text:'Same paragraph',y:610,size:12,region:'left',paragraphGroup:1},
  {text:'Next paragraph',y:600,size:12,region:'left',paragraphGroup:2},
  {text:'Right column',y:600,size:12,region:'right',paragraphGroup:2},
  {text:'1. Note',y:120,size:8},
  {text:String(number),y:40,size:10}],annotations:[{text:'annotation',id:'a'+number}]});
 const doc=pdfBlocks([make(1),make(2)]);
 assert.equal(doc.blocks.filter(b=>b.kind==='running-header').length,2);
 assert.equal(doc.blocks.filter(b=>b.text==='Common body Same paragraph').length,2);
 assert.equal(doc.blocks.filter(b=>b.text==='Right column').length,2);
 assert.deepEqual(doc.blocks.filter(b=>b.kind==='annotation').map(b=>[b.sourcePage,b.sourceRef]),[[1,'a1'],[2,'a2']]);
 assert.equal(doc.blocks.filter(b=>b.kind==='note').length,2);
 assert.ok(doc.blocks.every(b=>b.sourcePage===1||b.sourcePage===2));
});
