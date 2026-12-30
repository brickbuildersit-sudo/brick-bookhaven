import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNativeProductRepository} from '../../prototype/product-catalog-repository.mjs';
import {createNativeLibraryUi} from '../../prototype/product-native-library-ui.mjs';

const id=n=>'12345678-1234-4234-8234-'+String(n).padStart(12,'0');
const row={id:id(1),incarnation:id(2),title:'Keep existing title',format:'txt',page:3,collections:[],representation:'ORIGINAL',source:{id:id(3),sha:'a'.repeat(64),size:10,kind:'txt'},summary:{contentHash:'a'.repeat(64)}};
function fake(){
 const calls=[];let response={revision:3,duplicate:true,book:row};
 const host={readRange:()=>assert.fail('No source access from UI'),call:async(op,...args)=>{calls.push(op);switch(op){
  case 'catalogStatus':return {mode:'ACTIVE',revision:3,pending:0,books:1};
  case 'catalogList':return {revision:3,nextOffset:-1,books:[row]};
  case 'catalogLegacyDemo':case 'catalogLegacyRoomPreferences':return null;
  case 'catalogImport':assert.deepEqual(args,[3,'saf',id(4),1]);return response;
  default:throw Error(op);
 }}};
 return {host,calls,setResponse:r=>{response=r;}};
}
async function repository(f){return createNativeProductRepository({host:f.host,state:{mode:'ACTIVE',revision:3},storage:{getItem:()=>null,setItem:()=>assert.fail('No browser writes')}});}
test('same-revision exact typed duplicate ACK returns existing book without projection or selection changes',async()=>{
 const f=fake(),repo=await repository(f),before=repo.initial.books.find(b=>b.entryId===row.id);
 const ui=createNativeLibraryUi({repository:repo,replaceBooks:()=>assert.fail('Duplicate must not replace shelf'),changed:()=>assert.fail('Duplicate must not change selection')});
 const got=await ui.importReceipt('saf',id(4),1);
 assert.equal(got.entryId,before.entryId);assert.equal(got.title,before.title);assert.equal(got.page,3);assert.equal(got.duplicate,true);
 assert.equal(repo.revision,3);assert.equal(before.duplicate,undefined);assert.equal(repo.initial.books.filter(b=>b.entryId).length,1);
 assert.equal(f.calls.filter(x=>x==='catalogStatus').length,1,'No refresh for no-op duplicate');
});
test('duplicate ACK cannot claim different incarnation, source or revision',async()=>{
 const f=fake(),repo=await repository(f);
 for(const response of [
  {revision:4,duplicate:true,book:row},{revision:2,duplicate:true,book:row},
  {revision:3,duplicate:true,book:{...row,incarnation:id(9)}},
  {revision:3,duplicate:true,book:{...row,source:{...row.source,sha:'b'.repeat(64)}}},
  {revision:3,duplicate:true,book:{...row,source:{...row.source,id:id(9)}}},
  {revision:3,duplicate:true,book:{...row,source:{...row.source,size:11}}},
  {revision:3,duplicate:true,book:{...row,source:{...row.source,kind:'pdf'}}},
  {revision:3,duplicate:false,book:row}
 ]){f.setResponse(response);await assert.rejects(repo.importNativeReceipt('saf',id(4),1));}
 assert.equal(repo.revision,3);assert.equal(repo.initial.books.filter(b=>b.entryId).length,1);
});

