import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {stageShelfTiming} from './stage-shelf-timing.mjs';
import {stageLibraryRasterCoverage} from './stage-library-raster-coverage.mjs';
export function stageCbrPhaseDiagnostic(out){
 const proto=join(out,'assets/prototype'),native=join(out,'src/org/brick/bookhaven/r13'),logical=join(out,'src/lab/bookhaven/logical');
 function change(path,edits){let s=readFileSync(path,'utf8');for(const [before,after] of edits){if(s.split(before).length!==2)throw Error('CBR phase preimage: '+before.slice(0,65));s=s.replace(before,after);}writeFileSync(path,s);}
 const jsTrace="const cbrTrace=phase=>console.info('BH_CBR_PHASE '+phase+' '+Math.round(performance.now()));\n";
 change(join(proto,'game-native-authority.mjs'),[
  ['const UUID=/^',jsTrace+'const UUID=/^'],
  ["const request=await secure.call('libraryStartSelection');","cbrTrace('picker-start');const request=await secure.call('libraryStartSelection');cbrTrace('picker-receipt');"],
  ["const result=await secure.call('libraryPollSelection',request);","cbrTrace('poll-send');const result=await secure.call('libraryPollSelection',request);cbrTrace(['PENDING','READY_RANGE','READY','CANCELLED'].includes(result?.status)?'poll-'+result.status:'poll-invalid');"],
  ["}catch(error){await secure.call('libraryCancelSelection',request).catch(()=>{});throw error;}","}catch(error){cbrTrace(error?.message==='BRIDGE_TIMEOUT'?'picker-timeout':'picker-error');await secure.call('libraryCancelSelection',request).catch(()=>{});throw error;}"],
  ["let status=await secure.call(restore?'libraryStartCbrRestore':'libraryStartLargeImport',...args);","cbrTrace('import-send');let status=await secure.call(restore?'libraryStartCbrRestore':'libraryStartLargeImport',...args);cbrTrace('import-ack');"]
 ]);
 change(join(proto,'secure-native.mjs'),[
  ["const timer=setTimeout(()=>finish(id,'reject',new Error('BRIDGE_TIMEOUT')),timeout);","const traced=typeof op==='string'&&['librarySealSelectedRange','libraryCbrOpen','libraryCbrCatalogue','libraryCbrIssue','libraryCbrClose','libraryCbrRemove','libraryCbrCollect'].includes(op);const trace=phase=>{if(traced)console.info('BH_CBR_PHASE '+phase+'-'+op+' '+Math.round(performance.now()));};const timer=setTimeout(()=>{trace('wire-timeout');finish(id,'reject',new Error('BRIDGE_TIMEOUT'));},timeout);"],
  ["pending.set(id,{resolve,reject,timer});","pending.set(id,{resolve,reject,timer,trace});trace('wire-send');"],
  ["finish(reply.id,reply.ok?'resolve':'reject',reply.ok?reply.value:new Error(String(reply.error||'DENIED')));","pending.get(reply.id)?.trace?.(reply.ok?'wire-ack':'wire-denied');finish(reply.id,reply.ok?'resolve':'reject',reply.ok?reply.value:new Error(String(reply.error||'DENIED')));"]
 ]);
 change(join(proto,'android-fixture-chooser.mjs'),[
  ['const file=await nativeGameAuthority().pickSyntheticFile();if(!file)return;',"const file=await nativeGameAuthority().pickSyntheticFile();console.info('BH_CBR_PHASE chooser-return '+Math.round(performance.now()));if(!file)return;"],
  ['submit([file]);',"console.info('BH_CBR_PHASE importer-submit '+Math.round(performance.now()));submit([file]);"]
 ]);
 change(join(native,'NativeGameLabActivity.java'),[
  ['web.setWebViewClient(new WebViewClient(){','web.setWebChromeClient(new WebChromeClient(){@Override public boolean onConsoleMessage(ConsoleMessage m){String message=m.message();if(message.matches("BH_CBR_PHASE [A-Za-z0-9_-]+ [0-9]+"))android.util.Log.i("BH_CBR_PHASE",message);return true;}});web.setWebViewClient(new WebViewClient(){']
 ]);
 change(join(native,'SecureNativeChannel.java'),[
  ['lastId=id;eventProxy=reply;','lastId=id;eventProxy=reply;boolean phaseOp=java.util.Arrays.asList("libraryStartSelection","libraryPollSelection","libraryCancelSelection","libraryStartLargeImport","libraryPollLargeImport","librarySealSelectedRange","libraryCbrOpen","libraryCbrCatalogue","libraryCbrIssue","libraryCbrClose","libraryCbrRemove","libraryCbrCollect").contains((String)op);if(phaseOp)android.util.Log.i("BH_CBR_PHASE","WIRE "+op);'],
  ['dispatcher.submit((String)op,(JSONArray)args,(success,value)->owner.post(()->{','dispatcher.submit((String)op,(JSONArray)args,(success,value)->owner.post(()->{if(phaseOp)android.util.Log.i("BH_CBR_PHASE","OWNER "+op+" "+success);']
 ]);
 change(join(native,'GameStorageOwner.java'),[
  ['queue.execute(()->execute(op,args,reply));','if(diag(op))android.util.Log.i("BH_CBR_PHASE","QUEUE "+op);queue.execute(()->execute(op,args,reply));'],
  ['private static boolean arity(String op,int n){','private static boolean diag(String op){return java.util.Arrays.asList("libraryStartSelection","libraryPollSelection","libraryCancelSelection","libraryStartLargeImport","libraryPollLargeImport","librarySealSelectedRange","libraryCbrOpen","libraryCbrCatalogue","libraryCbrIssue","libraryCbrClose","libraryCbrRemove","libraryCbrCollect").contains(op);}private static boolean arity(String op,int n){'],
  ['Object value=port.invoke(op,args);','if(diag(op))android.util.Log.i("BH_CBR_PHASE","EXEC "+op);Object value=port.invoke(op,args);if(diag(op))android.util.Log.i("BH_CBR_PHASE","ACK "+op);']
 ]);
 change(join(logical,'VerticalStoragePort.java'),[
  ['private void prepareLarge(LargePreparation prep){','private void prepareLarge(LargePreparation prep){android.util.Log.i("BH_CBR_PHASE","PREP_BEGIN");'],
  ['InputStream in=source.open(LargeComicProfile.FIXTURE_NAME);','InputStream in=source.open(LargeComicProfile.FIXTURE_NAME);android.util.Log.i("BH_CBR_PHASE","SOURCE_OPEN");'],
  ['if(CBR_PACK){\n                    CbrPackPreparer.Prepared prepared=', 'if(CBR_PACK){\n                    android.util.Log.i("BH_CBR_PHASE","SOURCE_VERIFIED");CbrPackPreparer.Prepared prepared='],
  ['preparedCbr=prepared;\n                }','preparedCbr=prepared;android.util.Log.i("BH_CBR_PHASE","PACK_VERIFIED");\n                }'],
  ['prep.error=new IOException("Large source preparation failed",failure);','for(Throwable c=failure;c!=null;c=c.getCause())android.util.Log.i("BH_CBR_PHASE","PREP_ERROR "+c.getClass().getSimpleName());prep.error=new IOException("Large source preparation failed",failure);']
 ]);
 change(join(native,'GameCbrPreparer.java'),[
  ['boolean bound=context.bindService','android.util.Log.i("BH_CBR_PHASE","BIND_START");boolean bound=context.bindService'],
  ['ParcelFileDescriptor[] pipe=ParcelFileDescriptor.createPipe();','android.util.Log.i("BH_CBR_PHASE","BIND_READY");ParcelFileDescriptor[] pipe=ParcelFileDescriptor.createPipe();'],
  ['start(binder.get(),src,sink);','start(binder.get(),src,sink);android.util.Log.i("BH_CBR_PHASE","PARSER_STARTED");'],
  ['if(role==1)pages.add(page(file,name,sha));','if(role==1){pages.add(page(file,name,sha));if(pages.size()%10==0)android.util.Log.i("BH_CBR_PHASE","PAGES "+pages.size());}'],
  ['Path pack=stage.resolve("pages.bhp");','android.util.Log.i("BH_CBR_PHASE","SPOOL_COMPLETE");Path pack=stage.resolve("pages.bhp");'],
  ['return new Prepared(pack,proof);','android.util.Log.i("BH_CBR_PHASE","PACK_COMPLETE");return new Prepared(pack,proof);']
 ]);
 stageShelfTiming(out,'BH_CBR_PHASE');
 if(process.env.BOOKHAVEN_NATIVE_CBR_RASTER==='1')stageLibraryRasterCoverage(out,'BH_CBR_PHASE');
 writeFileSync(join(out,'synthetic-cbr-phase-enabled'),'1');
}
