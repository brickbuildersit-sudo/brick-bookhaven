// Lab-only missing-media recovery on the exact restored original PDF.
// Keeps app inert until an explicitly selected native source repairs it.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
function patch(file,changes){let s=readFileSync(file,'utf8');for(const [a,b] of changes){if(s.split(a).length!==2)throw Error('Repair preimage '+file+' '+a.slice(0,80));s=s.replace(a,b);}writeFileSync(file,s);}
export function stageNativeRepair(out){
 const logical=join(out,'src/lab/bookhaven/logical'),target=join(out,'src/org/brick/bookhaven/r13'),proto=join(out,'assets/prototype');
 patch(join(logical,'VerticalStoragePort.java'),[
 ['private final Path restorationRoot;','private UUID repairRequest;private final Path restorationRoot;'],
 ['case "libraryResumeRestore":return resumeRestore(a);','case "libraryResumeRestore":return resumeRestore(a);\n            case "libraryRepairStatus":arity(a,0);return repairStatus();\n            case "libraryDamageRepairFixture":return damageRepairFixture(a);\n            case "libraryRepairBegin":return repairBegin(a);\n            case "libraryRepairPoll":return repairPoll(a);'],
 ['    private Book uniqueRetiredOriginal(',`    private Book restoredRepairTarget(State s,Fixture fixture)throws IOException{
        Book target=null;for(Book b:s.books.values()){Ref ref=b.refs.get("source");if(!ref.sha.equals(fixture.hash))continue;require(target==null&&b.format.equals("pdf")&&b.refs.size()==1&&ref.size==fixture.size,"Ambiguous repair fixture");target=b;}
        if(target==null)return null;
        RestoreRecord r=store.restorationForEntry(target.id);require(r!=null&&r.done&&r.newIncarnation.equals(target.incarnation)&&r.media.equals(target.refs.get("source").id),"Repair requires verified restoration lineage");return target;
    }
    private Book repairOwner(JSONArray a,State s,boolean damaged)throws IOException,JSONException{
        long revision=whole(a.get(0),MAX_REVISION-1);UUID entry=uuid(a.get(1)),inc=uuid(a.get(2));
        require(s.mode==Mode.ACTIVE&&s.revision==revision&&s.pending.isEmpty(),"Stale repair authority");Book b=restoredRepairTarget(s,inspect("new.pdf"));
        require(b!=null&&b.id.equals(entry)&&b.incarnation.equals(inc),"Stale repair owner");require(blobs.verify(b.refs.get("source"))!=damaged,"Repair status changed");return b;
    }
    private Object repairStatus()throws IOException,JSONException{
        State s=store.read();if(s.mode!=Mode.ACTIVE||!s.pending.isEmpty())return JSONObject.NULL;
        Book b=restoredRepairTarget(s,inspect("new.pdf"));if(b==null||blobs.verify(b.refs.get("source")))return JSONObject.NULL;
        for(Book live:s.books.values())if(!live.id.equals(b.id))for(Ref ref:live.refs.values())require(blobs.verify(ref),"Other damaged source");
        return new JSONObject().put("revision",s.revision).put("entryId",b.id.toString()).put("incarnation",b.incarnation.toString()).put("hash",b.refs.get("source").sha);
    }
    private boolean damageRepairFixture(JSONArray a)throws IOException,JSONException{
        arity(a,3);State s=store.read();Book b=repairOwner(a,s,false);Ref ref=b.refs.get("source");
        for(Book live:s.books.values())if(!live.id.equals(b.id))require(!live.refs.containsValue(ref),"Shared live source cannot be faulted");
        blobs.quarantineForRepairTest(ref);return !blobs.verify(ref);
    }
    private String repairBegin(JSONArray a)throws IOException,JSONException{
        arity(a,3);require(picker!=null,"Repair selector disabled");repairOwner(a,store.read(),true);repairRequest=picker.begin();return repairRequest.toString();
    }
    private JSONObject repairPoll(JSONArray a)throws IOException,JSONException{
        arity(a,4);State s=store.read();Book b=repairOwner(a,s,true);UUID request=uuid(a.get(3));require(request.equals(repairRequest),"Repair request owner");
        SelectedSourceBroker.Claim claim=picker.claimNativeRepair(request,"new.pdf");
        if(!"READY".equals(claim.status)){if("CANCELLED".equals(claim.status))repairRequest=null;return new JSONObject().put("status",claim.status);}
        repairRequest=null;Fixture f=inspect(claim.name);Ref ref=b.refs.get("source");require(f.hash.equals(ref.sha)&&f.size==ref.size&&f.kind.equals(ref.kind),"Repair exact source mismatch");
        UUID token=UUID.randomUUID();authorizedOperation=b.id;authorizedMedia=ref.id;authorizedToken=token;authorizedFixture=f;
        try{repo.repairExact(s.revision,b.id,b.incarnation,ref.id,token);require(blobs.verify(ref),"Unverified repair");return new JSONObject().put("status","READY").put("entryId",b.id.toString()).put("incarnation",b.incarnation.toString()).put("revision",s.revision).put("hash",ref.sha);}
        finally{authorizedFixture=null;authorizedOperation=authorizedMedia=authorizedToken=null;}
    }
    private Book uniqueRetiredOriginal(`]
 ]);
 patch(join(target,'GameStorageOwner.java'),[
 ['"libraryResumeRestore"));','"libraryResumeRestore","libraryRepairStatus","libraryDamageRepairFixture","libraryRepairBegin","libraryRepairPoll"));'],
 ['case "libraryCollectRetired":case "librarySnapshot":','case "libraryRepairStatus":case "libraryCollectRetired":case "librarySnapshot":'],
 ['case "libraryLegacyBegin":case "libraryLegacyChunk":return n==3;','case "libraryLegacyBegin":case "libraryLegacyChunk":case "libraryDamageRepairFixture":case "libraryRepairBegin":return n==3;'],
 ['case "libraryMove":case "libraryRead":case "libraryRemove":return n==4;','case "libraryMove":case "libraryRead":case "libraryRemove":case "libraryRepairPoll":return n==4;']
 ]);
 patch(join(proto,'game-native-authority.mjs'),[
 ['restoreRetired,prepareCover','restoreRetired,simulateRepairFault,prepareCover'],
 [' async function restoreRetired(){',` async function simulateRepairFault(){
  return runMutation(async()=>{const row=snapshot.books.find(r=>r.record.title==='new PDF fixture');require(row,'Missing restored fixture');const b=row.record;require(await secure.call("libraryDamageRepairFixture",snapshot.revision,b.entryId,b.incarnation)===true,'Fault not confirmed');failClosed(new Error("Medio sintético aislado. Reabrir para reparar."));return true;});
 }
 async function restoreRetired(){`]
 ]);
 patch(join(proto,'native-game-composition.mjs'),[
 ['export async function startNativeGame(){',`async function explicitlyRepair(secure){
 let status;try{status=await secure.call("libraryRepairStatus");}catch(error){if(error.message!=="BRIDGE_TIMEOUT")throw error;status=await secure.call("libraryRepairStatus");}if(status===null)return;
 assert(Number.isSafeInteger(status.revision)&&typeof status.entryId==="string"&&typeof status.incarnation==="string"&&typeof status.hash==="string","Invalid repair status");
 const button=document.createElement("button");button.textContent="Reparar PDF QA";button.style.cssText="position:fixed;top:82px;left:4px;z-index:99999;font-size:12px;background:white;color:black;padding:4px";document.body.append(button);
 await new Promise(resolve=>{button.onclick=async()=>{button.disabled=true;let request;try{const args=[status.revision,status.entryId,status.incarnation];request=await secure.call("libraryRepairBegin",...args);const deadline=performance.now()+120000;
 while(performance.now()<deadline){const result=await secure.call("libraryRepairPoll",...args,request);if(result?.status==="CANCELLED"){button.textContent="Reparar PDF QA";return;}
 if(result?.status==="READY"){assert(result.entryId===status.entryId&&result.incarnation===status.incarnation&&result.revision===status.revision&&result.hash===status.hash,"Repair receipt mismatch");button.remove();resolve();return;}
 assert(result?.status==="PENDING","Invalid repair status");await new Promise(r=>setTimeout(r,700));}
 throw Error("Repair selection expired");
 }catch(error){if(request)await secure.call("libraryCancelSelection",request).catch(()=>{});button.textContent="REPAIR QA BLOCKED";}finally{button.disabled=false;}};});
}
export async function startNativeGame(){`],
 ['await activate(secure,localStorage);','await explicitlyRepair(secure);await activate(secure,localStorage);'],
 ['document.body.append(restore);','document.body.append(restore);const damage=document.createElement("button");damage.textContent="Simular fallo PDF QA";damage.style.cssText="position:fixed;top:119px;left:4px;z-index:99999;font-size:12px;background:white;color:black;padding:4px";damage.onclick=async()=>{damage.disabled=true;try{damage.textContent=await authority.simulateRepairFault()?"REPAIR QA FAULT READY":"REPAIR QA BLOCKED";}catch(error){damage.textContent="REPAIR QA BLOCKED";}finally{damage.disabled=false;}};document.body.append(damage);']
 ]);
 if(process.env.BOOKHAVEN_NATIVE_REPAIR_INTERRUPTION==='1'){
  patch(join(logical,'VerticalStoragePort.java'),[
   ['p->{},()->revoked,true);',`this::repairFault,()->revoked,true);`],
   ['private UUID repairRequest;',`private boolean exactRepairArmed;private UUID repairRequest;`],
   ['try{repo.repairExact(s.revision,b.id,b.incarnation,ref.id,token);',`try{exactRepairArmed=true;repo.repairExact(s.revision,b.id,b.incarnation,ref.id,token);`],
   [`finally{authorizedFixture=null;authorizedOperation=authorizedMedia=authorizedToken=null;}
    }
    private Book uniqueRetiredOriginal(`,`finally{exactRepairArmed=false;authorizedFixture=null;authorizedOperation=authorizedMedia=authorizedToken=null;}
    }
    private Book uniqueRetiredOriginal(`],
   ['    private Book restoredRepairTarget(',`    private void repairFault(String phase)throws IOException{
        if(!exactRepairArmed||!Arrays.asList("chunk","renamed","committed").contains(phase))return;
        try{Files.createFile(restorationRoot.resolve("repair-interrupt-"+phase));}catch(java.nio.file.FileAlreadyExistsException already){return;}
        android.util.Log.i("BH_REPAIR_KILL",phase);
        if("chunk".equals(phase))throw new IOException("Injected partial repair I/O");
        android.os.Process.killProcess(android.os.Process.myPid());
    }
    private Book restoredRepairTarget(`],
   ['private InputStream open(Fixture f)throws IOException{if(f.remote){require(f.downloaded!=null,"Remote download missing");return new ByteArrayInputStream(f.downloaded);}return source.open(f.name);}',`private InputStream open(Fixture f)throws IOException{
        if(f.remote){require(f.downloaded!=null,"Remote download missing");return new ByteArrayInputStream(f.downloaded);}
        InputStream input=source.open(f.name);if(!exactRepairArmed)return input;
        return new FilterInputStream(input){@Override public int read(byte[] b,int off,int n)throws IOException{return super.read(b,off,Math.min(n,128));}};
    }`]
  ]);
  writeFileSync(join(out,'synthetic-native-repair-interruption-enabled'),'1');
 }
 writeFileSync(join(out,'synthetic-native-repair-enabled'),'1');
}