const derived={...row,id:id(10),incarnation:id(11),representation:'LEGACY_DERIVED_V2',source:{id:id(12),sha:'b'.repeat(64),size:901,kind:'application/x-bh-legacy-v2'}};
const rebind={revision:5,duplicate:false,book:derived,derivedRebind:{kind:'legacy-derived-txt-rebind',origin:'saf',receipt:id(4),generation:1,op:id(13),oldEntry:id(1),oldIncarnation:id(2),rawSha:'a'.repeat(64),rawSize:10}};
async function derivedRepository(response,projected=derived){
 let rev=3;const host={readRange:()=>assert.fail('No renderer source claim'),call:async(op,...args)=>{switch(op){
  case 'catalogStatus':return {mode:'ACTIVE',revision:rev,pending:0,books:rev===3?0:1};
  case 'catalogList':return {revision:rev,nextOffset:-1,books:rev===3?[]:[projected]};
  case 'catalogLegacyDemo':case 'catalogLegacyRoomPreferences':return null;
  case 'catalogImport':assert.deepEqual(args,[3,'saf',id(4),1]);rev=projected?.summary?.coverFront?6:5;return response;
  default:throw Error(op);
 }}};return repository({host});
}
test('typed TXT rebind ACK distinguishes raw historical hash from exact new derived envelope',async()=>{
 const repo=await derivedRepository(rebind),ack=await repo.importNativeReceipt('saf',id(4),1);
 assert.equal(ack.derivedRebind.rawSha,'a'.repeat(64));assert.equal(repo.revision,5);
 const restored=repo.initial.books.find(b=>b.entryId===derived.id);assert.equal(restored.representation,'LEGACY_DERIVED_V2');assert.equal(restored.source.sha,'b'.repeat(64));
});
test('derived import rejects absent, spoofed raw identity, receipt, old owner reuse, or projected envelope mismatch',async()=>{
 const {derivedRebind,...missing}=rebind;
 for(const response of [missing,{...rebind,revision:4},{...rebind,derivedRebind:{...derivedRebind,receipt:id(99)}},{...rebind,derivedRebind:{...derivedRebind,rawSha:'b'.repeat(64)}},{...rebind,derivedRebind:{...derivedRebind,oldEntry:derived.id}},{...rebind,book:{...derived,source:{...derived.source,kind:'txt'}}}]){
  const repo=await derivedRepository(response);await assert.rejects(repo.importNativeReceipt('saf',id(4),1));
 }
 const repo=await derivedRepository(rebind,{...derived,source:{...derived.source,sha:'c'.repeat(64)}});await assert.rejects(repo.importNativeReceipt('saf',id(4),1));
});

test('typed EPUB reflow rebind has an explicit format-specific ACK and raw source range',async()=>{
 const epub={...derived,format:'epub',summary:{...derived.summary,derivedProfile:'semantic-text'}},proof={...rebind.derivedRebind,kind:'legacy-derived-epub-rebind',rawSize:2_000_000},ack={...rebind,book:epub,derivedRebind:proof,embeddedCover:{status:'NONE'}};
 const repo=await derivedRepository(ack,epub),reply=await repo.importNativeReceipt('saf',id(4),1);
 assert.equal(reply.derivedRebind.kind,'legacy-derived-epub-rebind');assert.equal(repo.initial.books.find(b=>b.entryId===epub.id).format,'epub');
 for(const invalid of [{...ack,derivedRebind:{...proof,kind:'legacy-derived-txt-rebind'}},{...ack,derivedRebind:{...proof,rawSize:25*1024*1024+1}},{...ack,book:{...epub,format:'cbz'}}]){
  const denied=await derivedRepository(invalid,epub);await assert.rejects(denied.importNativeReceipt('saf',id(4),1));
 }
 const wrongProjection=await derivedRepository(ack,derived);await assert.rejects(wrongProjection.importNativeReceipt('saf',id(4),1));
});

