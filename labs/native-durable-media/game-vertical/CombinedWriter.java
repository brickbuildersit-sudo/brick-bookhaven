package lab.bookhaven.logical;

import android.app.Activity;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.IBinder;
import android.os.Process;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import org.json.JSONObject;
import lab.bookhaven.AndroidCatalog;
import lab.bookhaven.LogicalOperationLock;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Explicit QA27 same-store process contention. Never staged in the ordinary game. */
public final class CombinedWriter {
    private static final String PACKAGE="org.brick.bookhaven.nativegamelab27";
    private static final UUID ENTRY=UUID.fromString("1dacc3ac-800e-4d83-b8f0-632cffbf7de2"), INC=UUID.fromString("5277cea7-a63e-46e4-b895-570a5e81f206"), MEDIA=UUID.fromString("858aa097-13a8-41c3-9e4a-a448e3a329a8");
    private static final String HASH="449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496";
    private static UUID id(String value){return UUID.nameUUIDFromBytes(("QA27-contention-v1:"+value).getBytes(StandardCharsets.UTF_8));}
    private static final UUID ALIAS=id("alias"), ALIAS_INC=id("alias-inc");
    private static void require(boolean value,String reason)throws IOException{if(!value)throw new IOException(reason);}
    private static Path root(Context c)throws IOException{require(PACKAGE.equals(c.getPackageName()),"Wrong QA package");Path root=c.getNoBackupFilesDir().getCanonicalFile().toPath().resolve("native-game-v1");require(Files.isRegularFile(root.resolve("logical-normalized-lab.sqlite")),"Existing mixed store required");return root;}
    private static Path stage(Path root){return root.resolve("combined-contention-v1");}
    private static void write(Path p,JSONObject value)throws Exception{Path tmp=p.resolveSibling(p.getFileName()+".tmp");Files.write(tmp,value.toString().getBytes(StandardCharsets.UTF_8),StandardOpenOption.CREATE_NEW);Files.move(tmp,p,StandardCopyOption.ATOMIC_MOVE);}
    private static JSONObject read(Path p)throws Exception{return new JSONObject(new String(Files.readAllBytes(p),StandardCharsets.UTF_8));}
    private static void waitFor(Path... paths)throws Exception{long end=android.os.SystemClock.elapsedRealtime()+30000;while(android.os.SystemClock.elapsedRealtime()<end){boolean all=true;for(Path p:paths)all&=Files.isRegularFile(p);if(all)return;Thread.sleep(30);}throw new IOException("Contention barrier timeout");}
    private static final class Ports implements AutoCloseable {
        final AndroidCatalog vault;final NormalizedStateStore store;final NativeBlobPort blobs;final LogicalRepository repo;
        Ports(Path root)throws IOException{vault=AndroidCatalog.open(root,true,true);vault.enableGc();store=NormalizedStateStore.open(root,p->{},true);store.enableRemovals();store.enableRestores();blobs=new NativeBlobPort(root,vault,new LegacyDerivedPolicy(),p->{},()->false,true);repo=new LogicalRepository(store,blobs,(t,o,m)->{throw new IOException("No source admission");});}
        public void close()throws IOException{try{store.close();}finally{vault.close();}}
    }
    private static Book exact(Ports p,State s)throws IOException{Book b=s.books.get(ENTRY);require(s.mode==Mode.ACTIVE&&s.pending.isEmpty()&&b!=null&&b.incarnation.equals(INC)&&b.page==2&&b.refs.size()==1&&b.refs.get("source").id.equals(MEDIA)&&b.refs.get("source").sha.equals(HASH)&&p.blobs.verify(b.refs.get("source")),"Exact repaired fixture required");return b;}
    private static Receipt request(Book b,long rev,int round,String role)throws IOException{String op=round==1?"distinct-"+role:round==2?"exact":"collision";String payload=round==3?role:"same";return new Receipt(id(op),b.id,b.incarnation,rev,LogicalRepository.sha256(payload.getBytes(StandardCharsets.UTF_8)),"page");}
    public static String run(Activity host)throws Exception{
        Path root=root(host),dir=stage(root);require(Files.notExists(dir),"Test evidence already exists");
        LogicalOperationLock.run(root,()->{try(Ports p=new Ports(root)){State s=p.store.read();exact(p,s);require(s.revision==11&&s.books.size()==8&&s.retired.size()==1,"Initial mixed snapshot mismatch");return null;}});
        Files.createDirectory(dir);for(int round=1;round<=3;round++)race(host,root,round);
        sharedAlias(root);runLease(host,root);return "PASS rev16 live8 retired2";
    }
    private static void start(Activity host,int round){host.startService(new Intent(host,WriterA.class).putExtra("round",round));host.startService(new Intent(host,WriterB.class).putExtra("round",round));}
    private static void race(Activity host,Path root,int round)throws Exception{
        Path dir=Files.createDirectory(stage(root).resolve("round-"+round));start(host,round);waitFor(dir.resolve("ready-A"),dir.resolve("ready-B"));
        JSONObject a=read(dir.resolve("ready-A")),b=read(dir.resolve("ready-B"));require(a.getInt("pid")!=b.getInt("pid")&&a.getInt("pid")!=Process.myPid()&&b.getInt("pid")!=Process.myPid(),"Not actual independent processes");
        write(dir.resolve("go"),new JSONObject());waitFor(dir.resolve("result-A"),dir.resolve("result-B"));a=read(dir.resolve("result-A"));b=read(dir.resolve("result-B"));
        boolean aw=a.getBoolean("accepted"),bw=b.getBoolean("accepted");require(round==2?aw&&bw:aw!=bw,"Unexpected competing receipt result");
        final String winner=aw?"A":"B";LogicalOperationLock.run(root,()->{try(Ports p=new Ports(root)){State s=p.store.read();Book book=exact(p,s);require(s.revision==11+round,"Unexpected receipt revision");Receipt r=request(book,10+round,round,winner);require(p.store.receipt(r.op).matches(r),"Incorrect durable receipt");require(p.repo.progressReceipt(r,book.page,book.readerRecord).matches(r)&&p.store.read().revision==s.revision,"Replay altered state");return null;}});
        android.util.Log.i("BH_COMBINED_WRITER","ROUND_PASS "+round+" "+a+" "+b);
    }
    private static JSONObject raceWork(Path root,int round,String role,Path dir)throws Exception{
        final long expected=10+round;Receipt r=LogicalOperationLock.run(root,()->{try(Ports p=new Ports(root)){State s=p.store.read();require(s.revision==expected,"Start revision changed");return request(exact(p,s),expected,round,role);}});
        write(dir.resolve("ready-"+role),new JSONObject().put("pid",Process.myPid()));waitFor(dir.resolve("go"));
        boolean accepted=LogicalOperationLock.run(root,()->{try(Ports p=new Ports(root)){Book book=exact(p,p.store.read());try{return p.repo.progressReceipt(r,book.page,book.readerRecord).matches(r);}catch(IOException rejected){String reason=rejected.getMessage();require(reason.contains("Stale")||reason.contains("collision"),"Unexpected denial "+reason);return false;}}});
        return new JSONObject().put("pid",Process.myPid()).put("accepted",accepted);
    }
    private static void sharedAlias(Path root)throws Exception{
        LogicalOperationLock.run(root,()->{try(Ports p=new Ports(root)){State s=p.store.read();Book b=exact(p,s);require(s.revision==14&&!s.books.containsKey(ALIAS),"Alias precondition");String metadata;try{metadata=new JSONObject(b.legacyMetadata).put("entryId",ALIAS.toString()).put("incarnation",ALIAS_INC.toString()).put("title","QA shared source alias").toString();}catch(Exception e){throw new IOException(e);}
            Book alias=new Book(ALIAS,ALIAS_INC,"QA shared source alias",b.format,Collections.emptyList(),Collections.emptyList(),b.page,b.readerRecord,metadata,b.refs);Map<UUID,Book> books=new LinkedHashMap<>(s.books);books.put(alias.id,alias);p.store.compareAndSet(s.revision,new State(s.revision+1,s.mode,s.exportDigest,books,s.pending,s.retired));return null;}});
    }
    private static void runLease(Activity host,Path root)throws Exception{Path dir=Files.createDirectory(stage(root).resolve("round-4"));start(host,4);waitFor(dir.resolve("result-A"),dir.resolve("result-B"));JSONObject a=read(dir.resolve("result-A")),b=read(dir.resolve("result-B"));require(a.getBoolean("revoked")&&b.getBoolean("gcDenied")&&b.getBoolean("leaseDenied")&&a.getInt("pid")!=b.getInt("pid"),"Lease/owner denial missing");
        LogicalOperationLock.run(root,()->{try(Ports p=new Ports(root)){State s=p.store.read();Book original=exact(p,s);require(s.revision==16&&s.books.size()==8&&s.retired.size()==2&&s.retired.get(ALIAS).refs.equals(original.refs),"Shared ref lost");return null;}});android.util.Log.i("BH_COMBINED_WRITER","LEASE_PASS "+a+" "+b);}
    private static JSONObject reader(Path root,Path dir)throws Exception{
        try(Ports p=new Ports(root)){Session session=new Session(id("session").toString());State s=p.store.read();require(s.revision==15,"Read barrier revision");Book alias=s.books.get(ALIAS);require(alias!=null,"Missing shared fixture");Ref ref=alias.refs.get("source");UUID token=p.repo.readCapability(s.revision,ALIAS,ref.id,session);
            try(RangeResponse range=LogicalOperationLock.run(root,()->p.repo.respondRange(session,"GET",ORIGIN+"/__native_book/"+token,false,"bytes=0-"+(ref.size-1)))){require(range.body.read()=='%',"PDF prefix");write(dir.resolve("lease-held"),new JSONObject().put("pid",Process.myPid()));waitFor(dir.resolve("retired"));boolean revoked=false;try{range.body.read();}catch(IOException denied){revoked=denied.getMessage().contains("Read owner removed");}require(revoked,"Retired range still readable");return new JSONObject().put("pid",Process.myPid()).put("revoked",true);}
        }
    }
    private static JSONObject collector(Path root,Path dir)throws Exception{waitFor(dir.resolve("lease-held"));JSONObject result=LogicalOperationLock.run(root,()->{try(Ports p=new Ports(root)){State s=p.store.read();Book b=exact(p,s);require(s.revision==15,"Collector revision");Receipt r=new Receipt(id("alias-retire"),ALIAS,ALIAS_INC,s.revision,LogicalRepository.sha256("alias-retire".getBytes(StandardCharsets.UTF_8)),"remove");p.repo.removeReceipt(r);
        boolean gc=false,lease=false;try{p.repo.collectionWitness(16,r.op,ALIAS,ALIAS_INC,MEDIA);}catch(IOException e){gc=e.getMessage().contains("still live");}require(gc,"Shared ref GC accepted");
        try{p.blobs.quarantineForRepairTest(b.refs.get("source"));}catch(IOException e){lease=e.getMessage().contains("Generation lease unavailable");}require(lease,"Live reader lease not respected");require(p.blobs.verify(b.refs.get("source")),"Shared bytes damaged");try{return new JSONObject().put("pid",Process.myPid()).put("gcDenied",gc).put("leaseDenied",lease);}catch(Exception e){throw new IOException(e);}}});write(dir.resolve("retired"),new JSONObject());return result;}
    public abstract static class Worker extends Service{protected abstract String role();private boolean busy;@Override public IBinder onBind(Intent i){return null;}@Override public synchronized int onStartCommand(Intent intent,int flags,int startId){if(busy||intent==null)return START_NOT_STICKY;busy=true;int round=intent.getIntExtra("round",0);new Thread(()->{try{require(round>=1&&round<=4,"Round");Path root=root(this),dir=stage(root).resolve("round-"+round);JSONObject result=round<4?raceWork(root,round,role(),dir):role().equals("A")?reader(root,dir):collector(root,dir);synchronized(this){busy=false;}write(dir.resolve("result-"+role()),result);}catch(Exception e){android.util.Log.e("BH_COMBINED_WRITER","FAIL "+role()+" "+e.getMessage());}finally{stopSelf(startId);}},"combined-writer-"+role()).start();return START_NOT_STICKY;}}
    public static final class WriterA extends Worker{protected String role(){return "A";}}
    public static final class WriterB extends Worker{protected String role(){return "B";}}
}
