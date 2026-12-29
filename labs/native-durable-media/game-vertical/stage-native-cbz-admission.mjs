// Optional private synthetic-only stage overlay. NOT invoked by regular stage,
// and never permitted on generic CBZ, CBR, Drive or release. No base mutation.
import {readFileSync,writeFileSync,existsSync,copyFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
const [rootArg,outArg]=process.argv.slice(2);if(!rootArg||!outArg)throw Error('Exact source+stage required');
const root=resolve(rootArg),out=resolve(outArg),logical=join(out,'src/lab/bookhaven/logical'),proto=join(out,'assets/prototype');
const lab=join(root,'labs/native-durable-media/game-vertical'),core=join(root,'labs/native-durable-media/logical/src/lab/bookhaven/logical');
if(process.env.BOOKHAVEN_NATIVE_CBZ_ADMISSION!=='1'||process.env.BOOKHAVEN_NATIVE_LARGE_PROFILE!=='hundred'||process.env.BOOKHAVEN_NATIVE_RANGE_CBZ!=='1'||process.env.BOOKHAVEN_NATIVE_LARGE_CBZ!=='1'||process.env.BOOKHAVEN_NATIVE_SAF!=='1'||process.env.BOOKHAVEN_NATIVE_DRIVE||process.env.BOOKHAVEN_NATIVE_COMBINED||process.env.BOOKHAVEN_NATIVE_CBR||process.env.BOOKHAVEN_NATIVE_TRANSCRIPT)throw Error('Dedicated native PNG admission lab only');
for(const marker of ['synthetic-large-cbz-enabled','synthetic-range-cbz-enabled','synthetic-saf-enabled'])if(!existsSync(join(out,marker)))throw Error('Missing base native synthetic profile');
if(readFileSync(join(out,'large-profile-name'),'utf8').trim()!=='hundred')throw Error('Wrong large profile');
function copyExact(src,dst){if(existsSync(dst)){if(!readFileSync(src).equals(readFileSync(dst)))throw Error('Admission staged source collision');}else copyFileSync(src,dst);}
for(const f of ['CbzPngAdmission.java','NativeCbzAdmissionTask.java','SelectedCbzLease.java'])copyExact(join(core,f),join(logical,f));
copyExact(join(lab,'GameNativeCbzDecoder.java'),join(logical,'GameNativeCbzDecoder.java'));
function change(path,edits){let s=readFileSync(path,'utf8');for(const [a,b] of edits){if(s.split(a).length!==2)throw Error('Native CBZ stage preimage '+a.slice(0,80));s=s.replace(a,b);}writeFileSync(path,s);}
change(join(logical,'VerticalStoragePort.java'),[
 ['private volatile SelectedRangeSession selectedLarge;private UUID selectedLargeTicket;', 'private static final boolean NATIVE_CBZ_ADMISSION=true;\n    private volatile NativeCbzAdmissionTask.Receipt preparedCbz;\n    private volatile SelectedRangeSession selectedLarge;private UUID selectedLargeTicket;'],
 ['final UUID request;final long revision;volatile boolean cancelled;volatile IOException error;','final UUID request;final long revision;volatile boolean cancelled;volatile IOException error;\n        volatile NativeCbzAdmissionTask cbzTask;volatile NativeCbzAdmissionTask.Owner cbzOwner;volatile NativeCbzAdmissionTask.Receipt cbzReceipt;'],
 ['require(LARGE_FINGERPRINT.equals(reader.proof.fingerprint)&&selectedRangeCurrent(prep.request,prep.revision),"Selected source proof");',
  `require(LARGE_FINGERPRINT.equals(reader.proof.fingerprint)&&selectedRangeCurrent(prep.request,prep.revision),"Selected source proof");
                if(NATIVE_CBZ_ADMISSION){
                    require(LARGE_SELECTED&&"cbz".equals(LargeComicProfile.KIND)&&LargeComicProfile.PAGES==110&&android.os.Build.VERSION.SDK_INT>=28,"Native CBZ lab unavailable");
                    NativeCbzAdmissionTask.Owner owner=new NativeCbzAdmissionTask.Owner(navigation,prep.request,prep.revision,reader.proof.rawSha,reader.proof.fingerprint,reader.proof.size);
                    CbzPngAdmission.Control ctl=()->require(!revoked&&!prep.cancelled&&selectedRangeCurrent(prep.request,prep.revision),"Native CBZ owner retired");
                    NativeCbzAdmissionTask task=new NativeCbzAdmissionTask(owner,new SelectedCbzLease(reader,ctl),caller->caller.same(owner)&&!revoked&&!prep.cancelled&&selectedRangeCurrent(prep.request,prep.revision),new GameNativeCbzDecoder());
                    synchronized(this){require(!revoked&&!prep.cancelled&&largePreparation==prep,"CBZ preparation retired");prep.cbzOwner=owner;prep.cbzTask=task;}
                    android.util.Log.i("BH_CBZ_NATIVE","WORKER_BEGIN");task.run(owner);prep.cbzReceipt=task.take(owner);ctl.check();
                    android.util.Log.i("BH_CBZ_NATIVE","WORKER_EXACT_110");
                }`],
 ['selectedLarge=selected;selected=null;}','if(NATIVE_CBZ_ADMISSION){require(prep.cbzReceipt!=null&&prep.cbzReceipt.owner.same(prep.cbzOwner),"CBZ task receipt absent");preparedCbz=prep.cbzReceipt;}selectedLarge=selected;selected=null;}'],
 ['SelectedRangeSession selected=selectedLarge;if(selected==null)return new JSONObject().put("status","PENDING");',
  `SelectedRangeSession selected=selectedLarge;if(selected==null){
            JSONObject progress=new JSONObject().put("status","PENDING");
            if(NATIVE_CBZ_ADMISSION&&prep.cbzTask!=null&&prep.cbzOwner!=null){
                require(!revoked&&!prep.cancelled&&store.selectionRevisionCurrent(prep.revision),"CBZ preparation stale");
                NativeCbzAdmissionTask.Progress p=prep.cbzTask.progress(prep.cbzOwner);
                progress.put("validatedPages",p.verifiedPages);
            }return progress;
        }`],
 ['return new JSONObject().put("status","READY_RANGE").put("name",LargeComicProfile.FIXTURE_NAME).put("kind",LargeComicProfile.KIND).put("request",request.toString()).put("handle",selected.handle.toString()).put("revision",prep.revision).put("size",selected.reader.proof.size).put("hash",selected.reader.proof.rawSha).put("fingerprint",selected.reader.proof.fingerprint);',
  `JSONObject reply=new JSONObject().put("status","READY_RANGE").put("name",LargeComicProfile.FIXTURE_NAME).put("kind",LargeComicProfile.KIND).put("request",request.toString()).put("handle",selected.handle.toString()).put("revision",prep.revision).put("size",selected.reader.proof.size).put("hash",selected.reader.proof.rawSha).put("fingerprint",selected.reader.proof.fingerprint);
        if(NATIVE_CBZ_ADMISSION){
            NativeCbzAdmissionTask.Receipt proof=preparedCbz;require(proof!=null&&proof.owner.same(prep.cbzOwner)&&proof.pixelPages==110,"CBZ exact preparation missing");
            JSONArray dimensions=new JSONArray();for(CbzPngAdmission.Page page:proof.pages)dimensions.put(new JSONArray().put(page.dimensions.width).put(page.dimensions.height));
            JSONObject metadata=new JSONObject();for(Map.Entry<String,String> entry:proof.metadata.entrySet())metadata.put(entry.getKey(),entry.getValue());
            android.util.Log.i("BH_CBZ_NATIVE","NATIVE_READY_RECEIPT");reply.put("nativeCbz",new JSONObject().put("version",1).put("directoryDigest",proof.directoryDigest).put("centralDigest",proof.centralDigest).put("entries",proof.entries).put("pixelPages",proof.pixelPages).put("dimensions",dimensions).put("metadata",metadata));
        }return reply;`],
 ['arity(a,5);SelectedRangeSession selected=selectedLarge;require(LARGE_SELECTED&&selected!=null&&selected.handle.equals(uuid(a.get(0))),"Selected range handle");',
  'arity(a,5);SelectedRangeSession selected=selectedLarge;require(!NATIVE_CBZ_ADMISSION&&LARGE_SELECTED&&selected!=null&&selected.handle.equals(uuid(a.get(0))),"Selected range handle");'],
 ['require(LARGE_SELECTED&&selected!=null&&!mainFrame&&"GET".equals(method)&&url.matches("https://appassets\\\\.androidplatform\\\\.net/__native_selected_range/[a-f0-9-]{36}")',
  'require(!NATIVE_CBZ_ADMISSION&&LARGE_SELECTED&&selected!=null&&!mainFrame&&"GET".equals(method)&&url.matches("https://appassets\\\\.androidplatform\\\\.net/__native_selected_range/[a-f0-9-]{36}")'],
 ['UUID request=uuid(a.get(1));long rev=whole(a.get(2),MAX_REVISION);\n        selected.seal(request,rev);',
  'UUID request=uuid(a.get(1));long rev=whole(a.get(2),MAX_REVISION);\n        if(NATIVE_CBZ_ADMISSION)require(preparedCbz!=null&&preparedCbz.owner.same(new NativeCbzAdmissionTask.Owner(navigation,request,rev,selected.reader.proof.rawSha,selected.reader.proof.fingerprint,selected.reader.proof.size))&&preparedCbz.pixelPages==110,"Exact CBZ worker receipt required");\n        selected.seal(request,rev);'],
 ['require(LARGE_SELECTED&&largeImport==null&&selectedLarge!=null&&ticket.equals(selectedLargeTicket),"Large import admission");',
  'require(LARGE_SELECTED&&largeImport==null&&selectedLarge!=null&&ticket.equals(selectedLargeTicket),"Large import admission");if(NATIVE_CBZ_ADMISSION)require(!restore&&preparedCbz!=null&&preparedCbz.owner.same(new NativeCbzAdmissionTask.Owner(navigation,selectedLarge.request,selectedLarge.revision,selectedLarge.reader.proof.rawSha,selectedLarge.reader.proof.fingerprint,selectedLarge.reader.proof.size))&&preparedCbz.pixelPages==110&&store.selectionRevisionCurrent(selectedLarge.revision),"CBZ task or revision stale");'],
 ['UUID token=tickets.issue(f);selectedLargeTicket=token;','UUID token=tickets.issue(f);selectedLargeTicket=token;if(NATIVE_CBZ_ADMISSION)android.util.Log.i("BH_CBZ_NATIVE","NATIVE_SEALED");'],
 ['LargeImport job=new LargeImport(op,new JSONArray(a.toString()));largeImport=job;',
  'LargeImport job=new LargeImport(op,new JSONArray(a.toString()));largeImport=job;if(NATIVE_CBZ_ADMISSION)android.util.Log.i("BH_CBZ_NATIVE","NATIVE_IMPORT_STARTED");'],
 ['largeImport=null;return new JSONObject().put("status","COMMITTED").put("opId",job.operation.toString()).put("snapshot",result);','largeImport=null;if(NATIVE_CBZ_ADMISSION)android.util.Log.i("BH_CBZ_NATIVE","NATIVE_COMMITTED");return new JSONObject().put("status","COMMITTED").put("opId",job.operation.toString()).put("snapshot",result);'],
 ['LargePreparation prep=largePreparation;largePreparation=null;if(prep!=null)prep.cancelled=true;',
  'LargePreparation prep=largePreparation;largePreparation=null;if(prep!=null){prep.cancelled=true;if(prep.cbzTask!=null)try{prep.cbzTask.cancel();}catch(IOException ignored){}}preparedCbz=null;']
]);
change(join(proto,'game-native-authority.mjs'),[
 ["if(result?.status==='READY_RANGE')return largeSelection(result,request);","if(result?.status==='READY_RANGE')return largeSelection(result,request);if(result?.status==='PENDING'&&Object.hasOwn(result,'validatedPages'))require(integer(result.validatedPages,110),'Native CBZ progress denied');"],
 ['function largeSelection(grant,request){','function nativeCbzWitness(w){\n   require(w&&Object.keys(w).sort().join(",")==="centralDigest,dimensions,directoryDigest,entries,metadata,pixelPages,version"&&w.version===1&&w.directoryDigest===LARGE_PROFILE.directoryDigest&&w.centralDigest===LARGE_PROFILE.centralDigest&&w.entries===111&&w.pixelPages===110&&Array.isArray(w.dimensions)&&w.dimensions.length===110&&w.dimensions.every(x=>Array.isArray(x)&&x.length===2&&x[0]===1600&&x[1]===2400)&&w.metadata&&Object.keys(w.metadata).sort().join(",")==="series,title,writer"&&w.metadata.title===LARGE_PROFILE.title&&w.metadata.series===LARGE_PROFILE.series&&w.metadata.writer===LARGE_PROFILE.writer,"Exact CBZ worker witness");return w;\n }\n function largeSelection(grant,request){\n   nativeCbzWitness(grant.nativeCbz);'],
 ['async function parseSelectedLarge(file,grant,key){',`async function parseSelectedLarge(file,grant,key){
   if(LARGE_PROFILE.kind==='cbz'){
    const witness=nativeCbzWitness(grant.nativeCbz);await sealSelectedLarge(grant);
    staged.index=Object.freeze({version:1,directoryDigest:witness.directoryDigest,dimensions:Object.freeze(witness.dimensions.map(d=>Object.freeze([...d])))});
    return {title:witness.metadata.title,format:'cbz',content:'',comicKey:key,metadata:{...witness.metadata,pages:witness.dimensions.length,author:witness.metadata.writer,direction:'ltr'},warnings:[]};
   }`]
]);
writeFileSync(join(out,'synthetic-native-cbz-admission-enabled'),'1');
console.info('PASS exact opt-in native PNG CBZ admission stage; no selected per-page bridge');

// Fixed terminal receipt diagnostics and two deliberately denied synthetic
// selected-preview probes. No identifiers, data, file paths or credentials.
change(join(proto,'game-native-authority.mjs'),[
 ['const UUID=/^','const cbzNativeMark=phase=>console.info("BH_CBZ_NATIVE "+phase+" "+Math.round(performance.now()));\nconst UUID=/^'],
 ["if(status.status==='COMMITTED')return status.snapshot;","if(status.status==='COMMITTED'){cbzNativeMark('COMMIT_DELIVERED');return status.snapshot;}"],
 ['if(staged.index)await saveComicIndex(findRow(snapshot,b),staged.index);',"if(staged.index)await saveComicIndex(findRow(snapshot,b),staged.index);if(selections.has(staged.file)&&LARGE_PROFILE.kind==='cbz')cbzNativeMark('RECONCILED');"],
 ["grant.revision===snapshot.revision,'Selected large proof');","grant.revision===snapshot.revision,'Selected large proof');cbzNativeMark('READY_DELIVERED');"],
 ['const witness=nativeCbzWitness(grant.nativeCbz);await sealSelectedLarge(grant);',`const witness=nativeCbzWitness(grant.nativeCbz);
    let denied=false;try{await secure.call('libraryIssueSelectedRange',grant.handle,grant.request,grant.revision,0,4);}catch(error){denied=error?.message==='STORAGE_OPERATION_FAILED'||error?.message==='STORAGE_DENIED';}
    require(denied,'Selected admission grant unexpectedly accessible');cbzNativeMark('SELECTED_GRANT_DENIED');
    const rejected=await fetcher('/__native_selected_range/'+crypto.randomUUID(),{headers:{Range:'bytes=0-3'},cache:'no-store'});require(rejected.status===404,'Selected admission HTTP unexpectedly accessible');if(rejected.body)await rejected.body.cancel();cbzNativeMark('SELECTED_ROUTE_DENIED');
    await sealSelectedLarge(grant);cbzNativeMark('SEALED_DELIVERED');`]
]);
change(join(out,'src/org/brick/bookhaven/r13/NativeGameLabActivity.java'),[
 ['web.setWebViewClient(new WebViewClient(){','web.setWebChromeClient(new WebChromeClient(){@Override public boolean onConsoleMessage(ConsoleMessage m){String message=m.message();if(message.matches("BH_CBZ_NATIVE (READY_DELIVERED|SELECTED_GRANT_DENIED|SELECTED_ROUTE_DENIED|SEALED_DELIVERED|COMMIT_DELIVERED|RECONCILED) [0-9]{1,8}"))android.util.Log.i("BH_CBZ_NATIVE",message);return true;}});web.setWebViewClient(new WebViewClient(){']
]);