test('CBZ decoded rebind ACK accepts large derived envelope but only full-SHA historical raw cap',async()=>{
 const cbz={...derived,format:'cbz',source:{...derived.source,size:150*1024*1024}},proof={...rebind.derivedRebind,kind:'legacy-derived-cbz-rebind',rawSize:64*1024*1024},ack={...rebind,book:cbz,derivedRebind:proof};
 const repo=await derivedRepository(ack,cbz);await repo.importNativeReceipt('saf',id(4),1);assert.equal(repo.initial.books.find(b=>b.entryId===cbz.id).format,'cbz');
 for(const invalid of [{...ack,derivedRebind:{...proof,rawSize:64*1024*1024+1}},{...ack,derivedRebind:{...proof,kind:'legacy-derived-epub-rebind'}},{...ack,book:{...cbz,source:{...cbz.source,size:401*1024*1024+1}}},{...ack,book:{...cbz,format:'cbr'}}]){
  const denied=await derivedRepository(invalid,cbz);await assert.rejects(denied.importNativeReceipt('saf',id(4),1));
 }
});

function derivedDuplicateHost(book){
 const calls=[];const proof={kind:`legacy-derived-${book.format}-duplicate`,origin:'saf',receipt:id(4),generation:1,op:id(13),rootEntry:id(1),rootIncarnation:id(2),rawSha:'a'.repeat(64),rawSize:10};
 const good={revision:3,duplicate:true,book,derivedDuplicate:proof};let response=good;
 const host={readRange:()=>assert.fail('No source access for duplicate'),call:async(op,...args)=>{calls.push(op);switch(op){
  case 'catalogStatus':return {mode:'ACTIVE',revision:3,pending:0,books:1};
  case 'catalogList':return {revision:3,nextOffset:-1,books:[book]};
  case 'catalogLegacyDemo':case 'catalogLegacyRoomPreferences':return null;
  case 'catalogImport':assert.deepEqual(args,[3,'saf',id(4),1]);return response;
  default:throw Error(op);
 }}};
 return {host,calls,good,proof,setResponse:r=>{response=r;}};
}
test('typed derived duplicate ACK keeps exact existing source and selection for all proved profiles',async()=>{
 for(const format of ['txt','epub','cbz','cbr']){
  const book={...derived,format,...(format==='epub'?{summary:{...derived.summary,derivedProfile:'semantic-text'}}:{})};const f=derivedDuplicateHost(book),repo=await repository(f);
  const existing=repo.initial.books.find(b=>b.entryId===book.id);
  const ui=createNativeLibraryUi({repository:repo,replaceBooks:()=>assert.fail('No replacement'),changed:()=>assert.fail('No selection change')});
  const result=await ui.importReceipt('saf',id(4),1);
  assert.equal(result.duplicate,true);assert.equal(result.entryId,existing.entryId);assert.equal(result.source.sha,book.source.sha);
  assert.equal(result.contentHash,f.proof.rawSha);assert.equal(repo.revision,3);assert.equal(f.calls.filter(x=>x==='catalogStatus').length,1);
  assert.equal(existing.duplicate,undefined);
  f.setResponse({...f.good,derivedDuplicate:{...f.proof,rootEntry:book.id,rootIncarnation:book.incarnation}});
  await repo.importNativeReceipt('saf',id(4),1); // unchanged original migration root
 }
});
test('typed derived duplicates reject spoofed receipt, historical fingerprint, root and existing envelope',async()=>{
 const f=derivedDuplicateHost(derived),repo=await repository(f),{good,proof}=f;
 const {derivedDuplicate,...missing}=good;
 const badProofs=[{kind:'legacy-derived-cbr-duplicate'},{origin:'drive'},{receipt:id(99)},{generation:2},{op:'invalid'},{rootEntry:derived.id},{rootIncarnation:derived.incarnation},{rootEntry:id(2)},{rootEntry:derived.source.id},{rawSha:derived.source.sha},{rawSize:0},{rawSize:1_000_001}];
 for(const response of [missing,{...good,revision:4},{...good,duplicate:false},{...good,derivedRebind:rebind.derivedRebind},...badProofs.map(p=>({...good,derivedDuplicate:{...proof,...p}})),
  {...good,book:{...derived,incarnation:id(99)}},{...good,book:{...derived,source:{...derived.source,id:id(99)}}},{...good,book:{...derived,source:{...derived.source,sha:'c'.repeat(64)}}},{...good,book:{...derived,source:{...derived.source,size:902}}},{...good,book:{...derived,summary:{contentHash:'c'.repeat(64)}}}]){
  f.setResponse(response);await assert.rejects(repo.importNativeReceipt('saf',id(4),1));
 }
 assert.equal(repo.revision,3);assert.equal(f.calls.filter(x=>x==='catalogStatus').length,1);
});

