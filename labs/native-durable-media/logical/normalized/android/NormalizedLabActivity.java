package lab.bookhaven.logical;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Bitmap;
import android.util.Log;
import android.widget.TextView;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import lab.bookhaven.AndroidCatalog;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Standalone synthetic Android lab only. No production data or bridge. */
public final class NormalizedLabActivity extends Activity {
    static final String PKG="org.brick.bookhaven.logicalnormlab",TAG="BH_NORMLAB";
    static final byte[] SOURCE="synthetic source bytes for durable authority".getBytes(StandardCharsets.UTF_8);
    private TextView text;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);text=new TextView(this);text.setText("Synthetic logical normalization lab");setContentView(text);
        if(state!=null||!PKG.equals(getPackageName()))return;
        String command=getIntent().getStringExtra("command"),run=getIntent().getStringExtra("run"),phase=getIntent().getStringExtra("phase");
        if(run==null||!run.matches("[a-z0-9]{1,24}")||!Arrays.asList("kill","recover","large","profiles").contains(command))return;
        if(("kill".equals(command)||"recover".equals(command))&&!Arrays.asList("stage","activate","after").contains(phase))return;
        if(("large".equals(command)||"profiles".equals(command))&&phase!=null)return;
        new Thread(()->{
            try{
                Path root=getNoBackupFilesDir().getCanonicalFile().toPath().resolve("normalized-lab").resolve(run).resolve(phase==null?command:phase);
                String proof;
                if("kill".equals(command))proof=kill(root,run,phase);
                else if("recover".equals(command))proof=recover(root,run,phase);
                else if("large".equals(command))proof=large(root,run);
                else proof=profiles();
                report("PASS "+command+" "+run+" "+(phase==null?"-":phase)+" "+proof);
            }catch(Throwable failure){Log.e(TAG,"FAIL "+command+" "+run+" "+phase,failure);report("FAIL "+command+" "+run+" "+phase+" "+failure.getClass().getSimpleName());}
        },"norm-lab").start();
    }
    private void report(String s){Log.i(TAG,s);runOnUiThread(()->text.setText(s));}
    private static void check(boolean x,String m)throws IOException{if(!x)throw new IOException(m);}
    private static UUID id(String s){return UUID.nameUUIDFromBytes(("norm-synthetic:"+s).getBytes(StandardCharsets.UTF_8));}
    private static LegacyExport fixture(String run,int count)throws IOException{
        Ref ref=new Ref(id(run+":source"),sha256(SOURCE),"pdf",SOURCE.length);List<Book> books=new ArrayList<>();
        String metadata="{\"legacy\":\""+String.join("",Collections.nCopies(2100,"x"))+"\"}";
        for(int i=0;i<count;i++)books.add(new Book(id(run+":entry:"+i),id(run+":inc:"+i),"Title "+i,"pdf",Arrays.asList("alias"+i,"old-drive-id"),Arrays.asList("Collection","Volume"),17+i,"{\"notes\":[\"Original note\"],\"marks\":[17]}",metadata,Collections.singletonMap("source",ref)));
        return new LegacyExport(books);
    }
    private static LogicalRepository repo(NormalizedStateStore store,Path root,AndroidCatalog blob)throws IOException{
        return new LogicalRepository(store,new NativeBlobPort(root,blob),(a,b,c)->{throw new IOException("No external source");});
    }
    private static void copy(LogicalRepository repo,LegacyExport export)throws IOException{
        Ref ref=export.books.values().iterator().next().refs.get("source");
        repo.copyShadow(export.digest,ref.id,()->new ByteArrayInputStream(SOURCE));
    }
    private static void terminate(String run,String phase){
        Log.i(TAG,"KILL "+run+" "+phase+" pid="+android.os.Process.myPid());
        android.os.Process.killProcess(android.os.Process.myPid());
        throw new AssertionError("Process did not terminate");
    }
    private static String kill(Path root,String run,String phase)throws IOException{
        LegacyExport export=fixture(run+":"+phase,2);AtomicBoolean armed=new AtomicBoolean("stage".equals(phase));
        String point="stage".equals(phase)?"rows-before-authority":"activate".equals(phase)?"authority-before-commit":"after-commit";
        try(NormalizedStateStore store=NormalizedStateStore.open(root,p->{if(armed.get()&&point.equals(p))terminate(run,phase);});AndroidCatalog blob=AndroidCatalog.open(root)){
            LogicalRepository repo=repo(store,root,blob);repo.prepareShadow(export);copy(repo,export);armed.set(true);repo.activate(export.digest,true);
        }
        throw new IOException("Failpoint not reached");
    }
    private static String recover(Path root,String run,String phase)throws IOException{
        check(Files.isRegularFile(root.resolve("logical-normalized-lab.sqlite")),"No seeded case");
        LegacyExport export=fixture(run+":"+phase,2);
        try(NormalizedStateStore store=NormalizedStateStore.open(root,p->{});AndroidCatalog blob=AndroidCatalog.open(root)){
            LogicalRepository repo=repo(store,root,blob);State s=store.read();
            if("stage".equals(phase)){check(s.mode==Mode.EMPTY&&s.books.isEmpty(),"Stage leaked");repo.prepareShadow(export);copy(repo,export);repo.activate(export.digest,true);}
            else if("activate".equals(phase)){check(s.mode==Mode.SHADOW&&s.exportDigest.equals(export.digest),"Activation leaked");copy(repo,export);repo.activate(export.digest,true);}
            else check(s.mode==Mode.ACTIVE,"Committed activation missing");
            State after=store.read();check(after.mode==Mode.ACTIVE&&Codec.digestBooks(after.books).equals(export.digest),"Metadata drift");
            check(store.listPage(after.revision,0).books.get(0).page==17,"Page drift");
            check(blob.entries().size()==1,"Unexpected physical duplicate source");
        }
        try(NormalizedStateStore reopened=NormalizedStateStore.open(root,p->{})){
            check(reopened.read().mode==Mode.ACTIVE,"Reopen lost activation");
        }
        return "activation=verified metadata=exact page=17 shared-source=1";
    }
    private static String large(Path root,String run)throws IOException{
        LegacyExport export=fixture(run+":large",300);long start=android.os.SystemClock.elapsedRealtime();
        try(NormalizedStateStore store=NormalizedStateStore.open(root,p->{});AndroidCatalog blob=AndroidCatalog.open(root)){
            LogicalRepository repo=repo(store,root,blob);repo.prepareShadow(export);copy(repo,export);repo.activate(export.digest,true);
            long revision=store.read().revision;int offset=0,count=0;
            do{Listing page=store.listPage(revision,offset);check(page.books.size()<=5,"Page bound");count+=page.books.size();offset=page.nextOffset;}while(offset>=0);
            check(count==300&&blob.entries().size()==1,"Count/shared bytes");
            check(Codec.digestBooks(store.read().books).equals(export.digest),"Large metadata drift");
            return "entries="+count+" sourceCopies=1 elapsedMs="+(android.os.SystemClock.elapsedRealtime()-start)+" pssKiB="+android.os.Debug.getPss();
        }
    }
    private static Ref derived(String kind,byte[] bytes)throws IOException{return new Ref(UUID.randomUUID(),sha256(bytes),kind,bytes.length);}
    private static void validate(String kind,byte[] data)throws IOException{DerivedProfilePreflight.validate(derived(kind,data),new ByteArrayInputStream(data));}
    private static String profiles()throws IOException{
        Bitmap b=Bitmap.createBitmap(32,48,Bitmap.Config.ARGB_8888);b.eraseColor(0xff804020);
        for(Bitmap.CompressFormat format:Arrays.asList(Bitmap.CompressFormat.PNG,Bitmap.CompressFormat.JPEG)){
            ByteArrayOutputStream out=new ByteArrayOutputStream();check(b.compress(format,90,out),"Image encode");byte[] data=out.toByteArray();
            validate(format==Bitmap.CompressFormat.PNG?"image/png":"image/jpeg",data);
        }b.recycle();
        validate("application/json","{\"version\":1,\"format\":\"pdf\",\"blocks\":[{\"kind\":\"paragraph\",\"text\":\"Synthetic\"}]}".getBytes(StandardCharsets.UTF_8));
        boolean rejected=false;try{validate("image/png",SOURCE);}catch(IOException expected){rejected=true;}check(rejected,"Spoofed PNG accepted");
        rejected=false;try{validate("application/json","{\"blocks\":[]}".getBytes(StandardCharsets.UTF_8));}catch(IOException expected){rejected=true;}check(rejected,"Malformed transcript accepted");
        return "PNG/JPEG/transcript preflight=pass spoof/schema=denied persistence=NOT_RUN";
    }
}
