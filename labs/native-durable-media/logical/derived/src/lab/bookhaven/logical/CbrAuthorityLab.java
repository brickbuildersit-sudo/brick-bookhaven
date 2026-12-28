package lab.bookhaven.logical;

import android.os.Process;
import android.util.Log;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import lab.bookhaven.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Synthetic integration seam exercising the native authority with real SQLite+media. */
public final class CbrAuthorityLab {
    private CbrAuthorityLab(){}
    private static UUID id(String source,String slot){return UUID.nameUUIDFromBytes(("CBR-SYNTHETIC-V1:"+source+":"+slot).getBytes(StandardCharsets.UTF_8));}
    private static void require(boolean condition,String message)throws IOException{if(!condition)throw new IOException(message);}
    public static String importExact(Path root,Path original,Path packFile,CbrPack.Source source,CbrPack.Built built,String mode)throws Exception{
        UUID entry=id(source.sha,"entry"),inc=id(source.sha,"incarnation"),operation=id(source.sha,"operation");
        Ref raw=new Ref(id(source.sha,"source"),source.sha,"cbr",source.size);
        Ref pack=new Ref(id(source.sha,"pack"),built.packSha,CbrPack.KIND,built.index.packSize);
        Map<String,Ref> refs=new TreeMap<>();refs.put("source",raw);refs.put("comicPages",pack);
        Book expected=new Book(entry,inc,"Synthetic CBR "+source.sha.substring(0,8),"cbr",Collections.singletonList(source.sha),Collections.emptyList(),1,"{}","{\"cbrIndexSha\":\""+built.index.digest+"\",\"cbrPageCount\":"+built.index.pages.size()+"}",refs);
        require(built.index.source.sha.equals(source.sha)&&built.index.source.size==source.size,"Source witness mismatch");
        return LogicalOperationLock.run(root,()->execute(root,original,packFile,source,built,mode,operation,expected));
    }
    private static String execute(Path root,Path original,Path packFile,CbrPack.Source source,CbrPack.Built built,String mode,UUID operation,Book expected)throws Exception{
        final boolean[] ackArmed={false};
        try(AndroidCatalog vault=AndroidCatalog.open(root,true,false,true);
            NormalizedStateStore store=NormalizedStateStore.open(root,phase->{if(ackArmed[0]&&phase.equals("after-commit")){ackArmed[0]=false;throw new IOException("Injected lost ACK");}},false,true)){
            vault.enableGc();store.enableRemovals();
            NativeBlobPort blobs=new NativeBlobPort(root,vault,new CbrPackPolicy(),p->{},()->false,true);
            Map<UUID,Path> exact=new HashMap<>();Map<UUID,UUID> tokens=new HashMap<>();
            Ref raw=expected.refs.get("source"),pack=expected.refs.get("comicPages");
            exact.put(raw.id,original);exact.put(pack.id,packFile);
            LogicalRepository repo=new LogicalRepository(store,blobs,(token,op,media)->{
                require(op.equals(operation)&&media.equals(tokens.remove(token))&&exact.containsKey(media),"Source token denied");
                return ()->Files.newInputStream(exact.get(media),LinkOption.NOFOLLOW_LINKS);
            });
            State state=store.read();
            if(state.mode==Mode.EMPTY||state.mode==Mode.SHADOW){LegacyExport baseline=new LegacyExport(Collections.emptyList());repo.prepareShadow(baseline);repo.activate(baseline.digest,true);}
            Receipt prior=store.receipt(operation);
            if(prior!=null){Book live=repo.commitCbrPack(prior.before,operation,expected,b->verifyPack(blobs,b,source,built));require(live.id.equals(expected.id),"Exact replay");return "AUTHORITY_COLD rows="+built.index.pages.size()+" revision="+store.read().revision;}
            state=store.read();if(!state.pending.containsKey(operation)){require(state.pending.isEmpty(),"Other pending");repo.begin(state.revision,operation,expected);}
            long revision=store.read().revision;
            for(Ref ref:Arrays.asList(raw,pack)){
                if(!blobs.verify(ref)){UUID token=UUID.randomUUID();tokens.put(token,ref.id);repo.ingest(revision,operation,ref.id,token);}
                if(mode.equals("authority-kill")&&ref.id.equals(raw.id)){Log.i("BH_CBR_AUTHORITY","KILL after source staged");Process.killProcess(Process.myPid());throw new IOException("Killed");}
            }
            if(mode.equals("authority-ack"))ackArmed[0]=true;
            try{repo.commitCbrPack(revision,operation,expected,b->verifyPack(blobs,b,source,built));}
            catch(IOException failure){if(!mode.equals("authority-ack")||store.receipt(operation)==null)throw failure;Log.i("BH_CBR_AUTHORITY","ACTUAL lost ACK receipt observed");repo.commitCbrPack(revision,operation,expected,b->verifyPack(blobs,b,source,built));}
            require(store.read().books.get(expected.id)!=null&&store.read().pending.isEmpty(),"No canonical commit");
            return "AUTHORITY_COMMIT rows="+built.index.pages.size()+" revision="+store.read().revision;
        }
    }
    private static void verifyPack(NativeBlobPort blobs,Book book,CbrPack.Source source,CbrPack.Built built)throws IOException{
        Ref raw=book.refs.get("source"),pack=book.refs.get("comicPages");require(raw.sha.equals(source.sha)&&raw.size==source.size&&pack.sha.equals(built.packSha)&&pack.size==built.index.packSize,"Native witness mismatch");
        require(blobs.verify(raw)&&blobs.verify(pack),"Native stored media missing");
        try(CbrPackLease lease=blobs.openCbrPack(pack,source,built.index.digest,()->true)){
            require(lease.index.pages.size()==built.index.pages.size(),"Page count");
            OutputStream discard=new OutputStream(){@Override public void write(int x){}@Override public void write(byte[] b,int offset,int length){}};
            for(int i=0;i<lease.index.pages.size();i++)lease.copyPage(i,discard);
        }
    }
}
