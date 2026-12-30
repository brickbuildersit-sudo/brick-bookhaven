import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeCoverLoader} from '../prototype/product-native-cover-loader.mjs';
import {createNativeLibraryUi} from '../prototype/product-native-library-ui.mjs';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const image=new Blob(['synthetic bytes'],{type:'image/jpeg'});
const book=(extra={})=>({entryId:id(1),incarnation:id(2),source:{id:id(3)},format:'pdf',representation:'ORIGINAL',...extra});
const fake=()=>{const calls=[];const repo={nativeAuthority:true,revision:1,readCover:async(b,rear,opts)=>{calls.push(['cover',b.entryId,rear,opts.signal]);return image;},nativeRange:async b=>{calls.push(['open',b.entryId]);return {size:8,read:async(offset,count)=>{calls.push(['read',offset,count]);return new Uint8Array(count);},close:async()=>{calls.push(['close']);}};}};return {repo,calls};};
const render=async(_,sides,{rangeSource})=>{assert.equal(rangeSource.length,8);assert.deepEqual(await rangeSource.fetch(1,4),new Uint8Array(3));return [{blob:image,color:'#123456'}];};

test('native assigned front and rear use only owner cover reader, no source fallback',async()=>{
 const {repo,calls}=fake(),read=createNativeCoverLoader(repo,{render:()=>assert.fail('unexpected PDF render')});
 const b=book({coverFront:id(4),coverFrontKind:'assigned',coverFrontColor:'#abcdef',coverBack:id(5),coverBackKind:'pdf-back-cover',coverBackColor:'#123456'});
 assert.deepEqual(await read(b),{blob:image,color:'#abcdef',manual:true,provenance:'native-assigned'});
 assert.deepEqual(await read(b,{rear:true}),{blob:image,color:'#123456',manual:true,provenance:'native-assigned'});
 assert.equal(calls.length,2);assert.equal(calls[1][2],true);
 await read(b);assert.equal(calls.length,2,'same owner/revision cached');
 repo.revision++;await read(b);assert.equal(calls.length,3,'revision changes invalidate cache key');
});

test('native PDF range cover closes exact source and carries qualification result',async()=>{
 const {repo,calls}=fake(),read=createNativeCoverLoader(repo,{render});
 assert.deepEqual(await read(book()),{blob:image,color:'#123456',manual:false,provenance:'native-pdf'});
 assert.deepEqual(calls,[['open',id(1)],['read',1,3],['close']]);
});

test('legacy last page never fetched as back; actual PDF qualification may return no art',async()=>{
 const {repo,calls}=fake(),read=createNativeCoverLoader(repo,{render:async(_,sides)=>{assert.deepEqual(sides,[true]);return [null];}});
 assert.equal(await read(book({coverBack:id(5),coverBackKind:'pdf-last-page'}),{rear:true}),null);
 assert.deepEqual(calls,[['open',id(1)],['close']]);
});

test('non-PDF and derived source without trusted covers never render guessed page',async()=>{
 const {repo,calls}=fake(),read=createNativeCoverLoader(repo,{render});
 assert.equal(await read(book({format:'cbz'})),null);
 assert.equal(await read(book({representation:'LEGACY_DERIVED_V2'})),null);
 assert.deepEqual(calls,[]);
});

test('missing assigned data does not fall back to unrelated source',async()=>{
 const {repo,calls}=fake();repo.readCover=async()=>null;
 assert.equal(await createNativeCoverLoader(repo,{render})(book({coverFront:id(4),coverFrontKind:'assigned'})),null);
 assert.deepEqual(calls,[]);
});

test('abort and stale revision suppress late results, lease always closes',async()=>{
 const {repo,calls}=fake();const abort=new AbortController();
 const read=createNativeCoverLoader(repo,{render:async()=>{abort.abort();return [{blob:image,color:'#123456'}];}});
 await assert.rejects(read(book(),{signal:abort.signal}));assert.equal(calls.at(-1)[0],'close');
 const other=createNativeCoverLoader(repo,{render:async()=>{repo.revision++;return [{blob:image}];}});
 await assert.rejects(other(book()),/obsoleta/);assert.equal(calls.at(-1)[0],'close');
 assert.equal(await read(book(),{signal:abort.signal}),null);
});

