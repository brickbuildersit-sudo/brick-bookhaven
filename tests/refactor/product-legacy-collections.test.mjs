import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareLegacyManifest} from '../../prototype/product-catalog-migration.mjs';
import {createNativeProductRepository} from '../../prototype/product-catalog-repository.mjs';
import {CATALOG_KEY,readCatalog,uniteBooks,libraryView} from '../../prototype/library-catalog-r49.mjs';

const mediaId=n=>'12345678-1234-4234-8234-'+String(n).padStart(12,'0');
const segment=(id,title)=>({id,title});
const series=segment('series:Fixture','Fixture');
const path=segment('local-path','Local path');
const cloud=segment('cloud-path','Cloud path');
const manual=segment('manual','Manual');
const comic=(n,title,overrides={})=>({title,format:'cbr',comicKey:mediaId(n),contentHash:n.toString(16).padStart(64,'0'),metadata:{series:'Fixture'},...overrides});
const txt={title:'QA TXT loose',format:'txt',textKey:mediaId(2),contentHash:'2'.padStart(64,'0')};
const books=[comic(1,'QA RAR4'),txt,comic(3,'QA explicitly loose',{collectionPathOverride:[]}),comic(4,'QA persisted path',{collectionPath:[path]}),comic(5,'QA matched alias',{driveIds:['cloud-alias'],collectionPath:[path]}),comic(6,'QA override wins',{driveId:'cloud-alias',collectionPathOverride:[manual],collectionPath:[path]})];
const remote=[{id:'cloud-alias',title:'QA matched cloud',format:'cbr',size:100,modifiedTime:'legacy-fixture',path:[cloud]},{id:'unclaimed',title:'QA cloud only',format:'cbr',size:100,modifiedTime:'legacy-fixture',path:[cloud]}];

function fixture(local=books){
 const state=new Map([['bookhaven-lab-state',JSON.stringify({books:local,bookIndex:0,positions:{},pdfPositions:{},bookmarks:{}})],[CATALOG_KEY,JSON.stringify(remote)]]);
 const storage={getItem:key=>state.get(key)??null,setItem(){throw Error('Unexpected legacy write');}};
 // The historic CBR import stored decoded PNG pages; this unit isolates
 // collection projection, not browser image decoding or RAR extraction.
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/P1sAAAAASUVORK5CYII=','base64');
 const ports={async getComic(){return [{name:'pages/1.png',width:1,height:1,blob:new Blob([png],{type:'image/png'})}];},async getText(){return {content:'QA text',structure:null};}};
 return {state,storage,options:{storage,ports,scanTranscripts:async pdfs=>{assert.deepEqual(pdfs,[]);return 'synthetic-root';}}};
}
function installBitmapFixture(t){
 const previous=Object.getOwnPropertyDescriptor(globalThis,'createImageBitmap');
 Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:async blob=>{
  const bytes=new DataView(await blob.arrayBuffer());
  assert.equal(bytes.getUint32(0),0x89504e47);
  return {width:bytes.getUint32(16),height:bytes.getUint32(20),close(){}};
 }});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'createImageBitmap',previous);else delete globalThis.createImageBitmap;});
}
function effectiveLocalPaths(local,remoteCatalog){return uniteBooks(local,remoteCatalog).slice(0,local.length).map(b=>b.path);}

