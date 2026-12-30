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
 const host={readRange:async()=>new Uint8Array(10),call:async(op,...args)=>{switch(op){case 'catalogStatus':return {mode:'ACTIVE',revision:rev,pending:0,books:rows.length};case 'catalogList':assert.equal(args[0],rev);return {revision:rev,nextOffset:-1,books:rows};case 'catalogLegacyDemo':return null;case 'catalogLegacyRoomPreferences':return {prefs:{motion:false,fire:false,chispas:2},selectedEntryId:id};case 'catalogBookMetadata':return {metadata:JSON.stringify({author:'QA'})};case 'catalogMove':assert.equal(args[0],rev);rows=[{...rows[0],collections:args[3]}];return {revision:++rev};default:throw Error(op);}}};
 const storage={getItem:()=>null,setItem:(key,value)=>writes.push([key,value])};
 const repo=await createNativeProductRepository({host,state:{mode:'ACTIVE',revision:2},storage});assert.equal(repo.initial.books.length,1);assert.equal(repo.initial.motion,false);assert.equal(repo.initial.chispas,2);assert.equal(repo.initial.bookIndex,0);assert.equal(repo.initial.pdfPositions[id],1);assert.equal(writes.length,0);
 await repo.moveBook(repo.initial.books[0],[{id:'b',title:'B'}]);assert.equal(repo.revision,3);assert.deepEqual(repo.initial.books[0].collectionPathOverride,[{id:'b',title:'B'}]);
 await repo.persistProjection(()=>({books:repo.initial.books,motion:true}));assert.equal(writes[0][0],'bookhaven.native-room-prefs.v1');
 await assert.rejects(()=>repo.persistProjection(()=>({books:[],motion:true})));assert.equal(writes.length,1);
});

test('preexisting demo is projected with live native books; bookmarks persist separately, restart, and reject fake catalog writes',async()=>{
 const {createNativeProductRepository}=await import('../../prototype/product-catalog-repository.mjs');
 const id='12345678-1234-1234-1234-123456789abc',id2='12345678-1234-1234-1234-123456789abd';
 const demo={title:'El b\u00faho de la luna',content:'Cuento historico.'},legacyReader={anchor:{block:'b0',offset:0},marks:[]};
 let rows=[{id,incarnation:id,title:'QA',format:'txt',page:1,collections:[],representation:'ORIGINAL',source:{id,sha:'a'.repeat(64),size:10},summary:{legacyBookmark:2}},{id:id2,incarnation:id2,title:'QA2',format:'txt',page:2,collections:[],representation:'ORIGINAL',source:{id:id2,sha:'b'.repeat(64),size:10}}];
 let rev=2,mutations=0;
 const host={readRange:async()=>new Uint8Array(10),call:async(op,...args)=>{switch(op){
  case 'catalogStatus':return {mode:'ACTIVE',revision:rev,pending:0,books:rows.length};
  case 'catalogList':return {revision:rev,nextOffset:-1,books:rows};
  case 'catalogLegacyDemo':return {book:{...demo},index:0,page:0,bookmark:0,reader:legacyReader};
  case 'catalogLegacyRoomPreferences':return {prefs:{chispas:2},selectedEntryId:id2};
  case 'catalogRemove':rows=rows.filter(b=>b.id!==args[2]);mutations++;return {revision:++rev};
  default:throw Error(op);
 }}};
 const map=new Map([['bookhaven-lab-state','original'],['bookhaven.reader.v2','untouched']]),storage={getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)};
 const options={host,state:{mode:'ACTIVE',revision:2},storage};
 const repo=await createNativeProductRepository(options),initial=repo.initial;
 assert.deepEqual(initial.books.map(b=>b.title),[demo.title,'QA','QA2']);assert.equal(initial.bookIndex,2);
 assert.deepEqual(initial.bookmarks,{0:0,1:2});assert.deepEqual(initial.positions,{0:0,1:1,2:2});
 assert.deepEqual((await repo.readReaderRecord(initial.books[0])).record.text,legacyReader);
 const updated={...legacyReader,marks:[{block:'b0',offset:0}]};await repo.saveReaderRecord(initial.books[0],0,'text',updated);
 await repo.persistProjection(()=>({...initial,bookIndex:0,positions:{...initial.positions,0:3},bookmarks:{...initial.bookmarks,0:3}}));
 const replay=await createNativeProductRepository(options);assert.equal(replay.initial.bookIndex,0);assert.equal(replay.initial.bookmarks[0],3);assert.equal(replay.initial.page,3);assert.deepEqual((await replay.readReaderRecord(replay.initial.books[0])).record.text,updated);
 await assert.rejects(replay.persistProjection(()=>({...replay.initial,bookmarks:{...replay.initial.bookmarks,1:8}})),/Marcador requiere lector nativo/);
 await assert.rejects(replay.persistProjection(()=>({...replay.initial,books:[replay.initial.books[0],...replay.initial.books]})),/Cuento historico inconsistente/);
 await replay.removeBook(replay.initial.books[1]);assert.equal(mutations,1);assert.deepEqual(replay.initial.books.map(b=>b.title),[demo.title,'QA2']);assert.deepEqual(replay.initial.bookmarks,{0:3});
 assert.equal(map.get('bookhaven-lab-state'),'original');assert.equal(map.get('bookhaven.reader.v2'),'untouched');
});

