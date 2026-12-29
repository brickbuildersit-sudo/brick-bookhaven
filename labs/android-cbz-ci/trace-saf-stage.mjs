// CI-only instrumentation. Exact anchor substitutions, no timing/authority mutations.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const out=process.argv[2];
const proto=join(out,'assets/prototype'),native=join(out,'src/org/brick/bookhaven/r13'),logical=join(out,'src/lab/bookhaven/logical');
function change(path,edits){let s=readFileSync(path,'utf8');for(const [before,after] of edits){if(s.split(before).length!==2)throw Error('SAF trace preimage '+before.slice(0,65));s=s.replace(before,after);}writeFileSync(path,s);}
const trace="const safTrace=phase=>console.info('BH_CBZ_SAF '+phase+' '+Math.round(performance.now()));\n";
change(join(proto,'game-native-authority.mjs'),[
 ['const UUID=/^',trace+'const UUID=/^'],
 ["const request=await secure.call('libraryStartSelection');","safTrace('picker-start');const request=await secure.call('libraryStartSelection');safTrace('picker-ack');"],
 ["const result=await secure.call('libraryPollSelection',request);","safTrace('poll-send');const result=await secure.call('libraryPollSelection',request);safTrace(['PENDING','READY_RANGE','READY','CANCELLED'].includes(result?.status)?'poll-'+result.status:'poll-invalid');"],
 ["if(result?.status==='READY_RANGE')return largeSelection(result,request);","if(result?.status==='READY_RANGE'){const file=largeSelection(result,request);safTrace('ready-proof');return file;}"],
 ["}catch(error){await secure.call('libraryCancelSelection',request).catch(()=>{});throw error;}","}catch(error){safTrace('picker-error-'+(['BRIDGE_TIMEOUT','STORAGE_OPERATION_FAILED','STORAGE_DENIED','Selected large proof','Selection expired','Selection state invalid','Invalid selection request'].includes(error?.message)?error.message.replaceAll(' ','-'):'OTHER'));await secure.call('libraryCancelSelection',request).catch(()=>{});throw error;}"]
]);
change(join(proto,'android-fixture-chooser.mjs'),[
 ["const file=await nativeGameAuthority().pickSyntheticFile();if(!file)return;","const file=await nativeGameAuthority().pickSyntheticFile();console.info('BH_CBZ_SAF chooser-return '+Math.round(performance.now()));if(!file)return;"],
 ["submit([file]);","console.info('BH_CBZ_SAF importer-submit '+Math.round(performance.now()));submit([file]);"],
 ["bar.textContent='Fuente no confirmada';","bar.textContent='Fuente no confirmada';console.info('BH_CBZ_SAF chooser-error-'+(['BRIDGE_TIMEOUT','STORAGE_OPERATION_FAILED','STORAGE_DENIED','Selected large proof','Selection expired','Selection state invalid','Invalid selection request','Biblioteca cerrada','Importador no disponible'].includes(error?.message)?error.message.replaceAll(' ','-'):'OTHER')+' '+Math.round(performance.now()));"]
]);
change(join(proto,'secure-native.mjs'),[
 ["const timer=setTimeout(()=>finish(id,'reject',new Error('BRIDGE_TIMEOUT')),timeout);","const traced=typeof op==='string'&&['libraryStartSelection','libraryPollSelection','libraryCancelSelection','libraryIssueSelectedRange','librarySealSelectedRange','libraryStartLargeImport','libraryPollLargeImport'].includes(op);const trace=phase=>{if(traced)console.info('BH_CBZ_SAF '+phase+'-'+op+' '+Math.round(performance.now()));};const timer=setTimeout(()=>{trace('wire-timeout');finish(id,'reject',new Error('BRIDGE_TIMEOUT'));},timeout);"],
 ["pending.set(id,{resolve,reject,timer});","pending.set(id,{resolve,reject,timer,trace});trace('wire-send');"],
 ["finish(reply.id,reply.ok?'resolve':'reject',reply.ok?reply.value:new Error(String(reply.error||'DENIED')));","pending.get(reply.id)?.trace?.(reply.ok?'wire-ack':'wire-denied');finish(reply.id,reply.ok?'resolve':'reject',reply.ok?reply.value:new Error(String(reply.error||'DENIED')));"]
]);
change(join(native,'NativeGameLabActivity.java'),[
 ['try{startActivityForResult(intent,PICK_SYNTHETIC);}','try{android.util.Log.i("BH_SAF","LAUNCH_REQUESTED");startActivityForResult(intent,PICK_SYNTHETIC);android.util.Log.i("BH_SAF","LAUNCH_DISPATCHED");}'],
 ['super.onActivityResult(request,result,data);if(request!=PICK_SYNTHETIC||pendingRequest==null)return;','super.onActivityResult(request,result,data);if(request!=PICK_SYNTHETIC||pendingRequest==null){android.util.Log.i("BH_SAF","RESULT_UNMATCHED");return;}android.util.Log.i("BH_SAF",result==RESULT_OK?"RESULT_OK":"RESULT_CANCELLED");'],
 ['web.setWebViewClient(new WebViewClient(){','web.setWebChromeClient(new WebChromeClient(){@Override public boolean onConsoleMessage(ConsoleMessage m){String message=m.message();if(message.matches("BH_CBZ_SAF [A-Za-z0-9_-]+ [0-9]+"))android.util.Log.i("BH_CBZ_SAF",message);return true;}});web.setWebViewClient(new WebViewClient(){']
]);
const ops='java.util.Arrays.asList("libraryStartSelection","libraryPollSelection","libraryCancelSelection","libraryIssueSelectedRange","librarySealSelectedRange","libraryStartLargeImport","libraryPollLargeImport")';
change(join(native,'SecureNativeChannel.java'),[
 ['lastId=id;eventProxy=reply;','lastId=id;eventProxy=reply;boolean safOp='+ops+'.contains((String)op);if(safOp)android.util.Log.i("BH_CBZ_SAF","WIRE "+op);'],
 ['dispatcher.submit((String)op,(JSONArray)args,(success,value)->owner.post(()->{','dispatcher.submit((String)op,(JSONArray)args,(success,value)->owner.post(()->{if(safOp)android.util.Log.i("BH_CBZ_SAF","OWNER "+op+" "+success);']
]);
change(join(native,'GameStorageOwner.java'),[
 ['queue.execute(()->execute(op,args,reply));','if(safDiag(op))android.util.Log.i("BH_CBZ_SAF","QUEUE "+op);queue.execute(()->execute(op,args,reply));'],
 ['private static boolean arity(String op,int n){','private static boolean safDiag(String op){return '+ops+'.contains(op);}private static boolean arity(String op,int n){'],
 ['if(op.contains("SourceRange"))android.util.Log.i("BH_NATIVE_RANGE","INVOKE "+op);','if(safDiag(op))android.util.Log.i("BH_CBZ_SAF","EXEC "+op);if(op.contains("SourceRange"))android.util.Log.i("BH_NATIVE_RANGE","INVOKE "+op);'],
 ['if(op.contains("SourceRange"))android.util.Log.i("BH_NATIVE_RANGE","ACK "+op);','if(safDiag(op))android.util.Log.i("BH_CBZ_SAF","ACK "+op);if(op.contains("SourceRange"))android.util.Log.i("BH_NATIVE_RANGE","ACK "+op);'],
 ['catch(Exception failure){if(!closed){android.util.Log.i("BH_NATIVE_GAME"','catch(Exception failure){if(safDiag(op))android.util.Log.i("BH_CBZ_SAF","EXEC_ERROR "+op+" "+failure.getClass().getSimpleName());if(!closed){android.util.Log.i("BH_NATIVE_GAME"']
]);
change(join(logical,'VerticalStoragePort.java'),[
 ['private void prepareLarge(LargePreparation prep){','private void prepareLarge(LargePreparation prep){android.util.Log.i("BH_CBZ_SAF","PREP_BEGIN");'],
 ['InputStream in=source.open(LargeComicProfile.FIXTURE_NAME);','InputStream in=source.open(LargeComicProfile.FIXTURE_NAME);android.util.Log.i("BH_CBZ_SAF","SOURCE_OPEN");'],
 ['require(LARGE_FINGERPRINT.equals(reader.proof.fingerprint)&&selectedRangeCurrent(prep.request,prep.revision),"Selected source proof");','android.util.Log.i("BH_CBZ_SAF","HASH_PROOF_DONE");require(LARGE_FINGERPRINT.equals(reader.proof.fingerprint)&&selectedRangeCurrent(prep.request,prep.revision),"Selected source proof");android.util.Log.i("BH_CBZ_SAF","REVISION_VERIFIED");'],
 ['selectedLarge=selected;selected=null;}','selectedLarge=selected;selected=null;android.util.Log.i("BH_CBZ_SAF","PREP_COMPLETE");}'],
 ['prep.error=new IOException("Large source preparation failed",failure);','for(Throwable c=failure;c!=null;c=c.getCause())android.util.Log.i("BH_CBZ_SAF","PREP_ERROR "+c.getClass().getSimpleName());prep.error=new IOException("Large source preparation failed",failure);'],
 ['largePreparation=null;\n        return new JSONObject().put("status","READY_RANGE")','largePreparation=null;android.util.Log.i("BH_CBZ_SAF","READY_RANGE");\n        return new JSONObject().put("status","READY_RANGE")']
]);

