package lab.bookhaven.logical;
import android.app.Activity;
import android.os.Bundle;
import android.graphics.Bitmap;
import android.util.Log;
import android.widget.TextView;
import java.io.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import lab.bookhaven.AndroidCatalog;
import lab.bookhaven.MediaLab;
import static lab.bookhaven.logical.LogicalRepository.*;

public final class DerivedLabActivity extends Activity {
    static final String PKG="org.brick.bookhaven.derivedlab",TAG="BH_DERIVEDLAB";
    static final byte[] SOURCE="synthetic only".getBytes(StandardCharsets.UTF_8);
    static final byte[] JSON="{\"version\":1,\"format\":\"transcript\",\"blocks\":[{\"kind\":\"body\",\"text\":\"Synthetic\",\"page\":17}]}".getBytes(StandardCharsets.UTF_8);
    static final byte[] NOTES="{\"version\":1,\"format\":\"notes\",\"blocks\":[{\"kind\":\"note\",\"text\":\"Synthetic note\",\"page\":17}]}".getBytes(StandardCharsets.UTF_8);
    TextView text;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);text=new TextView(this);text.setText("Derived media synthetic lab");setContentView(text);
        if(state!=null||!PKG.equals(getPackageName()))return;
        String command=getIntent().getStringExtra("command"),run=getIntent().getStringExtra("run"),phase=getIntent().getStringExtra("phase");
        if(run==null||!run.matches("[a-z0-9]{1,24}")||!Arrays.asList("kill","recover","profiles").contains(command))return;
        if(("kill".equals(command)||"recover".equals(command))&&!Arrays.asList("reserved","staged","renamed","committed").contains(phase))return;
        if("profiles".equals(command)&&phase!=null)return;
        new Thread(()->{try{
            Path root=getNoBackupFilesDir().getCanonicalFile().toPath().resolve("derived-lab").resolve(run).resolve(phase==null?command:phase);
            String result=execute(root,run,command,phase);
            report("PASS "+command+" "+run+" "+(phase==null?"-":phase)+" "+result);
        }catch(Throwable e){Log.e(TAG,"FAIL "+command+" "+run+" "+phase,e);report("FAIL "+command+" "+run+" "+phase);}},"derived-lab").start();
    }
    void report(String s){Log.i(TAG,s);runOnUiThread(()->text.setText(s));}
    static void check(boolean v,String msg)throws IOException{if(!v)throw new IOException(msg);}
    static UUID id(String s){return UUID.nameUUIDFromBytes(("derived:"+s).getBytes(StandardCharsets.UTF_8));}
    static byte[] image(Bitmap.CompressFormat format)throws IOException{
        Bitmap b=Bitmap.createBitmap(32,24,Bitmap.Config.ARGB_8888);b.eraseColor(0xff507dab);
        try(ByteArrayOutputStream out=new ByteArrayOutputStream()){check(b.compress(format,90,out),"Compress");return out.toByteArray();}finally{b.recycle();}
    }
    static Ref ref(String key,byte[] bytes,String kind)throws IOException{return new Ref(id(key),sha256(bytes),kind,bytes.length);}
    static class Fixture {
        final LegacyExport export;final LinkedHashMap<Ref,byte[]> bytes=new LinkedHashMap<>();final Ref png;
        Fixture(String run)throws IOException{
            Ref source=ref(run+"source",SOURCE,"pdf"),jpeg=ref(run+"jpeg",image(Bitmap.CompressFormat.JPEG),"image/jpeg"),json=ref(run+"json",JSON,"application/json"),notes=ref(run+"notes",NOTES,"application/json");
            byte[] p=image(Bitmap.CompressFormat.PNG);png=ref(run+"png",p,"image/png");
            // One immutable physical media identity may be shared by multiple owners.
            bytes.put(source,SOURCE);bytes.put(png,p);bytes.put(jpeg,image(Bitmap.CompressFormat.JPEG));bytes.put(json,JSON);bytes.put(notes,NOTES);
            Map<String,Ref> refs=new LinkedHashMap<>();refs.put("source",source);refs.put("coverFront",png);refs.put("coverBack",jpeg);refs.put("transcript",json);refs.put("notes",notes);
            List<Book> books=new ArrayList<>();for(int n=0;n<2;n++)books.add(new Book(id(run+"book"+n),id(run+"inc"+n),"Synthetic "+n,"pdf",Arrays.asList("alias"),Arrays.asList("collection"),17,"{\"notes\":[\"original\"]}","{}",refs));export=new LegacyExport(books);
        }
    }
    static void copy(LogicalRepository repo,Fixture f)throws IOException{for(Map.Entry<Ref,byte[]> e:f.bytes.entrySet())repo.copyShadow(f.export.digest,e.getKey().id,()->new ByteArrayInputStream(e.getValue()));}
    static void die(String run,String phase){Log.i(TAG,"KILL "+run+" "+phase+" pid="+android.os.Process.myPid());android.os.Process.killProcess(android.os.Process.myPid());throw new AssertionError();}
    interface Attempt{void run()throws IOException;}
    static void reject(Attempt a)throws IOException{try{a.run();}catch(IOException|IllegalArgumentException expected){return;}throw new IOException("Hostile media accepted");}
    static String execute(Path root,String run,String command,String phase)throws IOException{
        Fixture f=new Fixture(run+":"+phase);AtomicBoolean armed=new AtomicBoolean(),cancel=new AtomicBoolean();
        if("recover".equals(command))check(Files.isRegularFile(root.resolve("authority.sqlite")),"No seed");
        try(AndroidCatalog db=AndroidCatalog.open(root,true);NormalizedStateStore store=NormalizedStateStore.open(root,p->{})){
            NativeBlobPort port=new NativeBlobPort(root,db,new StrictDerivedPolicy(),p->{if(armed.get()&&p.equals(phase))die(run,phase);},cancel::get);
            LogicalRepository repo=new LogicalRepository(store,port,(token,owner,media)->{if(!owner.equals(f.export.books.keySet().iterator().next())||!media.equals(f.png.id))throw new IOException("Wrong repair owner");return ()->new ByteArrayInputStream(f.bytes.get(f.png));});
            if("kill".equals(command)){
                repo.prepareShadow(f.export);repo.copyShadow(f.export.digest,f.bytes.keySet().iterator().next().id,()->new ByteArrayInputStream(SOURCE));
                armed.set(true);repo.copyShadow(f.export.digest,f.png.id,()->new ByteArrayInputStream(f.bytes.get(f.png)));throw new IOException("Kill not reached");
            }
            if("recover".equals(command))check(store.read().mode==Mode.SHADOW,"Uncommitted live catalog");
            repo.prepareShadow(f.export);copy(repo,f);repo.activate(f.export.digest,true);
            check(db.entries().size()==5&&store.read().books.size()==2&&Codec.digestBooks(store.read().books).equals(f.export.digest),"Shared media/parity");
            if("profiles".equals(command)){
                UUID owner=f.export.books.keySet().iterator().next();long revision=store.read().revision;
                MediaLab.Entry generation=db.entry(f.png.id);Files.delete(root.resolve("media").resolve(generation.generation+".bin")); // synthetic missing-media injection
                check(!port.verify(f.png),"Missing media undetected");
                reject(()->repo.progress(revision,owner,f.export.books.get(owner).incarnation,18,"{}"));
                repo.repair(revision,owner,f.png.id,id("token"));check(port.verify(f.png)&&!generation.generation.equals(db.entry(f.png.id).generation),"Repair");
                check(store.read().books.get(owner).page==17,"Page changed");
                // Isolated hostile expected-hash inputs: no logical reservation or visible ref is created.
                byte[] corrupt=f.bytes.get(f.png).clone();corrupt[corrupt.length-5]^=1;
                reject(()->port.ingest(ref("invalid-png",corrupt,"image/png"),()->new ByteArrayInputStream(corrupt)));
                byte[] truncated=Arrays.copyOf(f.bytes.get(f.png),20);
                reject(()->port.ingest(ref("truncated-png",truncated,"image/png"),()->new ByteArrayInputStream(truncated)));
                byte[] dup="{\"version\":1,\"version\":1,\"format\":\"notes\",\"blocks\":[]}".getBytes(StandardCharsets.UTF_8);
                reject(()->port.ingest(ref("duplicate-json",dup,"application/json"),()->new ByteArrayInputStream(dup)));
                byte[] deep="{\"version\":1,\"format\":\"notes\",\"blocks\":[{\"text\":[[[[]]]],\"kind\":\"note\"}]}".getBytes(StandardCharsets.UTF_8);
                reject(()->port.ingest(ref("deep-json",deep,"application/json"),()->new ByteArrayInputStream(deep)));
                Ref cancelRef=ref("cancel",NOTES,"application/json");
                reject(()->port.ingest(cancelRef,()->{cancel.set(true);return new ByteArrayInputStream(NOTES);}));
                cancel.set(false);check(db.entry(cancelRef.id)==null&&db.entries().size()==5,"Invalid/cancel published");
                // Recovery must reject syntactically invalid, but correctly hashed staged bytes.
                new MediaLab(root,db,AndroidCatalog::forceDirectory,p->{},AndroidCatalog::availableSpace,new StrictDerivedPolicy()).recover();
                check(db.entries().size()==5,"Recovery published hostile bytes");
                repo.remove(store.read().revision,owner,f.export.books.get(owner).incarnation);
                check(store.read().books.size()==1&&port.verify(f.png)&&db.entries().size()==5,"Shared media loss");
            }
            return "typed=5 shared=2 exact-page=17";
        }
    }
}
