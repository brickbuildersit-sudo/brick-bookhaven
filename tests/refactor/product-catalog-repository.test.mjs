import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProductCatalogRepository,createOriginalRangeSource} from '../../prototype/product-catalog-repository.mjs';
test('active mode never creates browser repository even if native adapter fails',async()=>{
 let browser=0;
 const factory={required:true,host:{catalogStatus:async()=>({mode:'ACTIVE',revision:2})},createBrowser:async()=>{browser++;},createNative:async()=>{throw Error('fail');}};
 await assert.rejects(()=>createProductCatalogRepository(factory));assert.equal(browser,0);
 await assert.rejects(()=>createProductCatalogRepository({...factory,createNative:async()=>({})}));assert.equal(browser,0);
});
test('empty and shadow require writer lease',async()=>{
 for(const mode of ['EMPTY','SHADOW']){
  let count=0;const options={required:true,host:{catalogStatus:async()=>({mode,revision:0})},createBrowser:async()=>{count++;return 'browser';}};
  await assert.rejects(()=>createProductCatalogRepository(options));assert.equal(count,0);
  options.host.withBrowserAuthority=async(factory,state)=>{assert.equal(state.mode,mode);return factory();};
  assert.equal(await createProductCatalogRepository(options),'browser');
 }
});
test('explicit off uses prior web repo',async()=>assert.equal(await createProductCatalogRepository({createBrowser:async()=>42}),42));
test('bounded exact ranges no full blob, close and mismatched receipt',async()=>{
 const book={id:'a',incarnation:'b',source:{id:'c',size:700000,sha:'d'}};
 let reads=0,closes=0;
 const host={catalogOpenSource:async()=>({handle:'h',revision:4,size:700000,sha:'d'}),readWindow:async(p,h,r,o,c)=>{assert.deepEqual([p,h,r],['original','h',4]);reads++;return new Uint8Array(c);},catalogCloseSource:async()=>{closes++;}};
 const source=createOriginalRangeSource({host,book,revision:4});
 await assert.rejects(()=>source.read(0,524289));await assert.rejects(()=>source.read(699999,2));assert.equal(reads,0);
 assert.equal((await source.read(11,100)).length,100);await source.close();await assert.rejects(()=>source.read(0,1));assert.equal(closes,1);
 const wrong=createOriginalRangeSource({host:{...host,catalogOpenSource:async()=>({handle:'h',revision:3,size:700000,sha:'d'})},book,revision:4});
 await assert.rejects(()=>wrong.read(0,1));assert.equal(reads,1);
});
test('active native facade lists and mutates with exact revisions, no browser catalog writes',async()=>{
 const {createNativeProductRepository}=await import('../../prototype/product-catalog-repository.mjs');
 const id='12345678-1234-1234-1234-123456789abc';let rev=2,rows=[{id,incarnation:id,title:'QA',format:'pdf',page:1,collections:[JSON.stringify({id:'a',title:'A'})],representation:'ORIGINAL',source:{id,sha:'a'.repeat(64),size:10}}];let writes=[];
 const host={readRange:async()=>new Uint8Array(10),call:async(op,...args)=>{switch(op){case 'catalogStatus':return {mode:'ACTIVE',revision:rev,pending:0,books:rows.length};case 'catalogList':assert.equal(args[0],rev);return {revision:rev,nextOffset:-1,books:rows};case 'catalogBookMetadata':return {metadata:JSON.stringify({author:'QA'})};case 'catalogMove':assert.equal(args[0],rev);rows=[{...rows[0],collections:args[3]}];return {revision:++rev};default:throw Error(op);}}};
 const storage={getItem:()=>null,setItem:(key,value)=>writes.push([key,value])};
 const repo=await createNativeProductRepository({host,state:{mode:'ACTIVE',revision:2},storage});assert.equal(repo.initial.books.length,1);
 await repo.moveBook(repo.initial.books[0],[{id:'b',title:'B'}]);assert.equal(repo.revision,3);assert.deepEqual(repo.initial.books[0].collectionPathOverride,[{id:'b',title:'B'}]);
 await repo.persistProjection(()=>({books:repo.initial.books,motion:true}));assert.equal(writes[0][0],'bookhaven.native-room-prefs.v1');
 await assert.rejects(()=>repo.persistProjection(()=>({books:[],motion:true})));assert.equal(writes.length,1);
});