test('picker cancel is not mutation or projection; exact role and one-use receipt required',async()=>{
 const b=book(),calls=[],repository={revision:1,initial:{books:[b]},pickCover:async(_,role)=>{calls.push(role);return {cancelled:true};},assignCover:async()=>assert.fail('unexpected mutation')};
 const ui=createNativeLibraryUi({repository,replaceBooks:()=>assert.fail('unexpected projection'),changed:()=>{}});
 assert.equal(await ui.assignCover(b,'back'),null);assert.deepEqual(calls,['coverBack']);
 await assert.rejects(ui.assignCover(b,'wrong'));await assert.rejects(ui.assignCover(b,'front',image));
 repository.pickCover=async()=>({receipt:id(6),generation:1,unexpected:'bad'});await assert.rejects(ui.assignCover(b,'front'));
});

test('native assignment projects only acknowledged updated owner and exact receipt',async()=>{
 const b=book(),calls=[],updated={...b,coverFront:id(4),coverFrontKind:'assigned',coverFrontColor:'#123456'};
 const repository={revision:1,initial:{books:[b]},pickCover:async(_,role)=>{calls.push(['pick',role]);return {receipt:id(5),generation:2};},assignCover:async(_,role,receipt,generation)=>{calls.push(['assign',role,receipt,generation]);repository.revision++;repository.initial={books:[updated]};}};
 const ui=createNativeLibraryUi({repository,replaceBooks:rows=>calls.push(['project',rows[0].coverFront]),changed:()=>calls.push(['changed'])});
 assert.deepEqual(await ui.assignCover(b,'front'),{coverFront:id(4),coverFrontKind:'assigned',coverFrontColor:'#123456'});
 assert.deepEqual(calls,[['pick','coverFront'],['assign','coverFront',id(5),2],['project',id(4)],['changed']]);
});

test('picker stale revision and unconfirmed projection never publish cover',async()=>{
 const b=book(),repository={revision:1,initial:{books:[b]},pickCover:async()=>{repository.revision++;return {receipt:id(5),generation:2};},assignCover:async()=>assert.fail('stale mutation')};
 const ui=createNativeLibraryUi({repository,replaceBooks:()=>assert.fail('unexpected projection'),changed:()=>{}});
 await assert.rejects(ui.assignCover(b,'front'),/no confirmada/);
 repository.pickCover=async()=>({receipt:id(5),generation:3});repository.assignCover=async()=>{};
 await assert.rejects(ui.assignCover(b,'front'),/no confirmada/);
});

test('native exact source rejects forged cover owner source id, SHA and size before any read',async()=>{
 const {createNativeProductRepository}=await import('../prototype/product-catalog-repository.mjs');
 const row={id:id(1),incarnation:id(2),source:{id:id(3),sha:'a'.repeat(64),size:10},title:'EPUB',format:'epub',representation:'ORIGINAL',page:0,collections:[]};
 const calls=[],host={readRange:async()=>assert.fail('unexpected range'),call:async(op)=>{calls.push(op);switch(op){
  case 'catalogStatus':return {mode:'ACTIVE',revision:1,pending:0,books:1};
  case 'catalogList':return {revision:1,nextOffset:-1,books:[row]};
  case 'catalogLegacyDemo':case 'catalogLegacyRoomPreferences':return null;default:throw Error(op);
 }}};
 const repo=await createNativeProductRepository({host,state:{mode:'ACTIVE',revision:1},storage:{getItem:()=>null,setItem:()=>assert.fail('no writes')}});
 const actual=repo.initial.books.find(b=>b.entryId===row.id),before=calls.length;
 for(const extra of [{id:id(9)},{sha:'b'.repeat(64)},{size:11}])await assert.rejects(repo.nativeRange({...actual,source:{...actual.source,...extra}}));
 await assert.rejects(repo.nativeRange({...actual,incarnation:id(7)}));assert.equal(calls.length,before);
});

