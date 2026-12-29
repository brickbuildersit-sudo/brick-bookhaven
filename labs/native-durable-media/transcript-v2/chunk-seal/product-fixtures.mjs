// Actual product classifier on synthetic extracted geometry. No OCR inference or real books.
import {classifySourcePage} from '../../../../prototype/pdf-audio.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';
const dir=process.argv[2];mkdirSync(dir,{recursive:true});
const emit=(name,geometry)=>writeFileSync(dir+'/'+name+'.json',JSON.stringify(classifySourcePage([geometry],geometry.number,'es')));
const native='a'.repeat(99998)+'😀';
const annotations=Array.from({length:100},(_,n)=>({id:'synthetic-'+n,text:'á'.repeat(4000)}));
emit('dense',{number:1,height:792,extraction:'native',lines:[{text:native,y:400,size:12}],annotations});
const many=Array.from({length:500},(_,n)=>({text:'Párrafo '+n+' — ñ',y:600-n%20*24,size:12,paragraphGroup:String(n)}));
emit('many',{number:2,height:792,extraction:'native',lines:many});
emit('spread',{number:3,height:792,extraction:'ocr',ocrConfidence:74,ocrRegions:2,lines:[
 {text:'Capítulo primero',y:665,size:20,region:0,paragraphGroup:'a'},
 {text:'IZQUIERDA PRIMERO 😀',y:600,size:12,region:0,paragraphGroup:'b'},
 {text:'6',y:30,size:10,region:0},
 {text:'DERECHA DESPUÉS',y:600,size:12,region:1,paragraphGroup:'a'},
 {text:'7',y:30,size:10,region:1}
]});
emit('empty',{number:4,height:792,extraction:'empty',ocrRegions:0,ocrConfidence:null,lines:[]});
