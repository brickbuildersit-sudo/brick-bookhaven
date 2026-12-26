import test from 'node:test';
import assert from 'node:assert/strict';
import {createLibraryNavigation} from '../prototype/library-navigation.mjs';
const collection={id:'series-a',title:'QA collection'};
const books=[{entryId:'one',title:'Issue 02',format:'cbr',collectionPath:[collection]},{entryId:'two',title:'Issue 01',format:'cbr',collectionPath:[collection]},{entryId:'three',title:'Manual QA',format:'pdf'}];
const catalog=[{id:'remote',title:'Remote QA only',format:'cbr',path:[collection]}];
const create=()=>createLibraryNavigation({getBooks:()=>books,getCatalog:()=>catalog});
test('library screen navigation isolates state, nested paths and selections',()=>{
 const nav=create();const initial=nav.snapshot();
 assert.equal(nav.currentView().kind,'collections');
 const group=nav.currentView().entries.find(b=>b.collectionId===collection.id);
 nav.enter(group);nav.select('entry:one');
 assert.deepEqual(nav.snapshot().path,['series-a']);
 assert.throws(()=>nav.snapshot().path.push('unexpected'));
 assert.deepEqual(nav.currentView().entries.map(b=>b.id),['entry:two','entry:one']);
 assert.equal(initial.path.length,0);
 nav.toggleSort();assert.equal(nav.snapshot().selection,null);
 nav.back();assert.deepEqual(nav.snapshot().path,[]);
});
test('search excludes remote catalog and resolves entries by persistent identity',()=>{
 const nav=create();nav.setQuery('QA only');assert.equal(nav.currentView().entries.length,0);
 nav.setQuery('Issue');assert.equal(nav.currentView().entries.length,2);
 assert.equal(nav.resolve(nav.currentView().entries[0]),books[1]);
 nav.back();assert.equal(nav.snapshot().query,'');nav.setType('Manuales');
 assert.equal(nav.currentView().entries.length,1);
});
test('catalog destination is copied; arrival identifies exact entry, not title',()=>{
 const nav=create(),target={type:'Todos',path:[collection.id],crumbs:[collection.title]};
 nav.navigate(target);target.path.push('inject');
 assert.deepEqual(nav.snapshot().path,[collection.id]);
 assert.equal(nav.importedItem(books[0],null,()=>-1).id,'entry:one');
 assert.equal(nav.importedItem(books[0],{id:'opaque'},()=>1).id,'entry:two');
 nav.reset();assert.equal(nav.snapshot().type,'Todos');
});