test('assigned EPUB source read denial has no embedded fallback',async()=>{
 const {repo,calls}=fake();repo.readCover=async()=>{throw Error('Cover hash mismatch');};
 assert.equal(await createNativeCoverLoader(repo)(book({format:'epub',coverFront:id(4),coverFrontKind:'assigned'})),null);assert.deepEqual(calls,[]);
});

async function derivedCbzCoverFixture({oversize=false,corrupt=false,format='cbz'}={}){
 const {packDerivedPages}=await import('../prototype/product-derived-media.mjs');
 const rawSha='a'.repeat(64),first=new Blob([oversize?new Uint8Array(5*1024*1024+1):'first page'],{type:'image/png'}),second=new Blob(['second page'],{type:'image/png'});
 const b=book({format,representation:'LEGACY_DERIVED_V2',comicKey:id(3),contentHash:rawSha});
 const packed=await packDerivedPages(b,[{blob:first,width:100,height:150,name:'pages/1.png'},{blob:second,width:100,height:150,name:'pages/2.png'}],{verifyImage:async()=>{}});
 const bytes=new Uint8Array(await packed.blob.arrayBuffer()),base=8+new DataView(bytes.buffer).getUint32(4);if(corrupt)bytes[base]^=1;
 b.source={id:id(3),sha:packed.sha,size:packed.size};if(format==='epub'){delete b.comicKey;b.derivedProfile='decoded-pages';}let closed=0;const ranges=[];
 const repo={nativeAuthority:true,revision:1,readCover:async()=>assert.fail('No old cover ref'),nativeRange:async owner=>{assert.equal(owner.entryId,b.entryId);assert.equal(owner.incarnation,b.incarnation);assert.deepEqual(owner.source,b.source);return {size:bytes.length,read:async(offset,n)=>{ranges.push([offset,n]);return bytes.slice(offset,offset+n);},close:async()=>{closed++;}};}};
 return {repo,b,first,base,ranges,closed:()=>closed};
}
test('derived CBZ regenerated front uses exact verified first page, bounded normalization, no persistent cover',async()=>{
 const f=await derivedCbzCoverFixture();let normalized=0;const load=createNativeCoverLoader(f.repo,{normalize:async input=>{normalized++;assert.deepEqual(new Uint8Array(await input.arrayBuffer()),new Uint8Array(await f.first.arrayBuffer()));return {blob:image,color:'#123456'};}});
 assert.deepEqual(await load(f.b),{blob:image,color:'#123456',manual:false,provenance:'native-derived-cbz-first-page'});assert.equal(normalized,1);assert.equal(f.closed(),1);
 assert.ok(f.ranges.some(([offset])=>offset===f.base));assert.equal(await load(f.b,{rear:true}),null);assert.equal(f.closed(),1);
 f.repo.readCover=async()=>image;const assigned={...f.b,coverFront:id(5),coverFrontKind:'assigned',coverFrontColor:'#abcdef'};
 assert.deepEqual(await load(assigned),{blob:image,color:'#abcdef',manual:true,provenance:'native-assigned'});assert.equal(normalized,1);assert.equal(f.closed(),1);
});
test('derived CBZ cover denies oversized page before payload read, bad hash, stale revision, and no manual fallback',async()=>{
 for(const options of [{oversize:true},{corrupt:true}]){const f=await derivedCbzCoverFixture(options);const load=createNativeCoverLoader(f.repo,{normalize:async()=>assert.fail('Invalid image normalized')});assert.equal(await load(f.b),null);assert.equal(f.closed(),1);if(options.oversize)assert.ok(f.ranges.every(([offset])=>offset<f.base));}
 const forged=await derivedCbzCoverFixture();assert.equal(await createNativeCoverLoader(forged.repo,{normalize:async()=>assert.fail('Forged owner normalized')})({...forged.b,entryId:id(99)}),null);assert.equal(forged.ranges.length,0);
 const f=await derivedCbzCoverFixture();const stale=createNativeCoverLoader(f.repo,{normalize:async()=>{f.repo.revision++;return {blob:image,color:'#123456'};}});await assert.rejects(stale(f.b),/obsoleta/);assert.equal(f.closed(),1);
 f.repo.readCover=async()=>null;assert.equal(await stale({...f.b,coverFront:id(5),coverFrontKind:'assigned'}),null);assert.equal(f.closed(),1);
});

