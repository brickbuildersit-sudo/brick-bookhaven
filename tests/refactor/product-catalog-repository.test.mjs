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
 const book=repo.initial.books.find(row=>row.entryId===id),preferences={preferences:()=>({}),saveOptions:()=>true,motion:()=>true};
 const options={current:()=>current,preferences};
 deny='range';assert.deepEqual(await prepareNativeReaderOpening(repo,book,options),{status:'CONTENT_DENIED'});assert.equal(calls.includes('catalogReaderRecord'),false);assert.equal(closes,1);
 deny='record';assert.deepEqual(await prepareNativeReaderOpening(repo,book,options),{status:'RECORD_DENIED'});assert.equal(closes,2);
 const readCount=calls.filter(x=>x==='range').length;current=false;assert.deepEqual(await prepareNativeReaderOpening(repo,book,options),{status:'STALE'});assert.equal(calls.filter(x=>x==='range').length,readCount);
 current=true;deny='';const ready=await prepareNativeReaderOpening(repo,book,options);assert.equal(ready.status,'READY');assert.equal(book.content,content);assert.deepEqual(book.structure,structure);assert.deepEqual(ready.storage.text(),{marks:[{block:structure.blocks[0].id,offset:0}]});assert.equal(closes,3);
});


test('fresh built-in demo survives typed imports, exact local bookmark/page, removal and cold selection identity',async()=>{
 const {createNativeProductRepository}=await import('../../prototype/product-catalog-repository.mjs');
 const {createNativeLibraryUi}=await import('../../prototype/product-native-library-ui.mjs');
 const id1='12345678-1234-1234-1234-123456789abc',id2='12345678-1234-1234-1234-123456789abd';
 const title='El búho de la luna',content='Una luz parpadeaba en lo alto de la torre. Massiel cerró los ojos un instante y oyó el viento acariciar los vitrales. Mushu se acomodó a su lado, tan tranquilo como si el tiempo hubiese decidido quedarse allí.\n\nUn búho cruzó el cielo y dejó caer una pluma dorada. Ella sonrió: quizá una nueva historia comenzaba esa noche.\n\nLa pluma dibujó un camino de luz hasta la biblioteca. Tras el cristal, el castillo descansaba. Mushu levantó la cabeza y siguió la luz con los ojos. Massiel volvió a abrir el libro; algunas aventuras empiezan sin salir de casa.';
 let rows=[],revision=1;const mutations=[],writes=[];
 const row=(id,name)=>({id,incarnation:id,title:name,format:'txt',page:0,collections:[],representation:'ORIGINAL',source:{id,sha:'a'.repeat(64),size:10}});
 const host={readRange:async()=>new Uint8Array(10),call:async(op,...args)=>{
  switch(op){
   case 'catalogStatus':return {mode:'ACTIVE',revision,pending:0,books:rows.length};
   case 'catalogList':assert.equal(args[0],revision);return {revision,nextOffset:-1,books:rows};
   case 'catalogLegacyDemo':case 'catalogLegacyRoomPreferences':return null;
   case 'catalogImport':{assert.equal(args[0],revision);const id=rows.length?id2:id1;rows.push(row(id,rows.length?title:'QA'));mutations.push(op);return {revision:++revision,book:{id}};}
   case 'catalogRemove':{assert.equal(args[0],revision);rows=rows.filter(r=>r.id!==args[2]);mutations.push(op);return {revision:++revision};}
   default:throw Error('Unexpected native operation '+op);
  }
 }};
 const map=new Map(),storage={getItem:key=>map.get(key)??null,setItem:(key,value)=>{writes.push(key);map.set(key,value);}};
 const options=()=>({host,state:{mode:'ACTIVE',revision},storage});
 const repo=await createNativeProductRepository(options());
 // Before the fix the real game alone supplied this fallback while native
 // initial.books was empty. Reproduce its actual visible state, not a seeded row.
 const demo=repo.initial.books[0]??{title,content};
 assert.equal(demo.content,content);
 const emptyImpostor={title,content};
 await assert.rejects(()=>repo.readReaderRecord(emptyImpostor),/Ejemplar obsoleto/);
 await assert.rejects(()=>repo.hydrateBook(emptyImpostor),/Ejemplar obsoleto/);
 await assert.rejects(()=>repo.persistProjection(()=>({books:[],bookIndex:0})),/Cuento historico inconsistente/);
 const record={anchor:{block:'b0',offset:0},marks:[{block:'b0',offset:0}]};
 await repo.saveReaderRecord(demo,2,'text',record);
 await repo.persistProjection(()=>({books:[demo],bookIndex:0,positions:{0:2},bookmarks:{0:2},motion:false}));
 let projected;const ui=createNativeLibraryUi({repository:repo,replaceBooks:next=>{projected=next;},changed:async()=>{}});
 await ui.importReceipt('saf','first',1);
 assert.deepEqual(projected.map(b=>b.title),[title,'QA']);
 assert.equal(projected[0],demo);assert.equal(rows.length,1);assert.equal(repo.initial.page,2);
 assert.deepEqual((await repo.readReaderRecord(demo)).record.text,record);
 const impostor={title,content};
 await assert.rejects(()=>repo.readReaderRecord(impostor),/Ejemplar obsoleto/);
 await assert.rejects(()=>repo.saveReaderRecord(impostor,0,'text',record),/Ejemplar obsoleto/);
 await assert.rejects(()=>repo.hydrateBook(impostor),/Ejemplar obsoleto/);
 await ui.importReceipt('saf','second',2);
 assert.equal(projected[0],demo);assert.equal(projected[2].title,title);assert.equal(projected[2].entryId,id2);assert.equal(rows.length,2);
 await repo.persistProjection(()=>({...repo.initial,bookIndex:2}));
 await assert.rejects(()=>repo.persistProjection(()=>({...repo.initial,books:repo.initial.books.slice(1)})),/Cuento historico inconsistente/);
 await assert.rejects(()=>repo.persistProjection(()=>({...repo.initial,books:[impostor,...repo.initial.books.slice(1)]})),/Cuento historico inconsistente/);
 await assert.rejects(()=>repo.persistProjection(()=>({...repo.initial,books:[demo,...repo.initial.books]})),/Cuento historico inconsistente/);
 await ui.useCases.remove(projected[1]);
 assert.equal(repo.initial.books[repo.initial.bookIndex].entryId,id2);
 const replay=await createNativeProductRepository(options());
 assert.equal(replay.initial.books[0].content,content);assert.equal(replay.initial.books[repo.initial.bookIndex].entryId,id2);
 assert.equal(replay.initial.bookIndex,1);assert.equal(replay.initial.positions[0],2);assert.equal(replay.initial.bookmarks[0],2);
 assert.deepEqual((await replay.readReaderRecord(replay.initial.books[0])).record.text,record);
 await replay.removeBook(replay.initial.books[1]);assert.equal(rows.length,0);assert.equal(replay.initial.books.length,1);assert.equal(replay.initial.bookIndex,0);
 assert.deepEqual(mutations,['catalogImport','catalogImport','catalogRemove','catalogRemove']);
 assert.ok(writes.every(k=>['bookhaven.native-demo-reader.v1','bookhaven.native-room-prefs.v1'].includes(k)));
});



