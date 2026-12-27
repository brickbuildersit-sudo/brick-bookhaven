// Collection prerequisite only: cross-process logical ownership before vault and generation lease.
// No file deletion is enabled by this stage.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {stageNativeRestore} from './stage-native-restore.mjs';
function patch(file,changes){let s=readFileSync(file,'utf8');for(const [a,b] of changes){if(s.split(a).length!==2)throw Error('GC lock preimage '+file+' '+a.slice(0,80));s=s.replace(a,b);}writeFileSync(file,s);}
export function stageNativeGcLocks(out){
 const logical=join(out,'src/lab/bookhaven/logical'),target=join(out,'src/org/brick/bookhaven/r13');
 patch(join(logical,'VerticalStoragePort.java'),[['p->{},()->revoked);','p->{},()->revoked,true);']]);
 patch(join(target,'GameStorageOwner.java'),[
 ['import lab.bookhaven.logical.VerticalStoragePort;','import lab.bookhaven.logical.VerticalStoragePort;\nimport lab.bookhaven.LogicalOperationLock;'],
 ['if(port==null)port=','Object value=LogicalOperationLock.run(root,()->{\n            if(closed)throw new IOException("Closed");\n            if(port==null)port='],
 ['if(closed){port.revoke();return;}','if(closed){port.revoke();throw new IOException("Closed");}'],
 process.env.BOOKHAVEN_NATIVE_COVER_TRACE==='1'?['Object value=port.invoke(op,args);android.util.Log.i("BH_BRIDGE_TRACE","done "+op);','Object result=port.invoke(op,args);android.util.Log.i("BH_BRIDGE_TRACE","done "+op);return result;});']:['Object value=port.invoke(op,args);','return port.invoke(op,args);});'],
 ['ticket.publish(port.range(method,url,frame,header));','ticket.publish(LogicalOperationLock.run(root,()->port.range(method,url,frame,header)));']
 ]);
 if(process.env.BOOKHAVEN_NATIVE_GC==='1')stageCollection(out,logical,target);
 writeFileSync(join(out,'synthetic-native-gc-locks-enabled'),'1');
}

function stageCollection(out,logical,target){
 const proto=join(out,'assets/prototype');
 patch(join(logical,'VerticalStoragePort.java'),[
 ['store.enableRemovals();','store.enableRemovals();vault.enableGc();'],
 ['case "libraryRemove":return removeReceipt(a);','case "libraryRemove":return removeReceipt(a);\n            case "libraryCollectRetired":arity(a,0);return collectRetired();'],
 ['    private JSONObject removeReceipt(', `    // Only the already-retired exact synthetic source, never real documents.
    private boolean collectRetired()throws IOException{
        State state=store.read();Fixture fixture=inspect("new.pdf");Book owner=null;
        for(Book b:state.retired.values()){
            Ref ref=b.refs.get("source");if(!ref.sha.equals(fixture.hash))continue;
            require(owner==null&&b.format.equals("pdf")&&b.refs.size()==1&&ref.size==fixture.size,"Ambiguous GC fixture");owner=b;
        }
        require(owner!=null,"No exact retired PDF fixture");
        Receipt r=store.removalForOwner(owner.id,owner.incarnation);
        CollectionWitness witness=repo.collectionWitness(state.revision,r.op,owner.id,owner.incarnation,owner.refs.get("source").id);
        return blobs.collectRetired(witness);
    }
    private JSONObject removeReceipt(`]
 ]);
 patch(join(target,'GameStorageOwner.java'),[['"libraryRemove"));','"libraryRemove","libraryCollectRetired"));'],['case "librarySnapshot":case "libraryStartSelection":','case "libraryCollectRetired":case "librarySnapshot":case "libraryStartSelection":']]);
 patch(join(proto,'game-native-authority.mjs'),[
 ['collectRemoved:async()=>false','collectRemoved:async book=>book?.title==="new PDF fixture"?collectPendingGc():false,collectPendingGc'],
 [' async function removeChange(state){',` async function collectPendingGc(){
  verifyOpen();try{return await secure.call('libraryCollectRetired')===true;}catch(error){notify(error);return false;}
 }
 async function removeChange(state){`]
 ]);
 // Explicit synthetic recovery affordance, only when a prior cold retirement exists.
 patch(join(proto,'native-game-composition.mjs'),[
 ["document.documentElement.dataset.nativeAuthority='ready';",`document.documentElement.dataset.nativeAuthority='ready';
  const gc=document.createElement('button');gc.textContent='Reintentar limpieza QA';gc.style.cssText='position:fixed;top:45px;left:4px;z-index:99999;font-size:12px;background:white;color:black;padding:4px';gc.onclick=async()=>{gc.disabled=true;try{gc.textContent=await authority.collectPendingGc()?'GC QA DONE':'GC QA BLOCKED';}finally{gc.disabled=false;}};document.body.append(gc);`]
 ]);
 if(process.env.BOOKHAVEN_NATIVE_GC_KILL){
  const phase=process.env.BOOKHAVEN_NATIVE_GC_KILL;if(!['gc-prepared','gc-unlinked','gc-synced','gc-done'].includes(phase))throw Error('Unknown exact GC failpoint');
  patch(join(logical,'VerticalStoragePort.java'),[['p->{},()->revoked,true);',`p->{if(p.equals("${phase}"))try{Files.createFile(root.resolve("synthetic-${phase}"));android.util.Log.i("BH_GC_KILL",p);android.os.Process.killProcess(android.os.Process.myPid());}catch(java.nio.file.FileAlreadyExistsException already){}},()->revoked,true);`]]);
 }
 writeFileSync(join(out,'synthetic-native-gc-enabled'),'1');
 if(process.env.BOOKHAVEN_NATIVE_RESTORE==='1')stageNativeRestore(out);
}