test('EPUB embedded cover uses separate exact receipt/revision, warning keeps source proper',async()=>{
 const epub={...derived,format:'epub',summary:{...derived.summary,derivedProfile:'semantic-text'}},proof={...rebind.derivedRebind,kind:'legacy-derived-epub-rebind'};
 const img={id:id(14),kind:'image/jpeg',sha:'c'.repeat(64),size:500};
 const covered={...epub,summary:{...epub.summary,coverFront:img.id,coverFrontKind:'embedded',coverFrontColor:'#2a2a2a'}};
 const receipt={kind:'cover',operation:id(15),before:5,revision:6,entry:epub.id,incarnation:epub.incarnation,digest:'d'.repeat(64)};
 const cover={status:'COMMITTED',imageSha:'e'.repeat(64),receipt,ref:img};
 const ack={...rebind,revision:6,book:covered,derivedRebind:proof,embeddedCover:cover};
 const repo=await derivedRepository(ack,covered),messages=[];
 const ui=createNativeLibraryUi({repository:repo,replaceBooks:()=>{},changed:()=>{},notify:message=>messages.push(message)});
 const result=await ui.importReceipt('saf',id(4),1);assert.equal(result.coverFront,img.id);assert.equal(result.coverFrontKind,'embedded');assert.equal(repo.revision,6);assert.equal(messages.length,0);
 const unavailable={...rebind,book:epub,derivedRebind:proof,embeddedCover:{status:'UNAVAILABLE'}};
 const pending=await derivedRepository(unavailable,epub);
 const warned=createNativeLibraryUi({repository:pending,replaceBooks:()=>{},changed:()=>{},notify:m=>messages.push(m)});
 assert.equal((await warned.importReceipt('saf',id(4),1)).entryId,epub.id);assert.equal(pending.revision,5);assert.match(messages[0],/portada integrada/);
 for(const invalid of [{...ack,revision:5},{...ack,embeddedCover:undefined},{...ack,embeddedCover:{...cover,receipt:{...receipt,entry:id(99)}}},{...ack,embeddedCover:{...cover,receipt:{...receipt,operation:proof.op}}},{...ack,embeddedCover:{...cover,receipt:{...receipt,before:4}}},{...ack,embeddedCover:{...cover,ref:{...img,id:epub.source.id}}},{...ack,embeddedCover:{...cover,ref:{...img,kind:'image/png'}}},{...ack,embeddedCover:{...cover,ref:{...img,size:350*1024+1}}},{...ack,book:{...covered,summary:{...covered.summary,coverFrontKind:'assigned'}}},{...ack,embeddedCover:{status:'NONE'}}]){
  const denied=await derivedRepository(invalid,covered);await assert.rejects(denied.importNativeReceipt('saf',id(4),1));
 }
 const missingProjection=await derivedRepository(ack,{...covered,summary:{...covered.summary,coverFront:id(99)}});await assert.rejects(missingProjection.importNativeReceipt('saf',id(4),1));
});

