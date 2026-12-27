// Exact retired original PDF restoration, additive synthetic mixed host only.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {stageNativeRepair} from './stage-native-repair.mjs';
function patch(file,changes){let s=readFileSync(file,'utf8');for(const [a,b] of changes){if(s.split(a).length!==2)throw Error('Restore preimage '+file+' '+a.slice(0,80));s=s.replace(a,b);}writeFileSync(file,s);}
export function stageNativeRestore(out){
 const logical=join(out,'src/lab/bookhaven/logical'),target=join(out,'src/org/brick/bookhaven/r13'),proto=join(out,'assets/prototype');
 const kill=process.env.BOOKHAVEN_NATIVE_RESTORE_KILL||'';if(kill&&!['prepared','committed'].includes(kill))throw Error('Unknown restoration failpoint');
 patch(join(logical,'VerticalStoragePort.java'),[
 ['vault.enableGc();','vault.enableGc();store.enableRestores();'],
 ['case "libraryCollectRetired":arity(a,0);return collectRetired();','case "libraryCollectRetired":arity(a,0);return collectRetired();\n            case "libraryRestore":return restoreSelected(a);\n            case "libraryResumeRestore":return resumeRestore(a);'],
 ['    private boolean collectRetired()throws IOException{',`    private Book uniqueRetiredOriginal(State state,Fixture fixture)throws IOException{
        Book old=null;for(Book b:state.retired.values()){Ref ref=b.refs.get("source");if(!ref.sha.equals(fixture.hash))continue;require(old==null&&b.format.equals("pdf")&&b.representation==Representation.ORIGINAL&&b.refs.size()==1&&ref.size==fixture.size,"Ambiguous restored source");old=b;}
        require(old!=null,"No exact retired original");return old;
    }
    private Book restoredBook(Book old,Fixture fixture)throws IOException,JSONException{
        JSONObject metadata=projectedRecord(old);metadata.put("entryId",UUID.randomUUID().toString());metadata.put("incarnation",UUID.randomUUID().toString());metadata.put("pdfKey",UUID.randomUUID().toString());
        return book(metadata,fixture,old.page).progress(old.page,old.readerRecord);
    }
    private JSONObject restoreReply(RestoreRecord r)throws JSONException{
        return new JSONObject().put("opId",r.op.toString()).put("entryId",r.newEntry.toString()).put("incarnation",r.newIncarnation.toString()).put("media",r.media.toString()).put("hash",r.sha).put("size",r.size).put("revision",r.before+2).put("kind","restore");
    }
    private JSONObject restoreSelected(JSONArray a)throws IOException,JSONException{
        arity(a,5);long revision=whole(a.get(0),MAX_REVISION-2);UUID op=uuid(a.get(1));require("new.pdf".equals(a.get(2)),"Only selected original PDF");
        Fixture f=inspect("new.pdf");require(f.hash.equals(a.get(3))&&f.size==whole(a.get(4),MAX_BYTES),"Restore source hash mismatch");
        RestoreRecord prior=store.restore(op);
        if(prior!=null){require(prior.before==revision&&prior.sha.equals(f.hash)&&prior.size==f.size,"Restore replay mismatch");return restoreReply(prior.done?prior:completeRestore(prior,f));}
        State state=store.read();require(state.mode==Mode.ACTIVE&&state.revision==revision&&state.pending.isEmpty()&&state.books.size()<MAX_BOOKS,"Restore stale/busy");
        Book old=uniqueRetiredOriginal(state,f);Receipt removed=store.removalForOwner(old.id,old.incarnation);
        admitSource(f);Book restored=restoredBook(old,f);
        RestoreRecord record=repo.beginRestore(revision,op,removed,restored);restoreFault("prepared");
        return restoreReply(completeRestore(record,f));
    }
    private RestoreRecord completeRestore(RestoreRecord record,Fixture f)throws IOException{
        State state=store.read();Book reserved=state.pending.get(record.op);require(reserved!=null&&state.pending.size()==1&&state.revision==record.before+1&&record.sha.equals(f.hash)&&record.kind.equals(f.kind)&&record.size==f.size,"Restore pending source mismatch");
        Ref ref=reserved.refs.get("source");require(ref.id.equals(record.media),"Restore source owner");
        UUID token=UUID.randomUUID();authorizedOperation=record.op;authorizedMedia=ref.id;authorizedToken=token;authorizedFixture=f;
        try{if(!blobs.verify(ref))repo.ingest(state.revision,record.op,ref.id,token);RestoreRecord done=repo.commitRestore(record);restoreFault("committed");return done;}
        finally{authorizedFixture=null;authorizedOperation=authorizedMedia=authorizedToken=null;}
    }
    private Object resumeRestore(JSONArray a)throws IOException,JSONException{
        arity(a,1);require(a.get(0) instanceof Boolean,"Restore journal flag");
        RestoreRecord pending=store.pendingRestore();if(pending==null)return JSONObject.NULL;
        require(!(Boolean)a.get(0),"Conflicting browser import intent");return restoreReply(completeRestore(pending,inspect("new.pdf")));
    }
    private void restoreFault(String phase)throws IOException{
        if(!phase.equals("${kill}"))return;
        try{Files.createFile(restorationRoot.resolve("restore-fault-"+phase));android.util.Log.i("BH_RESTORE_KILL",phase);android.os.Process.killProcess(android.os.Process.myPid());}catch(java.nio.file.FileAlreadyExistsException already){}
    }
    private boolean collectRetired()throws IOException{`],
 ['private final Source source;','private final Path restorationRoot;private final Source source;'],
 ['this.source=source;','restorationRoot=root;this.source=source;']
 ]);
 patch(join(target,'GameStorageOwner.java'),[
 ['"libraryCollectRetired"));','"libraryCollectRetired","libraryRestore","libraryResumeRestore"));'],
 ['case "libraryImport":case "libraryResumeImport":return n==5;','case "libraryImport":case "libraryResumeImport":case "libraryRestore":return n==5;'],
 ['case "libraryLegacyFinish":return n==1;','case "libraryLegacyFinish":case "libraryResumeRestore":return n==1;']
 ]);
 patch(join(proto,'game-native-authority.mjs'),[
 ['collectPendingGc,prepareCover','collectPendingGc,restoreRetired,prepareCover'],
 [' async function collectPendingGc(){',` async function restoreRetired(){
  verifyOpen();const file=await pickSyntheticFile();if(!file)return false;
  require(file.name==='new.pdf','Only exact synthetic PDF restoration');const hash=await contentFingerprint(file);
  return runMutation(async()=>{const previous=snapshot,opId=crypto.randomUUID();const receipt=await secure.call('libraryRestore',previous.revision,opId,file.name,hash,file.size);
   verifyOpen();require(receipt?.kind==='restore'&&receipt.opId===opId&&receipt.revision===previous.revision+2&&receipt.hash===hash&&receipt.size===file.size&&UUID.test(receipt.entryId)&&UUID.test(receipt.incarnation)&&UUID.test(receipt.media),'Restore receipt mismatch');
   const next=checkedSnapshot(await secure.call('librarySnapshot'));verifyOpen();require(next.revision===receipt.revision&&next.books.length===previous.books.length+1&&previous.books.every(row=>same(row,findRow(next,row.record))),'Restore reconciliation mismatch');
   const row=next.books.find(x=>x.record.entryId===receipt.entryId&&x.record.incarnation===receipt.incarnation&&x.record.pdfKey===receipt.media);require(row?.hash===hash&&row.size===file.size,'Restored row mismatch');
   // Actual game owns its original projection until cold restart.
   failClosed(new Error('Restauración guardada. Reabrir el laboratorio.'));return true;
  });
 }
 async function collectPendingGc(){`]
 ]);
 patch(join(proto,'native-game-composition.mjs'),[
 ['await activate(secure,localStorage);','await activate(secure,localStorage);await secure.call("libraryResumeRestore",!!localStorage.getItem("bh-native-game-import-intent-v1"));'],
 ['document.body.append(gc);','document.body.append(gc);const restore=document.createElement("button");restore.textContent="Restaurar PDF QA";restore.style.cssText="position:fixed;top:82px;left:4px;z-index:99999;font-size:12px;background:white;color:black;padding:4px";restore.onclick=async()=>{restore.disabled=true;try{restore.textContent=await authority.restoreRetired()?"RESTORE QA DONE":"RESTORE QA CANCELLED";}catch(error){restore.textContent="RESTORE QA BLOCKED";}finally{restore.disabled=false;}};document.body.append(restore);']
 ]);
 writeFileSync(join(out,'synthetic-native-restore-enabled'),'1');
 if(process.env.BOOKHAVEN_NATIVE_REPAIR==='1')stageNativeRepair(out);
}