test('legacy demo keeps its nonzero slot, exact bytes and markers without inserting a bundled duplicate',async()=>{
 const {createNativeProductRepository}=await import('../../prototype/product-catalog-repository.mjs');
 const id1='12345678-1234-1234-1234-123456789abc',id2='12345678-1234-1234-1234-123456789abd';
 const legacy={title:'El búho de la luna',content:'Texto histórico preservado sin sustituir.'},reader={anchor:{block:'b0',offset:3},marks:[{block:'b0',offset:3}]};
 const rows=[id1,id2].map((id,index)=>({id,incarnation:id,title:'QA'+index,format:'txt',page:index,collections:[],representation:'ORIGINAL',source:{id,sha:'a'.repeat(64),size:10}}));
 const host={readRange:async()=>new Uint8Array(10),call:async(op)=>{
  switch(op){case 'catalogStatus':return {mode:'ACTIVE',revision:9,pending:0,books:2};
   case 'catalogList':return {revision:9,nextOffset:-1,books:rows};
   case 'catalogLegacyDemo':return {book:{...legacy},index:1,page:4,bookmark:4,reader};
   case 'catalogLegacyRoomPreferences':return {prefs:{motion:false},selectedEntryId:id2};
   default:throw Error('Unexpected mutation '+op);}
 }};
 const map=new Map([['bookhaven-lab-state','exact old shelf'],['bookhaven.reader.v2','exact old reader']]),writes=[];
 const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>{writes.push(k);map.set(k,v);}};
 const repo=await createNativeProductRepository({host,state:{mode:'ACTIVE',revision:9},storage});
 assert.deepEqual(repo.initial.books.map(b=>b.title),['QA0',legacy.title,'QA1']);
 assert.equal(repo.initial.books[1].content,legacy.content);assert.equal(repo.initial.positions[1],4);assert.equal(repo.initial.bookmarks[1],4);assert.equal(repo.initial.bookIndex,2);
 assert.deepEqual((await repo.readReaderRecord(repo.initial.books[1])).record.text,reader);
 await repo.persistProjection(()=>({...repo.initial,bookIndex:1}));
 const cold=await createNativeProductRepository({host,state:{mode:'ACTIVE',revision:9},storage});
 assert.equal(cold.initial.bookIndex,1);assert.equal(cold.initial.books.filter(b=>!b.format).length,1);assert.equal(cold.initial.books[1].content,legacy.content);
 assert.equal(map.get('bookhaven-lab-state'),'exact old shelf');assert.equal(map.get('bookhaven.reader.v2'),'exact old reader');assert.deepEqual(writes,['bookhaven.native-room-prefs.v1']);
});