test('graphical EPUB typed rebind accepts exact decoded profile without OPF cover receipt',async()=>{
 const epub={...derived,format:'epub',source:{...derived.source,size:150*1024*1024},summary:{...derived.summary,derivedProfile:'decoded-pages'}};
 const proof={...rebind.derivedRebind,kind:'legacy-derived-epub-graphic-rebind',rawSize:25*1024*1024};
 const ack={...rebind,book:epub,derivedRebind:proof};
 const repo=await derivedRepository(ack,epub);await repo.importNativeReceipt('saf',id(4),1);
 const projected=repo.initial.books.find(b=>b.entryId===epub.id);assert.equal(projected.derivedProfile,'decoded-pages');assert.equal(projected.comicKey,undefined,'No guessed graphic key before hydration');
 for(const invalid of [{...ack,derivedRebind:{...proof,kind:'legacy-derived-epub-rebind'}},{...ack,derivedRebind:{...proof,rawSize:25*1024*1024+1}},{...ack,book:{...epub,source:{...epub.source,size:401*1024*1024+1}}},{...ack,embeddedCover:{status:'NONE'}},{...ack,book:{...epub,summary:{...epub.summary,derivedProfile:'semantic-text'}}},{...ack,book:{...epub,summary:{...epub.summary,coverFront:id(14)}}}]){
  const denied=await derivedRepository(invalid,epub);await assert.rejects(denied.importNativeReceipt('saf',id(4),1));
 }
 const wrongProjection=await derivedRepository(ack,{...epub,summary:{...epub.summary,derivedProfile:'semantic-text'}});await assert.rejects(wrongProjection.importNativeReceipt('saf',id(4),1));
});
test('graphical EPUB exact duplicate uses distinct no-op profile ACK',async()=>{
 const epub={...derived,format:'epub',source:{...derived.source,size:140*1024*1024},summary:{...derived.summary,derivedProfile:'decoded-pages'}};
 const f=derivedDuplicateHost(epub),repo=await repository(f);
 const correct={...f.proof,kind:'legacy-derived-epub-graphic-duplicate',rawSize:25*1024*1024};
 f.setResponse({...f.good,derivedDuplicate:correct});
 const reply=await repo.importNativeReceipt('saf',id(4),1);assert.equal(reply.duplicate,true);assert.equal(repo.revision,3);
 for(const invalid of [{...f.good,derivedDuplicate:{...correct,kind:'legacy-derived-epub-duplicate'}},{...f.good,derivedDuplicate:{...correct,rawSize:25*1024*1024+1}},{...f.good,derivedDuplicate:correct,embeddedCover:{status:'NONE'}},{...f.good,derivedDuplicate:correct,book:{...epub,summary:{...epub.summary,derivedProfile:'semantic-text'}}}]){
  f.setResponse(invalid);await assert.rejects(repo.importNativeReceipt('saf',id(4),1));
 }
 assert.equal(f.calls.filter(x=>x==='catalogStatus').length,1);
});

test('derived EPUB rejects missing or unknown profile in initial projection, rebind, duplicate or refreshed row',async()=>{
 for(const invalid of [undefined,'unknown']){
  const bad={...derived,format:'epub',summary:{...derived.summary,derivedProfile:invalid}};
  await assert.rejects(repository(derivedDuplicateHost(bad)),/Perfil EPUB histórico/);
  const good={...derived,format:'epub',summary:{...derived.summary,derivedProfile:'semantic-text'}};
  const proof={...rebind.derivedRebind,kind:'legacy-derived-epub-rebind'};
  const ack={...rebind,book:good,derivedRebind:proof,embeddedCover:{status:'NONE'}};
  const invalidAck=await derivedRepository({...ack,book:bad},good);await assert.rejects(invalidAck.importNativeReceipt('saf',id(4),1));
  const invalidProjection=await derivedRepository(ack,bad);await assert.rejects(invalidProjection.importNativeReceipt('saf',id(4),1));
  const f=derivedDuplicateHost(good),repo=await repository(f);f.setResponse({...f.good,book:bad});await assert.rejects(repo.importNativeReceipt('saf',id(4),1));
 }
});

