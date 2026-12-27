package lab.bookhaven.logical;

import android.content.Context;
import android.os.Process;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import org.json.JSONObject;
import lab.bookhaven.AndroidCatalog;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Synthetic actual SQLite and native immutable media, shared across two Android OS processes. */
public final class MultiwriterProtocol {
    static final byte[] SHARED="BookHaven synthetic shared immutable source".getBytes(StandardCharsets.UTF_8);
    static final byte[] NEW="BookHaven synthetic competing import source".getBytes(StandardCharsets.UTF_8);
    static final String READER="{\"text\":{\"marks\":[{\"block\":\"b0\",\"offset\":0}],\"notes\":[{\"block\":\"b0\",\"start\":0,\"end\":1,\"text\":\"QA prior\",\"created\":1}]}}";
    static final UUID A=id("entry-A"),B=id("entry-B"),IA=id("inc-A"),IB=id("inc-B");
    static UUID id(String name){return UUID.nameUUIDFromBytes(("bookhaven-multiwriter-lab14:"+name).getBytes(StandardCharsets.UTF_8));}
    static String hash(byte[] data)throws IOException{return LogicalRepository.sha256(data);}
    static Ref shared()throws IOException{return new Ref(id("shared-media"),hash(SHARED),"txt",SHARED.length);}
    static Ref fresh()throws IOException{return new Ref(id("fresh-media"),hash(NEW),"txt",NEW.length);}
    static Path root(Context context)throws IOException{return context.getNoBackupFilesDir().getCanonicalFile().toPath().resolve("multiwriter-v1");}
    static Path round(Path root,int round){if(round<1||round>4)throw new IllegalArgumentException("Round");return root.resolve("round-"+round);}
    static void require(boolean value,String message)throws IOException{if(!value)throw new IOException(message);}
    static void write(Path path,JSONObject value)throws IOException{Path temp=path.resolveSibling(path.getFileName()+".tmp");Files.write(temp,value.toString().getBytes(StandardCharsets.UTF_8),StandardOpenOption.CREATE_NEW);Files.move(temp,path,StandardCopyOption.ATOMIC_MOVE);}
    static JSONObject read(Path path)throws Exception{byte[] b=Files.readAllBytes(path);require(b.length<8192,"Result bound");return new JSONObject(new String(b,StandardCharsets.UTF_8));}
    static void waitFor(Path... files)throws Exception{long deadline=android.os.SystemClock.elapsedRealtime()+30000;while(android.os.SystemClock.elapsedRealtime()<deadline){boolean all=true;for(Path f:files)all&=Files.isRegularFile(f,LinkOption.NOFOLLOW_LINKS);if(all)return;Thread.sleep(30);}throw new IOException("Cross-process barrier timeout");}
    static final class Ports implements AutoCloseable {
        final AndroidCatalog vault;final NormalizedStateStore store;final NativeBlobPort blobs;final LogicalRepository repo;
        Ports(Path path,String role)throws IOException{
            vault=AndroidCatalog.open(path,true);store=NormalizedStateStore.open(path,p->{});blobs=new NativeBlobPort(path,vault);
            repo=new LogicalRepository(store,blobs,(token,operation,media)->{require(role!=null&&token.equals(id("token-"+role))&&operation.equals(id("import-"+role))&&media.equals(id("fresh-media")),"Invalid synthetic source ticket");return ()->new ByteArrayInputStream(NEW);});
        }
        @Override public void close()throws IOException{try{store.close();}finally{vault.close();}}
    }
    static Book book(UUID entry,UUID inc,String title,Ref ref,int page,String reader){return new Book(entry,inc,title,"txt",Collections.singletonList(title),Collections.emptyList(),page,reader,"{}",Collections.singletonMap("source",ref));}
    static void seed(Path path)throws Exception{
        require(!Files.exists(path),"Fresh isolated root required");
        try(Ports ports=new Ports(path,null)){
            Ref ref=shared();LegacyExport export=new LegacyExport(Arrays.asList(book(A,IA,"shared A",ref,0,READER),book(B,IB,"shared B",ref,3,"{}")));
            ports.repo.prepareShadow(export);ports.repo.copyShadow(export.digest,ref.id,()->new ByteArrayInputStream(SHARED));ports.repo.activate(export.digest,true);
            require(ports.store.read().revision==2,"Seed revision");
        }
    }
    static int page(int round,String role){return round==2?21:round*10+(role.equals("A")?1:2);}
    static Receipt receipt(int round,String role)throws IOException{
        int page=page(round,role);String operation=round==1?"distinct-"+role:round==2?"same-op":"collision-op";
        return new Receipt(id(operation),A,IA,round+1,hash(("page:"+page).getBytes(StandardCharsets.UTF_8)),"page");
    }
    static JSONObject work(Path path,int round,String role,long expected)throws Exception{
        require(role.equals("A")||role.equals("B"),"Role");Path dir=round(path,round);JSONObject result=new JSONObject().put("role",role).put("pid",Process.myPid());
        try(Ports ports=new Ports(path,role)){
            State initial=ports.store.read();require(initial.revision==expected&&initial.mode==Mode.ACTIVE,"Wrong start revision");
            write(dir.resolve("ready-"+role),new JSONObject().put("pid",Process.myPid()).put("revision",initial.revision));waitFor(dir.resolve("go"));
            if(round==4){
                Book candidate=book(id("import-entry-"+role),id("import-inc-"+role),"competing "+role,fresh(),0,"{}");UUID op=id("import-"+role);
                try{ports.repo.begin(expected,op,candidate);ports.repo.ingest(expected+1,op,fresh().id,id("token-"+role));ports.repo.commit(expected+1,op);result.put("initial","PASS");}
                catch(IOException failure){result.put("initial","DENIED").put("error",failure.getMessage());}
            }else{
                Receipt r=receipt(round,role);
                try{Receipt got=ports.repo.progressReceipt(r,page(round,role),READER);require(got.matches(r),"Receipt mismatch");result.put("initial","PASS");}
                catch(IOException failure){result.put("initial","DENIED").put("error",failure.getMessage());}
                if(round==2){try{Receipt replay=ports.repo.progressReceipt(r,page(round,role),READER);require(replay.matches(r),"Replay mismatch");result.put("replay","PASS");}catch(IOException failure){result.put("replay","DENIED");}}
            }
            result.put("observedRevision",ports.store.read().revision);return result;
        }
    }
    static void verifyRound(Path path,int round,JSONObject a,JSONObject b)throws Exception{
        long expected=round+1;require(a.getInt("pid")!=b.getInt("pid")&&a.getInt("pid")!=Process.myPid()&&b.getInt("pid")!=Process.myPid(),"Not competing processes");
        boolean aw="PASS".equals(a.getString("initial")),bw="PASS".equals(b.getString("initial"));
        try(Ports ports=new Ports(path,null)){
            State state=ports.store.read();require(state.revision==expected+(round==4?2:1)&&state.pending.isEmpty(),"Unexpected durable revision/pending");
            if(round==4){require(aw!=bw&&state.books.size()==3,"Import uniqueness");require((aw?b:a).getString("error").contains("Stale"),"Import loser was not revision conflict");String winner=aw?"A":"B";Book entry=state.books.get(id("import-entry-"+winner));require(entry!=null&&entry.refs.get("source").equals(fresh())&&ports.blobs.verify(fresh()),"Fresh immutable source");}
            else {
                require(state.books.size()==2&&READER.equals(state.books.get(A).readerRecord)&&state.books.get(B).page==3,"Unrelated reader changed");
                if(round==2){require((aw||bw)&&"PASS".equals(a.getString("replay"))&&"PASS".equals(b.getString("replay")),"Identical op replay");require(state.books.get(A).page==21,"Shared op page");}
                else {require(aw!=bw,"Expected one CAS winner");String error=(aw?b:a).getString("error");require(error.contains("Stale")||round==3&&error.contains("collision"),"Wrong loser error");}
                String winner=aw?"A":"B",loser=aw?"B":"A";Receipt request=receipt(round,winner);
                require(ports.repo.progressReceipt(request,page(round,winner),READER).matches(request),"Exact replay");
                require(state.books.get(A).page==page(round,winner),"Winner page");
                if(round!=2){boolean denied=false;try{ports.repo.progressReceipt(receipt(round,loser),page(round,loser),READER);}catch(IOException e){denied=true;}require(denied,"Stale/colliding operation replay accepted");}
                require(ports.store.read().revision==state.revision,"Replay mutated revision");
            }
            require(ports.blobs.verify(shared()),"Shared source lost");
        }
    }
    static void retireAndVerify(Path path)throws Exception{
        try(Ports ports=new Ports(path,null)){
            State s=ports.store.read();require(s.revision==7&&s.books.size()==3,"Final before retire");Session old=new Session(id("session").toString());UUID grant=ports.repo.readCapability(s.revision,A,shared().id,old);
            ports.repo.remove(s.revision,A,IA);boolean denied=false;try(RangeResponse ignored=ports.repo.respondRange(old,"GET",ORIGIN+"/__native_book/"+grant,false,"bytes=0-"+(SHARED.length-1))){throw new IOException("Retired owner granted");}catch(IOException e){denied=!"Retired owner granted".equals(e.getMessage());}require(denied,"Retired owner grant not revoked");
        }
        cold(path);
    }
    static void cold(Path path)throws Exception{
        try(Ports ports=new Ports(path,null)){
            State s=ports.store.read();require(s.mode==Mode.ACTIVE&&s.revision==8&&s.books.size()==2&&s.retired.size()==1&&s.pending.isEmpty(),"Cold catalog mismatch");Book retired=s.retired.get(A);require(retired!=null&&READER.equals(retired.readerRecord)&&(retired.page==31||retired.page==32),"Retired metadata lost");
            Book live=s.books.get(B);require(live!=null&&live.page==3&&live.refs.get("source").equals(shared()),"Live alias damaged");
            int receiptCount=0;for(UUID op:Arrays.asList(id("distinct-A"),id("distinct-B"),id("same-op"),id("collision-op")))if(ports.store.receipt(op)!=null)receiptCount++;require(receiptCount==3,"Unexpected receipts");
            Book imported=s.books.get(id("import-entry-A"));if(imported==null)imported=s.books.get(id("import-entry-B"));require(imported!=null&&imported.refs.get("source").equals(fresh()),"Cold import identity lost");require(ports.blobs.verify(shared())&&ports.blobs.verify(fresh()),"Source hash mismatch");Session session=new Session(id("cold-session").toString());UUID token=ports.repo.readCapability(s.revision,B,shared().id,session);
            try(RangeResponse response=ports.repo.respondRange(session,"GET",ORIGIN+"/__native_book/"+token,false,"bytes=0-"+(SHARED.length-1))){ByteArrayOutputStream bytes=new ByteArrayOutputStream();byte[] buf=new byte[128];int n;while((n=response.body.read(buf))!=-1)bytes.write(buf,0,n);require(Arrays.equals(bytes.toByteArray(),SHARED),"Shared bytes lost");}
            try(DirectoryStream<Path> media=Files.newDirectoryStream(path.resolve("media"))){int count=0;for(Path item:media){require(item.getFileName().toString().endsWith(".bin"),"Unexpected staged file");count++;}require(count==2,"Duplicate physical media");}
        }
    }
}