test('unresolved historical PDF never opens text or saves while original graphic path remains writable',async()=>{
 const {createNativeReaderStorage}=await import('../../prototype/product-native-reader-storage.mjs');
 const {mountPreparedPdfReader}=await import('../../prototype/pdf-prepared-reader.mjs');
 const old={anchor:{block:'p1-b0',offset:2},marks:[{block:'p1-b0',offset:1}]};
 const saved=[];const book={pdfKey:'qa'};
 const storage=await createNativeReaderStorage({readReaderRecord:async()=>({page:2,record:{text:old},preparedRestore:'UNRESOLVED',preparedAnchorPage:0}),saveReaderRecord:async(...args)=>{saved.push(args);return true;}},book,{preferences:{}});
 let oldDoc=globalThis.document,opened=0,original=0;
 const create=()=>({children:[],append(...items){this.children.push(...items);},remove(){this.removed=true;}});
 globalThis.document={createElement:create};
 try{
  const target=create(),view=mountPreparedPdfReader(target,book,{total:2},{page:2,audio:true,readerStorage:storage,preparedPagePorts:{getPage:()=>{opened++;throw Error('must not open');}},onOriginal:page=>{original=page;}});
  assert.equal(view.snapshot().unresolved,true);assert.equal(opened,0);
  assert.match(target.children[0].children[0].textContent,/posición anterior/);
  target.children[0].children[1].onclick();assert.equal(original,2);
  assert.equal(await storage.saveText(book,{anchor:{block:'p2-b0',offset:0}}),false);assert.equal(saved.length,0);
  assert.equal(await storage.saveGraphic(book,{index:1}),true);assert.deepEqual(storage.text(),old);
  assert.equal(saved.length,1);assert.equal(saved[0][2],'graphic');view.destroy();assert.equal(target.children[0].removed,true);
 }finally{globalThis.document=oldDoc;}
});

test('verified PDF restoration starts at the proved historical source page rather than graphic page',async()=>{
 const {mountPreparedPdfReader}=await import('../../prototype/pdf-prepared-reader.mjs');
 let oldDoc=globalThis.document,opened=[];
 const create=()=>({children:[],append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;},remove(){}});
 globalThis.document={createElement:create};
 try{
  const target=create();
  const view=mountPreparedPdfReader(target,{pdfKey:'qa'},{total:2,textPages:[1,2]},{page:2,readerStorage:{preparedRestore:'VERIFIED',preparedAnchorPage:1,text:()=>({anchor:{block:'p1-b0',offset:2}})},preparedPagePorts:{getPage:async(_key,page)=>{opened.push(page);throw Error('Stop before UI mount');}}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(view.snapshot().page,1);assert.deepEqual(opened,[1]);view.destroy();
 }finally{globalThis.document=oldDoc;}
});

test('native graphic reopen waits for pending mutation and reads confirmed new revision',async()=>{
 const {createNativeProductRepository}=await import('../../prototype/product-catalog-repository.mjs');
 const id='12345678-1234-1234-1234-123456789abc';let rev=2,record={},release,started,reads=0;
 const gate=new Promise(resolve=>release=resolve),mutationStarted=new Promise(resolve=>started=resolve);
 const row={id,incarnation:id,title:'QA',format:'cbr',page:0,collections:[],representation:'ORIGINAL',source:{id,sha:'a'.repeat(64),size:10}};
 const host={readRange:async()=>new Uint8Array(10),call:async(op,...args)=>{switch(op){
 case 'catalogStatus':return {mode:'ACTIVE',revision:rev,pending:0,books:1};case 'catalogList':return {revision:rev,nextOffset:-1,books:[row]};case 'catalogLegacyDemo':case 'catalogLegacyRoomPreferences':return null;
 case 'catalogProgress':assert.equal(args[0],rev);started();await gate;record.graphic=args[5].delta;return {revision:++rev};
 case 'catalogReaderRecord':reads++;assert.equal(args[0],rev);return {page:0,readerRecord:JSON.stringify(record)};
 default:throw Error(op);}}};
 const repo=await createNativeProductRepository({host,state:{mode:'ACTIVE',revision:2},storage:{getItem:()=>null,setItem:()=>{}}}),book=repo.initial.books.find(b=>b.entryId===id);
 const write=repo.saveReaderRecord(book,0,'graphic',{index:1});await mutationStarted;const read=repo.readReaderRecord(book);await Promise.resolve();assert.equal(reads,0);
 release();await write;assert.deepEqual((await read).record.graphic,{index:1});assert.equal(reads,1);assert.equal(repo.revision,3);
});