test('typed CBR historical rebind uses exact raw/derived limits and source-only cover projection',async()=>{
 const cbr={...derived,format:'cbr',page:0,source:{...derived.source,size:150*1024*1024}},proof={...rebind.derivedRebind,kind:'legacy-derived-cbr-rebind',rawSize:64*1024*1024},ack={...rebind,book:cbr,derivedRebind:proof};
 const repo=await derivedRepository(ack,cbr);await repo.importNativeReceipt('saf',id(4),1);
 const book=repo.initial.books.find(b=>b.entryId===cbr.id);assert.equal(book.comicKey,cbr.source.id);assert.equal(book.coverFront,undefined);assert.equal(repo.revision,5);
 for(const invalid of [{...ack,derivedRebind:{...proof,kind:'legacy-derived-cbz-rebind'}},{...ack,derivedRebind:{...proof,rawSize:6}},{...ack,derivedRebind:{...proof,rawSize:64*1024*1024+1}},
  {...ack,book:{...cbr,source:{...cbr.source,size:401*1024*1024+1}}},{...ack,book:{...cbr,summary:{...cbr.summary,coverBack:id(14)}}},{...ack,embeddedCover:{status:'NONE'}}]){
  const denied=await derivedRepository(invalid,cbr);await assert.rejects(denied.importNativeReceipt('saf',id(4),1));
 }
 const wrong=await derivedRepository(ack,{...cbr,summary:{...cbr.summary,coverBack:id(14)}});await assert.rejects(wrong.importNativeReceipt('saf',id(4),1),/Portada CBR/);
});
test('derived CBR duplicate ACK cannot change existing cover, raw fingerprint or format',async()=>{
 const book={...derived,format:'cbr',source:{...derived.source,size:140*1024*1024},summary:{...derived.summary,coverFront:id(14),coverFrontKind:'assigned',coverFrontColor:'#123456'}};
 const f=derivedDuplicateHost(book),repo=await repository(f),reply=await repo.importNativeReceipt('saf',id(4),1);assert.equal(reply.duplicate,true);
 for(const invalid of [{...f.good,derivedDuplicate:{...f.proof,kind:'legacy-derived-cbz-duplicate'}},{...f.good,derivedDuplicate:{...f.proof,rawSize:64*1024*1024+1}},
  {...f.good,derivedDuplicate:{...f.proof,rawSha:'c'.repeat(64)}},{...f.good,book:{...book,summary:{...book.summary,coverFront:id(99)}}}]){f.setResponse(invalid);await assert.rejects(repo.importNativeReceipt('saf',id(4),1));}
 assert.equal(repo.revision,3);assert.equal(f.calls.filter(x=>x==='catalogStatus').length,1);assert.equal(repo.initial.books.find(b=>b.entryId===book.id).coverFront,id(14));
});
const originalCbr={...row,id:id(30),incarnation:id(31),format:'cbr',page:0,source:{id:id(32),sha:'a'.repeat(64),size:850,kind:'cbr'},summary:{contentHash:'a'.repeat(64)}};
const cbrCoverBase={kind:'original-cbr-cover',origin:'saf',receiptId:id(4),generation:1,sourceOperation:id(33),sourceRevision:5};
const cbrEmbeddedRef={id:id(34),sha:'d'.repeat(64),kind:'image/jpeg',size:1500};
const coveredOriginalCbr={...originalCbr,summary:{...originalCbr.summary,coverFront:cbrEmbeddedRef.id,coverFrontKind:'embedded',coverFrontColor:'#1e64c8'}};
const cbrEmbeddedReceipt={operation:id(35),before:5,revision:6,entry:originalCbr.id,incarnation:originalCbr.incarnation,kind:'cover',digest:'e'.repeat(64)};
const cbrCoverAck={revision:6,duplicate:false,book:coveredOriginalCbr,originalCbrCover:{...cbrCoverBase,status:'COMMITTED',receipt:cbrEmbeddedReceipt,ref:cbrEmbeddedRef,imageSha:'f'.repeat(64)}};
test('original CBR cover ACK is separately bound to source import and exact +3 cover receipt/projection',async()=>{
 const repo=await derivedRepository(cbrCoverAck,coveredOriginalCbr);await repo.importNativeReceipt('saf',id(4),1);assert.equal(repo.revision,6);
 const projected=repo.initial.books.find(b=>b.entryId===originalCbr.id);assert.equal(projected.coverFront,cbrEmbeddedRef.id);assert.equal(projected.coverFrontKind,'embedded');
 const proof=cbrCoverAck.originalCbrCover;
 for(const invalid of [{...cbrCoverAck,originalCbrCover:undefined},{...cbrCoverAck,revision:5},{...cbrCoverAck,originalCbrCover:{...proof,sourceRevision:4}},
  {...cbrCoverAck,originalCbrCover:{...proof,receiptId:id(99)}},{...cbrCoverAck,originalCbrCover:{...proof,sourceOperation:originalCbr.id}},
  {...cbrCoverAck,originalCbrCover:{...proof,receipt:{...cbrEmbeddedReceipt,operation:proof.sourceOperation}}},
  {...cbrCoverAck,originalCbrCover:{...proof,receipt:{...cbrEmbeddedReceipt,entry:id(99)}}},
  {...cbrCoverAck,originalCbrCover:{...proof,imageSha:'bad'}},{...cbrCoverAck,originalCbrCover:{...proof,ref:{...cbrEmbeddedRef,size:350*1024+1}}},
  {...cbrCoverAck,book:{...coveredOriginalCbr,summary:{...coveredOriginalCbr.summary,coverBack:id(90)}}}]){
  const denied=await derivedRepository(invalid,coveredOriginalCbr);await assert.rejects(denied.importNativeReceipt('saf',id(4),1));
 }
 const wrong=await derivedRepository(cbrCoverAck,{...coveredOriginalCbr,summary:{...coveredOriginalCbr.summary,coverFront:id(99)}});await assert.rejects(wrong.importNativeReceipt('saf',id(4),1),/Portada CBR/);
});
test('original CBR unavailable cover leaves source-only +2 acknowledged and warns without undoing source',async()=>{
 const ack={revision:5,duplicate:false,book:originalCbr,originalCbrCover:{...cbrCoverBase,status:'UNAVAILABLE'}},repo=await derivedRepository(ack,originalCbr),notes=[];
 const ui=createNativeLibraryUi({repository:repo,replaceBooks:()=>{},changed:()=>{},notify:note=>notes.push(note)});const live=await ui.importReceipt('saf',id(4),1);
 assert.equal(live.entryId,originalCbr.id);assert.equal(live.coverFront,undefined);assert.equal(repo.revision,5);assert.equal(notes.length,1);
 for(const invalid of [{...ack,originalCbrCover:{...ack.originalCbrCover,receipt:cbrEmbeddedReceipt}},{...ack,book:{...originalCbr,summary:{...originalCbr.summary,coverFrontKind:'embedded'}}},
  {...ack,book:{...originalCbr,source:{...originalCbr.source,size:6}}}]){
  const denied=await derivedRepository(invalid,originalCbr);await assert.rejects(denied.importNativeReceipt('saf',id(4),1));
 }
});
test('original CBR duplicate ACK must not perform cover mutation or substitute assigned/embedded projection',async()=>{
 const f=derivedDuplicateHost(coveredOriginalCbr),repo=await repository(f),ack={revision:3,duplicate:true,book:coveredOriginalCbr};
 f.setResponse(ack);await repo.importNativeReceipt('saf',id(4),1);assert.equal(repo.revision,3);
 for(const invalid of [{...ack,originalCbrCover:cbrCoverAck.originalCbrCover},{...ack,book:{...coveredOriginalCbr,summary:{...coveredOriginalCbr.summary,coverFront:id(99)}}}]){
  f.setResponse(invalid);await assert.rejects(repo.importNativeReceipt('saf',id(4),1));
 }
 assert.equal(f.calls.filter(x=>x==='catalogStatus').length,1);
});