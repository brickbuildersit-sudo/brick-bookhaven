import test from 'node:test';import assert from 'node:assert/strict';
import {uniteBooks,selectView,normalizeRemote,mergeCatalog,readCatalog,numberOf} from '../../prototype/library-catalog-r49.mjs';
const folder=[{id:'image',title:'Image'},{id:'phoenix',title:'Crónicas del Fénix'}];
const source=(i)=>({id:'volume-'+i,title:'Crónicas del Fénix #'+String(i).padStart(3,'0')+'.cbz',format:'cbz',size:123,modifiedTime:'2026-01-01T00:00:00Z',path:folder});
test('401 metadata entries remain one physical collection with nested grouping and numeric sorting',()=>{
 const src=Array.from({length:401},(_,i)=>source(i+1)).reverse();
 const entries=uniteBooks([],src),options={type:'Cómics',sort:'number',query:''};
 assert.equal(selectView(entries,{...options,path:[]}).entries[0].count,401);
 assert.equal(selectView(entries,{...options,path:['image']}).entries[0].count,401);
 const leaf=selectView(entries,{...options,path:['image','phoenix']});
 assert.equal(leaf.kind,'issues');assert.equal(leaf.entries.length,401);assert.equal(numberOf(leaf.entries[0]),1);assert.equal(numberOf(leaf.entries.at(-1)),401);
});
test('local media aliases deduplicate matching cloud metadata without changing local identity',()=>{
 const local=[{title:'Copia local',format:'cbz',comicKey:'local-asset',driveIds:['volume-1','volume-2'],progress:17}];
 const list=uniteBooks(local,[source(1),source(2),source(3)]);
 assert.equal(list.length,2);assert.equal(list[0].id,'local-asset');assert.equal(list[0].progress,17);assert.equal(list[0].availability,'local');assert.equal(list[1].availability,'cloud');
});
test('catalog persistence deduplicates and never captures a payload or invalid identifier',()=>{
 const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 const good={...source(1),secret:'not-a-field',content:'not-a-field'};
 const next=mergeCatalog(storage,[],[good,good,{...good,id:'../../secret'}]);
 assert.equal(next.length,1);assert.ok(!('secret' in next[0]));assert.ok(!('content' in next[0]));assert.deepEqual(readCatalog(storage),next);
 assert.equal(normalizeRemote({...good,format:'exe'},folder),null);
});

test('root ungrouped non-comic books preserve the prior shelf order',()=>{
 const items=Array.from({length:13},(_,i)=>({id:'b'+i,title:'Prueba '+(i+1)+(i===0?' · larga':''),format:'pdf',path:[],type:'Libros'}));
 const view=selectView(items,{type:'Todos'});
 assert.equal(view.entries[0].id,'b0');assert.equal(view.entries.at(-1).id,'b12');
});