test('graphical EPUB cover uses verified first decoded page even before hydrate, never OPF/rear/manual fallback',async()=>{
 const f=await derivedCbzCoverFixture({format:'epub'});let normalized=0;
 const load=createNativeCoverLoader(f.repo,{normalize:async input=>{normalized++;assert.deepEqual(new Uint8Array(await input.arrayBuffer()),new Uint8Array(await f.first.arrayBuffer()));return {blob:image,color:'#123456'};}});
 assert.equal(f.b.comicKey,undefined);assert.deepEqual(await load(f.b),{blob:image,color:'#123456',manual:false,provenance:'native-derived-epub-first-page'});
 assert.equal(await load(f.b,{rear:true}),null);assert.equal(normalized,1);assert.equal(f.closed(),1);
 f.repo.readCover=async()=>null;assert.equal(await load({...f.b,coverFront:id(5),coverFrontKind:'assigned'}),null);assert.equal(f.closed(),1);
 for(const options of [{oversize:true},{corrupt:true}]){
  const denied=await derivedCbzCoverFixture({...options,format:'epub'});
  assert.equal(await createNativeCoverLoader(denied.repo,{normalize:async()=>assert.fail('Unverified image')})(denied.b),null);
  assert.equal(denied.closed(),1);if(options.oversize)assert.ok(denied.ranges.every(([offset])=>offset<denied.base));
 }
});

test('derived CBR first-page cover uses verified bounded source, never rear or stale assigned fallback',async()=>{
 const f=await derivedCbzCoverFixture({format:'cbr'});let normalized=0;
 const load=createNativeCoverLoader(f.repo,{normalize:async input=>{normalized++;assert.deepEqual(new Uint8Array(await input.arrayBuffer()),new Uint8Array(await f.first.arrayBuffer()));return {blob:image,color:'#123456'};}});
 assert.deepEqual(await load(f.b),{blob:image,color:'#123456',manual:false,provenance:'native-derived-cbr-first-page'});
 assert.equal(await load(f.b,{rear:true}),null);assert.equal(normalized,1);assert.equal(f.closed(),1);
 f.repo.readCover=async()=>null;assert.equal(await load({...f.b,coverFront:id(5),coverFrontKind:'assigned'}),null);assert.equal(f.closed(),1);
 for(const options of [{oversize:true},{corrupt:true}]){const denied=await derivedCbzCoverFixture({...options,format:'cbr'});
  assert.equal(await createNativeCoverLoader(denied.repo,{normalize:async()=>assert.fail('Unverified image')})(denied.b),null);assert.equal(denied.closed(),1);
  if(options.oversize)assert.ok(denied.ranges.every(([offset])=>offset<denied.base));}
});
test('stored original CBR embedded cover is native first-page artwork, not manual or rear fallback',async()=>{
 const {repo,calls}=fake();repo.readCover=async()=>image;const load=createNativeCoverLoader(repo);
 const b=book({format:'cbr',representation:'ORIGINAL',coverFront:id(4),coverFrontKind:'embedded',coverFrontColor:'#1e64c8'});
 assert.deepEqual(await load(b),{blob:image,color:'#1e64c8',manual:false,provenance:'native-cbr-embedded'});
 assert.equal(await load(b,{rear:true}),null);assert.deepEqual(calls,[]);
 assert.deepEqual(await load({...b,coverFront:id(5),coverFrontKind:'assigned'}),{blob:image,color:'#1e64c8',manual:true,provenance:'native-assigned'});
 repo.readCover=async()=>null;assert.equal(await load({...b,coverFront:id(6)}),null);assert.deepEqual(calls,[]);
});