// Diagnostic-only phase split: no source content, path, URI, credentials or
// token; same exact staged changes for A and B. Never alter TTL or authority.
const phase="const cbzPhase=(name,id)=>console.info('BH_CBZ_PHASE '+name+' '+id+' '+Math.round(performance.now()));\n";
change(join(proto,'game-native-authority.mjs'),[
 ['const UUID=/^',phase+'let cbzRangeOrdinal=0;\nconst UUID=/^'],
 ['async function rangeBytes(route,token,offset,count,size,signal){','async function rangeBytes(route,token,offset,count,size,signal,diagId=0){'],
 ["const response=await fetcher(route+token,{headers:{Range:`bytes=${offset}-${offset+count-1}`},cache:'no-store',signal});","if(diagId)cbzPhase('fetch-begin',diagId);const response=await fetcher(route+token,{headers:{Range:`bytes=${offset}-${offset+count-1}`},cache:'no-store',signal});if(diagId)cbzPhase('headers',diagId);"],
 ['return readExactNativeRange(response,count,signal);',"return readExactNativeRange(response,count,signal,diagId?name=>cbzPhase(name,diagId):undefined);"],
 ["const ticket=await secure.call('libraryIssueSelectedRange',grant.handle,grant.request,grant.revision,offset,count);","const diagId=++cbzRangeOrdinal;cbzPhase('grant-begin',diagId);const ticket=await secure.call('libraryIssueSelectedRange',grant.handle,grant.request,grant.revision,offset,count);cbzPhase('grant-end',diagId);"],
 ["return rangeBytes('/__native_selected_range/',ticket.token,offset,count,file.size,signal);","return rangeBytes('/__native_selected_range/',ticket.token,offset,count,file.size,signal,diagId);"]
]);
change(join(proto,'serial-storage-transport.mjs'),[
 ['export async function readExactNativeRange(response,size,signal){','export async function readExactNativeRange(response,size,signal,diag){'],
 ['if(done)break;', "if(done){diag?.('body-eof');break;}"],
 ['output.set(value,bytes);bytes+=value.byteLength;', "if(bytes===0)diag?.('body-first');output.set(value,bytes);bytes+=value.byteLength;if(bytes===size)diag?.('body-exact');"],
 ['if(bytes!==size)throw Error(\'Native range truncated\');','if(bytes!==size)throw Error(\'Native range truncated\');diag?.(\'body-complete\');']
]);
change(join(proto,'comic-library.mjs'),[
 ['const DB=',phase+'let cbzBitmapOrdinal=0;\nconst DB='],
 ['const blob=new Blob([content],{type:mime(name)}),bitmap=await createImageBitmap(blob);',"const blob=new Blob([content],{type:mime(name)}),diagId=++cbzBitmapOrdinal;cbzPhase('bitmap-begin',diagId);const bitmap=await createImageBitmap(blob);cbzPhase('bitmap-end',diagId);"]
]);
change(join(proto,'zip-range-reader.mjs'),[
 ['export async function openZipRanges(',phase+'let cbzEntryOrdinal=0;\nexport async function openZipRanges('],
 ['const entry=await deferredEntryScope(e,headers,scoped,dir,pageSignal||signal),output=new Uint8Array(e.expanded);',"const diagId=++cbzEntryOrdinal;cbzPhase('entry-begin',diagId);const entry=await deferredEntryScope(e,headers,scoped,dir,pageSignal||signal),output=new Uint8Array(e.expanded);cbzPhase('header-proved',diagId);"],
 ['if(e.method===0)await copyStored(entry.proven,entry.read,output);else await inflateEntry(entry.proven,entry.read,output,Inflate);',"cbzPhase('payload-begin',diagId);if(e.method===0)await copyStored(entry.proven,entry.read,output);else await inflateEntry(entry.proven,entry.read,output,Inflate);cbzPhase('payload-end',diagId);"],
 ['cancellation(signal);cancellation(pageSignal);verifyZipOutput(output,e);',"cancellation(signal);cancellation(pageSignal);cbzPhase('crc-begin',diagId);verifyZipOutput(output,e);cbzPhase('crc-end',diagId);"]
]);
change(join(native,'NativeGameLabActivity.java'),[
 ['if(message.matches("BH_CBZ_SAF [A-Za-z0-9_-]+ [0-9]+"))android.util.Log.i("BH_CBZ_SAF",message);','if(message.matches("BH_CBZ_SAF [A-Za-z0-9_-]+ [0-9]+"))android.util.Log.i("BH_CBZ_SAF",message);else if(message.matches("BH_CBZ_PHASE (grant-begin|grant-end|fetch-begin|headers|body-first|body-exact|body-eof|body-complete|entry-begin|header-proved|payload-begin|payload-end|crc-begin|crc-end|bitmap-begin|bitmap-end) [0-9]{1,4} [0-9]{1,8}"))android.util.Log.i("BH_CBZ_PHASE",message);']
]);
change(join(logical,'SelectedSourceBroker.java'),[
 ['{stage=Stage.CANCELLED;name=null;}}','{android.util.Log.i("BH_CBZ_PHASE","BROKER_EXPIRE_"+(stage==Stage.PENDING?"PICK":"SOURCE")+" "+((clock.getAsLong()-since)/1000000L));stage=Stage.CANCELLED;name=null;}}'],
 ['if(closed||!id.equals(request))throw new IOException("Selection owner mismatch");','if(closed||!id.equals(request)){android.util.Log.i("BH_CBZ_PHASE","BROKER_OWNER_DENIED");throw new IOException("Selection owner mismatch");}'],
 ['if(stage!=Stage.READING||!selected.equals(name))throw new IOException("Preview revoked");','if(stage!=Stage.READING||!selected.equals(name)){android.util.Log.i("BH_CBZ_PHASE","BROKER_PREVIEW_DENIED_"+stage.name());throw new IOException("Preview revoked");}'],
 ['if(clock.getAsLong()-rangeStarted>=300_000_000_000L){stage=Stage.CANCELLED;','if(clock.getAsLong()-rangeStarted>=300_000_000_000L){android.util.Log.i("BH_CBZ_PHASE","BROKER_TOTAL_EXPIRE");stage=Stage.CANCELLED;']
]);
change(join(logical,'SelectedRangeSession.java'),[
 ['if(closed||sealed||!request.equals(owner)||revision!=rev)throw new IOException("Selected owner denied");','if(closed||sealed||!request.equals(owner)||revision!=rev){android.util.Log.i("BH_CBZ_PHASE","SELECTED_OWNER_DENIED");throw new IOException("Selected owner denied");}'],
 ['if(!authority.current(request,revision)){close();throw new IOException("Selected owner revoked");}','if(!authority.current(request,revision)){android.util.Log.i("BH_CBZ_PHASE","SELECTED_OWNER_REVOKED");close();throw new IOException("Selected owner revoked");}'],
 ['if(g==null||!g.token.equals(token)||expired(g))throw new IOException("Selected range expired or replay");','if(g==null||!g.token.equals(token)||expired(g)){android.util.Log.i("BH_CBZ_PHASE","SELECTED_GRANT_DENIED");throw new IOException("Selected range expired or replay");}'],
 ['return new FilterInputStream(reader.range(offset,length)){','InputStream diagnosticStream=reader.range(offset,length);android.util.Log.i("BH_CBZ_PHASE","NATIVE_WINDOW_OPEN "+offset+" "+length);return new FilterInputStream(diagnosticStream){\n            private long diagnosticBytes=0;private boolean diagnosticClosed=false;'],
 ['if(expired(g))throw new IOException("Selected range expired");','if(expired(g)){android.util.Log.i("BH_CBZ_PHASE","SELECTED_STREAM_GRANT_EXPIRE");throw new IOException("Selected range expired");}'],
 ['@Override public int read()throws IOException{try{authorize();return super.read();}catch(IOException failure){close();throw failure;}}','@Override public int read()throws IOException{try{authorize();int n=super.read();if(n>=0)diagnosticBytes++;else android.util.Log.i("BH_CBZ_PHASE","NATIVE_WINDOW_EOF "+offset+" "+length+" "+diagnosticBytes);return n;}catch(IOException failure){android.util.Log.i("BH_CBZ_PHASE","NATIVE_WINDOW_ERROR "+offset+" "+length+" "+diagnosticBytes);close();throw failure;}}'],
 ['@Override public int read(byte[] bytes,int off,int len)throws IOException{try{authorize();return super.read(bytes,off,len);}catch(IOException failure){close();throw failure;}}','@Override public int read(byte[] bytes,int off,int len)throws IOException{try{authorize();int n=super.read(bytes,off,len);if(n>0)diagnosticBytes+=n;else if(n<0)android.util.Log.i("BH_CBZ_PHASE","NATIVE_WINDOW_EOF "+offset+" "+length+" "+diagnosticBytes);return n;}catch(IOException failure){android.util.Log.i("BH_CBZ_PHASE","NATIVE_WINDOW_ERROR "+offset+" "+length+" "+diagnosticBytes);close();throw failure;}}\n            @Override public void close()throws IOException{try{super.close();}finally{if(!diagnosticClosed){diagnosticClosed=true;android.util.Log.i("BH_CBZ_PHASE","NATIVE_WINDOW_CLOSE "+offset+" "+length+" "+diagnosticBytes);}}}']
]);
// Exact commit result emitted only from already validated operation owner and
// post-commit reconciliation. No operation ID, hashes or record text logged.
change(join(proto,'game-native-authority.mjs'),[
 ["if(status.status==='COMMITTED')return status.snapshot;","if(status.status==='COMMITTED'){safTrace('import-committed');return status.snapshot;}"],
 ['if(staged.index)await saveComicIndex(findRow(snapshot,b),staged.index);','if(staged.index)await saveComicIndex(findRow(snapshot,b),staged.index);if(selections.has(staged.file)&&LARGE_PROFILE.kind===\'cbz\')safTrace(\'import-reconciled\');']
]);
change(join(logical,'VerticalStoragePort.java'),[
 ['largeImport=null;return new JSONObject().put("status","COMMITTED").put("opId",job.operation.toString()).put("snapshot",result);','largeImport=null;android.util.Log.i("BH_CBZ_SAF","NATIVE_IMPORT_COMMITTED");return new JSONObject().put("status","COMMITTED").put("opId",job.operation.toString()).put("snapshot",result);']
]);