test('R50.5 ComicInfo Fixture series survives migration, explicit precedence and native B grouping',async t=>{
 installBitmapFixture(t);
 const {state,storage,options}=fixture(),before=[...state];
 const expected=[ [series],[],[],[path],[cloud],[manual] ];
 assert.deepEqual(effectiveLocalPaths(books,readCatalog(storage)),expected,'exact frozen grouping contract');
 const first=await prepareLegacyManifest(options),second=await prepareLegacyManifest(options);
 assert.equal(first.rows.length,books.length,'unclaimed cloud entry must not be imported');
 assert.deepEqual(first.rows.map(r=>r.collections.map(JSON.parse)),expected);
 assert.deepEqual(first.rows,second.rows);assert.equal(first.browserDigest,second.browserDigest);
 assert.deepEqual([...state],before);assert.deepEqual(Object.keys(JSON.parse(await first.rawInventory.text())).sort(),['bookhaven-lab-state','bookhaven-lab-state-recovery-v1','bookhaven.comic.reader.v1','bookhaven.reader.v2'].sort());
 const rows=first.rows.map(r=>({id:r.id,incarnation:r.incarnation,title:r.title,format:r.format,page:r.page,collections:r.collections,representation:'LEGACY_DERIVED_V2',source:r.refs.source,summary:JSON.parse(r.legacyMetadata)}));
 const host={readRange(){throw Error('Unexpected media read');},async call(op,...args){switch(op){
 case 'catalogStatus':return {mode:'ACTIVE',revision:2,pending:0,books:rows.length};
 case 'catalogList':{assert.equal(args[0],2);const offset=args[1],page=rows.slice(offset,offset+5);return {revision:2,nextOffset:offset+page.length===rows.length?-1:offset+page.length,books:page};}
 case 'catalogLegacyDemo':return null;
 case 'catalogLegacyRoomPreferences':return {prefs:{},selectedEntryId:rows[0].id};
 default:throw Error(op);}}};
 const repo=await createNativeProductRepository({host,state:{mode:'ACTIVE',revision:2},storage});
 const projected=repo.initial.books;
 assert.deepEqual(projected.map(b=>b.entryId),rows.map(r=>r.id));
 assert.deepEqual(effectiveLocalPaths(projected,[]),expected);
 const union=uniteBooks(projected,[]),groups=libraryView(union,{type:'Cómics'});
 assert.equal(groups.entries.find(g=>g.collectionId===series.id)?.title,'Fixture');
 assert.deepEqual(libraryView(union,{type:'Cómics',path:[series.id]}).entries.map(b=>b.title),['QA RAR4']);
 assert.deepEqual([...state],before);
 state.set(CATALOG_KEY,JSON.stringify(remote.map(b=>({...b,path:[]}))));
 assert.throws(()=>first.check(),/Biblioteca anterior cambió/);
 const changed=await prepareLegacyManifest(options);
 assert.equal(changed.browserDigest,first.browserDigest,'cache metadata is not a second identity authority');
 assert.deepEqual(changed.rows.map(r=>[r.id,r.incarnation,r.refs.source]),first.rows.map(r=>[r.id,r.incarnation,r.refs.source]));
 assert.deepEqual(changed.rows[4].collections,[],'matched cloud empty path remains explicit');

});

test('invalid effective local collection path cannot be journaled or projected',async t=>{
 installBitmapFixture(t);
 for(const invalid of [[segment('','Bad')],[segment('valid','')],[{id:12,title:'Bad'}],{id:'not-array',title:'Bad'},[segment('x'.repeat(513),'Too long')],Array.from({length:17},(_,i)=>segment('a'+i,'Bad'))]){
  const {state,options}=fixture([comic(1,'QA RAR4',{collectionPathOverride:invalid})]),before=[...state];
  await assert.rejects(prepareLegacyManifest(options),/Colección histórica/);
  assert.deepEqual([...state],before);
 }
});

test('remote cache changes during frozen manifest preparation invalidate the pending plan',async t=>{
 installBitmapFixture(t);
 const {state,options}=fixture([comic(1,'QA RAR4',{driveIds:['cloud-alias']})]);
 const oldShelf=state.get('bookhaven-lab-state');
 await assert.rejects(prepareLegacyManifest({...options,scanTranscripts:async()=>{
  state.set(CATALOG_KEY,JSON.stringify(remote.map(b=>({...b,path:[]}))));
  return 'synthetic-root';
 }}),/Biblioteca anterior cambió/);
 assert.equal(state.get('bookhaven-lab-state'),oldShelf);
});