test('native reader preflight opens exact derived TXT and denies content/record before selection; stale does not adopt',async()=>{
 const {createNativeProductRepository}=await import('../../prototype/product-catalog-repository.mjs');
 const {prepareNativeReaderOpening}=await import('../../prototype/product-native-reader-storage.mjs');
 const {packDerivedText}=await import('../../prototype/product-derived-media.mjs');
 const {readLocalBook}=await import('../../prototype/local-books.mjs');
 const id='12345678-1234-1234-1234-123456789abc',incarnation='12345678-1234-1234-1234-123456789abd',media='12345678-1234-1234-1234-123456789abe';
 const fixture=new File(['Primera pagina original sintetica.\n\nSegunda pagina original sintetica.'],'legacy-h2.txt',{type:'text/plain'});
 const {content,structure,...record}=await readLocalBook(fixture);
 const contentHash=Buffer.from(await crypto.subtle.digest('SHA-256',await fixture.arrayBuffer())).toString('hex');
 const legacy={...record,entryId:id,incarnation,textKey:media,contentHash};
 const asset=await packDerivedText(legacy,content,structure);
 const row={id,incarnation,title:legacy.title,format:'txt',page:0,collections:[],representation:'LEGACY_DERIVED_V2',source:{id:media,sha:asset.sha,size:asset.size},summary:{contentHash}};
 const handle='12345678-1234-1234-1234-123456789abf',calls=[];let deny='',current=true,closes=0;
 const host={readRange:async({purpose,handle:h,offset,count,revision})=>{assert.deepEqual([purpose,h,revision],['derived',handle,3]);calls.push('range');if(deny==='range')throw Error('CATALOG_DENIED');return new Uint8Array(await asset.blob.slice(offset,offset+count).arrayBuffer());},call:async(op,...args)=>{
  calls.push(op);switch(op){
  case 'catalogStatus':return {mode:'ACTIVE',revision:3,pending:0,books:1};
  case 'catalogList':return {revision:3,nextOffset:-1,books:[row]};
  case 'catalogLegacyDemo':return null;
  case 'catalogLegacyRoomPreferences':return null;
  case 'catalogBookMetadata':return {metadata:JSON.stringify(legacy)};
  case 'catalogOpenDerived':assert.deepEqual(args,[3,id,incarnation,media]);return {handle,revision:3,sha:asset.sha,size:asset.size};
  case 'catalogCloseSource':assert.equal(args[0],handle);closes++;return {closed:true};
  case 'catalogReaderRecord':if(deny==='record')throw Error('CATALOG_DENIED');return {page:0,readerRecord:JSON.stringify({text:{marks:[{block:structure.blocks[0].id,offset:0}]}})};
  default:throw Error(op);
 }}};
 const repo=await createNativeProductRepository({host,state:{mode:'ACTIVE',revision:3},storage:{getItem:()=>null,setItem(){throw Error('No old writes');}}});
 const book=repo.initial.books[0],preferences={preferences:()=>({}),saveOptions:()=>true,motion:()=>true};
 const options={current:()=>current,preferences};
 deny='range';assert.deepEqual(await prepareNativeReaderOpening(repo,book,options),{status:'CONTENT_DENIED'});assert.equal(calls.includes('catalogReaderRecord'),false);assert.equal(closes,1);
 deny='record';assert.deepEqual(await prepareNativeReaderOpening(repo,book,options),{status:'RECORD_DENIED'});assert.equal(closes,2);
 const readCount=calls.filter(x=>x==='range').length;current=false;assert.deepEqual(await prepareNativeReaderOpening(repo,book,options),{status:'STALE'});assert.equal(calls.filter(x=>x==='range').length,readCount);
 current=true;deny='';const ready=await prepareNativeReaderOpening(repo,book,options);assert.equal(ready.status,'READY');assert.equal(book.content,content);assert.deepEqual(book.structure,structure);assert.deepEqual(ready.storage.text(),{marks:[{block:structure.blocks[0].id,offset:0}]});assert.equal(closes,3);
});
