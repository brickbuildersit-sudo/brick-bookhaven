// Exact synthetic native-worker stage only. Diagnostics; no policy/timeouts.
import {readFileSync,writeFileSync,copyFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
const [r,o]=process.argv.slice(2),root=resolve(r),out=resolve(o),lab=join(root,'labs/native-durable-media/game-vertical'),target=join(out,'src/org/brick/bookhaven/r13'),logical=join(out,'src/lab/bookhaven/logical'),proto=join(out,'assets/prototype');
if(process.env.BOOKHAVEN_CBZ_READER_DIAGNOSTIC!=='1'||!existsSync(join(out,'synthetic-native-cbz-admission-enabled'))||readFileSync(join(out,'large-profile-name'),'utf8').trim()!=='hundred')throw Error('Exact native CBZ worker diagnostic only');
for(const [f,d] of [['committed-reader-diagnostic.mjs',proto],['ReaderDiagnostic.java',target]]){if(existsSync(join(d,f)))throw Error('Diagnostic collision');copyFileSync(join(lab,f),join(d,f));}
function change(file,edits){let s=readFileSync(file,'utf8');for(const [a,b] of edits){if(s.split(a).length!==2)throw Error('Reader diagnostic preimage '+a.slice(0,100));s=s.replace(a,b);}writeFileSync(file,s);}
const imp="import {readerMark,readerCode} from './committed-reader-diagnostic.mjs';\n";
change(join(proto,'game-native-authority.mjs'),[
 ["import {LARGE_PROFILE} from './native-large-profile.mjs';",imp+"import {LARGE_PROFILE} from './native-large-profile.mjs';\nlet diagnosticCommittedRead=false;"],
 ['async function saveComicIndex(row,index){\n  try{','async function saveComicIndex(row,index){\n  readerMark("INDEX_WRITE_BEGIN");try{'],
 ["console.info('BH_COMIC_INDEX_SAVED');","console.info('BH_COMIC_INDEX_SAVED');readerMark('INDEX_WRITE_OK');"],
 ["catch(error){console.info('BH_COMIC_INDEX_WRITE_SKIPPED '+String(error.message).slice(0,80));}","catch(error){readerMark('INDEX_WRITE_ERR',readerCode(error));console.info('BH_COMIC_INDEX_WRITE_SKIPPED');}"],
 ['const cache=await secure.call(\'libraryComicIndexRead\',...comicIndexArgs(row)),onMetric=',"readerMark('INDEX_READ_BEGIN');const cache=await secure.call('libraryComicIndexRead',...comicIndexArgs(row));readerMark(cache?'INDEX_HIT':'INDEX_MISS');const onMetric="],
 ["if(cache){try{const index=await open({cache,verifiedSourceWitness:","if(cache){try{readerMark('CACHE_BEGIN');const index=await open({cache,verifiedSourceWitness:"],
 ["console.info('BH_COMIC_INDEX_HIT');return index;","console.info('BH_COMIC_INDEX_HIT');readerMark('CACHE_HIT');return index;"],
 ["if(error.code!=='INVALID_COMIC_INDEX')throw error;console.info('BH_COMIC_INDEX_REBUILD');","readerMark('INDEX_ERR',readerCode(error));if(error.code!=='INVALID_COMIC_INDEX')throw error;console.info('BH_COMIC_INDEX_REBUILD');readerMark('CACHE_REBUILD');"],
 ['const index=await open({});await saveComicIndex(row,index.cache);return index;',"readerMark('INDEX_BUILD_BEGIN');const index=await open({});readerMark('INDEX_BUILD_END');await saveComicIndex(row,index.cache);return index;"],
 ['async function openStoredLarge(row,{signal}={}){\n   let read=null;','async function openStoredLarge(row,{signal}={}){\n   readerMark("STORED_OPEN");let read=null;'],
 ['async function access(fn,options={}){\n    return runMutation(async()=>{\n     const fresh=findRow(snapshot,row.record);require(isLarge(fresh),\'Large source owner\');',
 "async function access(fn,options={}){\n    readerMark('ACCESS_BEGIN');try{return await runMutation(async()=>{\n     readerMark('MUTATION_ENTER');const fresh=findRow(snapshot,row.record);require(isLarge(fresh),'Large source owner');readerMark('OWNER_MATCH');"],
 ["      const grant=await openSourceRangeWithRetry(secure,owner,current,undefined,()=>console.info('BH_RANGE_OPEN_RETRY'));","      readerMark('OPEN_SEND');const grant=await openSourceRangeWithRetry(secure,owner,current,undefined,()=>console.info('BH_RANGE_OPEN_RETRY'));readerMark('OPEN_REPLY');"],
 ["'Large stored proof');}","'Large stored proof');readerMark('OPEN_PROVED');}"],
 ["const ticket=await secure.call('libraryIssueSourceRange',grant.handle,...owner,offset,count);require(ticket.size===fresh.size,'Stored range size');","if(!diagnosticCommittedRead)readerMark('FIRST_GRANT_BEGIN');const ticket=await secure.call('libraryIssueSourceRange',grant.handle,...owner,offset,count);if(!diagnosticCommittedRead)readerMark('FIRST_GRANT_END');require(ticket.size===fresh.size,'Stored range size');"],
 ['try{return await fn();}finally{read=null;await closeSourceRangeRecover(secure,owner,grant.handle);}\n    });',"try{return await fn();}finally{read=null;readerMark('CLOSE_BEGIN');try{await closeSourceRangeRecover(secure,owner,grant.handle);readerMark('CLOSE_END');}catch(error){readerMark('CLOSE_ERR',readerCode(error));throw error;}}\n    });}catch(error){readerMark('STORED_ERR',readerCode(error));throw error;}"],
 ["require(same(index.record.metadata,row.record.metadata),'Large range metadata mismatch');","require(same(index.record.metadata,row.record.metadata),'Large range metadata mismatch');readerMark('METADATA_OK');"],
 ["async function rangeBytes(route,token,offset,count,size,signal){","async function rangeBytes(route,token,offset,count,size,signal){\n   const first=route==='/__native_range/'&&!diagnosticCommittedRead;if(first){diagnosticCommittedRead=true;readerMark('FIRST_FETCH_BEGIN');}try{"],
 ["return readExactNativeRange(response,count,signal);\n }","if(first)readerMark('FIRST_HEADERS');const task=readExactNativeRange(response,count,signal);if(!first)return task;const body=await task;readerMark('FIRST_BODY_END');return body;\n   }catch(error){if(first)readerMark('FIRST_RANGE_ERR',readerCode(error));throw error;}\n }"],
 ["getComic:async (key,options)=>{const row=snapshot.books.find(r=>r.record.comicKey===key);require(['cbz','cbr'].includes(row?.record.format),'Unknown native comic');","getComic:async (key,options)=>{readerMark('GET_COMIC');const row=snapshot.books.find(r=>r.record.comicKey===key);readerMark(row?'ROW_FOUND':'ROW_MISSING');require(['cbz','cbr'].includes(row?.record.format),'Unknown native comic');"],
 ["if(isLarge(row))return CBR_PACK&&row.record.format==='cbr'?openStoredCbr(row,options):openStoredLarge(row,options);","if(isLarge(row)){readerMark('ROUTE_LARGE');return CBR_PACK&&row.record.format==='cbr'?openStoredCbr(row,options):openStoredLarge(row,options);}readerMark('ROUTE_OTHER');"]
]);
change(join(proto,'secure-native.mjs'),[
 ['/** Cut 1: explicit async durability;', "import {readerWire,readerCode} from './committed-reader-diagnostic.mjs';\n/** Cut 1: explicit async durability;"],
 ["finish(reply.id,reply.ok?'resolve':'reject',reply.ok?reply.value:new Error(String(reply.error||'DENIED')));","readerWire(reply.ok?'ACK':'DENIED',pending.get(reply.id)?.diagnosticOp,reply.ok?'OK':readerCode(new Error(String(reply.error||'DENIED'))));finish(reply.id,reply.ok?'resolve':'reject',reply.ok?reply.value:new Error(String(reply.error||'DENIED')));"],
 ["const timer=setTimeout(()=>finish(id,'reject',new Error('BRIDGE_TIMEOUT')),timeout);","const timer=setTimeout(()=>{readerWire('TIMEOUT',op,'BRIDGE_TIMEOUT');finish(id,'reject',new Error('BRIDGE_TIMEOUT'));},timeout);"],
 ['pending.set(id,{resolve,reject,timer});',"pending.set(id,{resolve,reject,timer,diagnosticOp:op});readerWire('SEND',op);"]
]);
change(join(proto,'comic-reader.mjs'),[
 ["import {createGraphicDocumentSession} from './graphic-document-session.mjs';",imp+"import {createGraphicDocumentSession} from './graphic-document-session.mjs';"],
 ["(async()=>{try{if(!await source.open()||dead)return;if(pdfMode&&showPreparedHint(view.preparation))return;await render();}catch(error){console.info('BH_NATIVE_READER_ERROR '+error.message);if(!dead)status.textContent=pdfMode?'No se pudo abrir el PDF original.':'No se pudo abrir el archivo gráfico.';}})();",
 "(async()=>{try{readerMark('GRAPHIC_OPEN_BEGIN');if(!await source.open()||dead)return;readerMark('GRAPHIC_OPEN_OK');if(pdfMode&&showPreparedHint(view.preparation))return;readerMark('GRAPHIC_RENDER_BEGIN');await render();readerMark('GRAPHIC_RENDER_OK');}catch(error){readerMark('GRAPHIC_ERR',readerCode(error));if(!dead)status.textContent=pdfMode?'No se pudo abrir el PDF original.':'No se pudo abrir el archivo gráfico.';}})();"]
]);
change(join(target,'GameStorageOwner.java'),[
 ['queue.execute(()->execute(op,args,reply));','ReaderDiagnostic.mark("QUEUE",op,"OK");queue.execute(()->execute(op,args,reply));'],
 ['Object value=port.invoke(op,args);','ReaderDiagnostic.mark("EXEC",op,"OK");Object value=port.invoke(op,args);ReaderDiagnostic.mark("ACK",op,"OK");'],
 ['catch(Exception failure){if(!closed){android.util.Log.i("BH_NATIVE_GAME","STORAGE_FAILURE "+failure.getClass().getSimpleName());','catch(Exception failure){if(!closed){ReaderDiagnostic.mark("ERROR",op,ReaderDiagnostic.code(failure));android.util.Log.i("BH_NATIVE_GAME","STORAGE_FAILURE "+failure.getClass().getSimpleName());']
]);
change(join(target,'SecureNativeChannel.java'),[
 ['dispatcher.submit((String)op,(JSONArray)args,(success,value)->owner.post(()->{','dispatcher.submit((String)op,(JSONArray)args,(success,value)->owner.post(()->{ReaderDiagnostic.mark(success?"OWNER_OK":"OWNER_DENIED",(String)op,success?"OK":"OTHER");']
]);
change(join(logical,'VerticalStoragePort.java'),[
 ['Book book=admitSourceOwner(owner);Ref ref=book.refs.get("source");','Book book=admitSourceOwner(owner);android.util.Log.i("BH_CBZ_READER","NATIVE OWNER_MATCH OK");Ref ref=book.refs.get("source");'],
 ['VerifiedRangeReader reader=blobs.openVerifiedRead(ref);','android.util.Log.i("BH_CBZ_READER","NATIVE VERIFY_SOURCE_BEGIN OK");VerifiedRangeReader reader=blobs.openVerifiedRead(ref);android.util.Log.i("BH_CBZ_READER","NATIVE VERIFY_SOURCE_END OK");'],
 ['return sourceRangeDescriptor(binding,reader.proof.fingerprint);','android.util.Log.i("BH_CBZ_READER","NATIVE SOURCE_OPENED OK");return sourceRangeDescriptor(binding,reader.proof.fingerprint);']
]);
change(join(target,'NativeGameLabActivity.java'),[
 ['if(message.matches("BH_CBZ_NATIVE (READY_DELIVERED|SELECTED_GRANT_DENIED|SELECTED_ROUTE_DENIED|SEALED_DELIVERED|COMMIT_DELIVERED|RECONCILED) [0-9]{1,8}"))android.util.Log.i("BH_CBZ_NATIVE",message);',
  'if(message.matches("BH_CBZ_NATIVE (READY_DELIVERED|SELECTED_GRANT_DENIED|SELECTED_ROUTE_DENIED|SEALED_DELIVERED|COMMIT_DELIVERED|RECONCILED) [0-9]{1,8}"))android.util.Log.i("BH_CBZ_NATIVE",message);else if(message.matches("BH_CBZ_READER JS [A-Z_]{1,60} [A-Z_]{1,50} [0-9]{1,8}"))android.util.Log.i("BH_CBZ_READER",message);'],
 ['catch(Exception e){if(path.startsWith("/__native_range/")){','catch(Exception e){if(path.startsWith("/__native_range/")){android.util.Log.i("BH_CBZ_READER","NATIVE RANGE_ROUTE_ERR "+ReaderDiagnostic.code(e));']
]);
writeFileSync(join(out,'synthetic-committed-reader-diagnostic-enabled'),'1');
console.info('PASS reader diagnostic exact staged preimages only');
