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
