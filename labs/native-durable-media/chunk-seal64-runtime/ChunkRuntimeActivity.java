package org.brick.bookhaven.r13;

import android.app.Activity;
import android.os.Bundle;
import android.widget.TextView;
import android.util.Base64;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.lang.ref.WeakReference;
import java.nio.file.*;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.*;

/** Actual Android synthetic range + logical page fixture; classified data generated
 * by exact product classifier over synthetic geometry, not extracted from boundary PDF.
 */
public final class ChunkRuntimeActivity extends Activity {
    static final String PKG="org.brick.bookhaven.chunkseal64lab",TAG="BH_CHUNK_SEAL";
    private static final String[] NAMES={"dense.json","many.json","spread.json","empty.json"};
    private TextView view;private int checks;
    private static final AtomicBoolean WORKER=new AtomicBoolean();
    private static final Object SOURCE_LOCK=new Object();
    private static volatile WeakReference<ChunkRuntimeActivity> current=new WeakReference<>(null);
    private static volatile String lastStatus="64 MiB PDF and logical page laboratory";
    interface Attempt{void run()throws Exception;}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);view=new TextView(this);view.setText(lastStatus);setContentView(view);
        current=new WeakReference<>(this);
        if(!PKG.equals(getPackageName())){mark("CHUNK_FAIL package");return;}
        if(!WORKER.compareAndSet(false,true)){android.util.Log.i(TAG,"FIXTURE_WORKER_REUSED");return;}
        android.util.Log.i(TAG,"FIXTURE_WORKER_PRIMARY");
        new Thread(()->{try{run();}catch(Throwable failure){android.util.Log.e(TAG,"FAIL",failure);mark("CHUNK_FAIL "+failure.getClass().getSimpleName());}},"chunk-fixture").start();
    }
    private void mark(String s){
        lastStatus=s;android.util.Log.i(TAG,s);
        ChunkRuntimeActivity a=current.get();
        if(a!=null)a.runOnUiThread(()->{ChunkRuntimeActivity latest=current.get();if(latest!=null)latest.view.setText(lastStatus);});
    }
    private void check(boolean ok,String msg)throws IOException{if(!ok)throw new IOException(msg);checks++;android.util.Log.i(TAG,"PASS "+msg);}
    private void deny(Attempt attempt)throws Exception{try{attempt.run();}catch(IOException expected){checks++;return;}throw new IOException("Unexpected admission");}
    private void denyReason(Attempt attempt,String reason)throws Exception{
        try{attempt.run();}catch(IOException expected){
            for(Throwable t=expected;t!=null;t=t.getCause())if(reason.equals(t.getMessage())){checks++;android.util.Log.i(TAG,"DENY "+reason);return;}
            throw new IOException("Unexpected denial category: "+reason,expected);
        }throw new IOException("Unexpected admission");
    }
    private UUID id(String s){return UUID.nameUUIDFromBytes((PKG+":"+s).getBytes(StandardCharsets.UTF_8));}
    private String sha(byte[] b)throws Exception{return ProductPdfLease.hex(MessageDigest.getInstance("SHA-256").digest(b));}
    private String hash(InputStream input)throws Exception{
        MessageDigest digest=MessageDigest.getInstance("SHA-256");byte[] b=new byte[32768];int n;
        while((n=input.read(b))!=-1){if(n==0)throw new IOException("Empty stream read");digest.update(b,0,n);}
        return ProductPdfLease.hex(digest.digest());
    }
    private File root()throws IOException{File f=new File(getNoBackupFilesDir().getCanonicalFile(),"chunk-seal64-only");if(!f.isDirectory()&&!f.mkdir())throw new IOException("Private fixture root");return f.getCanonicalFile();}
    private boolean exactFile(File root,File file)throws IOException{
        return file.getCanonicalFile().equals(file.getAbsoluteFile())&&root.equals(file.getCanonicalFile().getParentFile())&&Files.isRegularFile(file.toPath(),LinkOption.NOFOLLOW_LINKS);
    }
    private boolean exactFixture(File file)throws Exception{
        if(file.length()!=Fixture64.TOTAL)return false;
        try(InputStream input=new FileInputStream(file)){return Fixture64.SHA.equals(hash(input));}
    }
    /** Only accepts exact known synthetic staging path under supplied private test root. */
    private boolean recoverStage(File root,File file,File stage)throws Exception{
        if(!file.equals(new File(root,"boundary.pdf"))||!stage.equals(new File(root,"boundary.stage")))throw new IOException("Unexpected stage identity");
        if(Files.exists(file.toPath(),LinkOption.NOFOLLOW_LINKS))throw new IOException("Published source conflict");
        if(!Files.exists(stage.toPath(),LinkOption.NOFOLLOW_LINKS))return false;
        if(!exactFile(root,stage))throw new IOException("Invalid synthetic stage path");
        if(exactFixture(stage)){
            if(Files.exists(file.toPath(),LinkOption.NOFOLLOW_LINKS)||!stage.renameTo(file))throw new IOException("Completed stage publication");
            android.util.Log.i(TAG,"FIXTURE_STAGE_RECOVERED_COMPLETE");return true;
        }
        // Exact regular uncommitted synthetic copy only. No generic cleanup.
        if(!stage.delete())throw new IOException("Incomplete synthetic stage cleanup");
        android.util.Log.i(TAG,"FIXTURE_STAGE_RECOVERED_INCOMPLETE");return false;
    }
    private void write(FileChannel out,byte[] b,int n)throws IOException{
        ByteBuffer buffer=ByteBuffer.wrap(b,0,n);
        while(buffer.hasRemaining()){
            if(Thread.currentThread().isInterrupted())throw new InterruptedIOException("Synthetic source staging cancelled");
            if(out.write(buffer)<=0)throw new IOException("Synthetic source write stalled");
        }
    }
    private File pdf(File root)throws Exception{
        synchronized(SOURCE_LOCK){
            File file=new File(root,"boundary.pdf"),stage=new File(root,"boundary.stage");
            if(Files.exists(file.toPath(),LinkOption.NOFOLLOW_LINKS)){
                if(!exactFile(root,file)||Files.exists(stage.toPath(),LinkOption.NOFOLLOW_LINKS))throw new IOException("Published fixture identity/stage conflict");
                return file; // existing published bytes never modified; actual lease re-verifies.
            }
            if(recoverStage(root,file,stage))return file;
            byte[] prefix=Base64.decode(Fixture64.PREFIX,Base64.NO_WRAP),suffix=Base64.decode(Fixture64.SUFFIX,Base64.NO_WRAP);
            if(Fixture64.FILLER<0||(long)prefix.length+Fixture64.FILLER+suffix.length!=Fixture64.TOTAL||!Fixture64.SHA.matches("[a-f0-9]{64}"))throw new IOException("Encoded synthetic source manifest");
            try(FileChannel out=FileChannel.open(stage.toPath(),StandardOpenOption.CREATE_NEW,StandardOpenOption.WRITE,LinkOption.NOFOLLOW_LINKS)){
                write(out,prefix,prefix.length);byte[] buf=new byte[32768];Arrays.fill(buf,(byte)' ');
                int left=Fixture64.FILLER;while(left>0){int n=Math.min(left,buf.length);write(out,buf,n);left-=n;}
                write(out,suffix,suffix.length);out.force(true);
            }
            // A newly generated stage is published through the same verified recovery path.
            if(!exactFile(root,stage)||!recoverStage(root,file,stage))throw new IOException("Exact synthetic fixture verification");
            android.util.Log.i(TAG,"FIXTURE_SOURCE_PUBLISHED");return file;
        }
    }
    private void testRecovery(File root)throws Exception{
        synchronized(SOURCE_LOCK){
            File tests=new File(root,"synthetic-stage-tests");
            if(!tests.isDirectory()&&!tests.mkdir())throw new IOException("Synthetic test root");
            tests=tests.getCanonicalFile();if(!tests.getParentFile().equals(root))throw new IOException("Stage test path");
            File file=new File(tests,"boundary.pdf"),stage=new File(tests,"boundary.stage"),sentinel=new File(tests,"sentinel");
            if(Files.exists(file.toPath(),LinkOption.NOFOLLOW_LINKS)||Files.exists(stage.toPath(),LinkOption.NOFOLLOW_LINKS))throw new IOException("Test fixture not fresh");
            try(FileChannel out=FileChannel.open(stage.toPath(),StandardOpenOption.CREATE_NEW,StandardOpenOption.WRITE,LinkOption.NOFOLLOW_LINKS)){
                write(out,new byte[]{1,2,3},3);
                Thread.currentThread().interrupt();
                try{denyReason(()->write(out,new byte[]{4},1),"Synthetic source staging cancelled");}
                finally{Thread.interrupted();}
            }
            check(!recoverStage(tests,file,stage)&&!stage.exists()&&!file.exists(),"cancelled synthetic stage recovered without publication");
            try(RandomAccessFile out=new RandomAccessFile(stage,"rw")){out.setLength(Fixture64.TOTAL);out.getFD().sync();}
            check(!recoverStage(tests,file,stage)&&!stage.exists()&&!file.exists(),"equal-size corrupt synthetic stage denied and recovered");
            try(FileOutputStream out=new FileOutputStream(sentinel)){out.write(new byte[]{7,8,9});out.getFD().sync();}
            Files.createSymbolicLink(stage.toPath(),sentinel.toPath());
            final File fixtureTests=tests;
            deny(()->recoverStage(fixtureTests,file,stage));
            check(Files.isSymbolicLink(stage.toPath())&&sentinel.length()==3&&Arrays.equals(Files.readAllBytes(sentinel.toPath()),new byte[]{7,8,9}),"symlink stage denied; sentinel retained byte-exact");
            Files.delete(stage.toPath()); // exact test-created symlink only, never target.
            try(FileOutputStream out=new FileOutputStream(file)){out.write(new byte[]{4,5,6});out.getFD().sync();}
            try(FileOutputStream out=new FileOutputStream(stage)){out.write(new byte[]{1,2,3});out.getFD().sync();}
            deny(()->recoverStage(fixtureTests,file,stage));
            check(file.length()==3&&stage.length()==3&&Arrays.equals(Files.readAllBytes(file.toPath()),new byte[]{4,5,6})&&Arrays.equals(Files.readAllBytes(stage.toPath()),new byte[]{1,2,3}),"published source conflict leaves both test bytes untouched");
            File marker=new File(tests,"complete");byte[] proof="synthetic-stage-tests-v1".getBytes(StandardCharsets.US_ASCII);
            try(FileChannel out=FileChannel.open(marker.toPath(),StandardOpenOption.CREATE_NEW,StandardOpenOption.WRITE,LinkOption.NOFOLLOW_LINKS)){write(out,proof,proof.length);out.force(true);}
        }
    }
    private void completedRecoveryTests(File root)throws Exception{
        File tests=new File(root,"synthetic-stage-tests");byte[] expected="synthetic-stage-tests-v1".getBytes(StandardCharsets.US_ASCII);
        if(!Files.exists(tests.toPath(),LinkOption.NOFOLLOW_LINKS))testRecovery(root);
        File marker=new File(tests,"complete");
        if(!tests.getCanonicalFile().equals(tests.getAbsoluteFile())||!exactFile(tests,marker)||marker.length()!=expected.length||!Arrays.equals(expected,Files.readAllBytes(marker.toPath())))throw new IOException("Unresolved recovery test state");
        android.util.Log.i(TAG,"STAGE_RECOVERY_TESTS_COMPLETE");
    }
    private ProductPdfLease proof(File root,File pdf,int bytes,String hash)throws Exception{
        return ProductPdfLease.prove(root,pdf,id("entry"),id("incarnation"),id("source"),bytes,hash);
    }
    private void ranges(ProductPdfLease lease)throws Exception{
        check(lease.bytes==64*1024*1024&&lease.pages==4&&Fixture64.SHA.equals(lease.sha),"actual PdfRenderer 64MiB source physical count4");
        try(InputStream in=lease.window(0,32768)){check(Fixture64.HEAD.equals(hash(in)),"source first bounded window exact");}
        try(InputStream in=lease.window(lease.bytes-32768,32768)){check(Fixture64.TAIL.equals(hash(in)),"source tail exact");}
        try(InputStream in=lease.window(32768,4*1024*1024)){check(Fixture64.MIDDLE.equals(hash(in)),"source 4MiB middle streamed exact");}
        deny(()->lease.window(-1,1));deny(()->lease.window(lease.bytes,1));deny(()->lease.window(0,4*1024*1024+1));deny(()->lease.window(0,0));
    }
    private static final class Doc{final String name,sha;final long bytes;Doc(String name,String sha,long bytes){this.name=name;this.sha=sha;this.bytes=bytes;}}
    private Doc doc(String name)throws Exception{
        MessageDigest d=MessageDigest.getInstance("SHA-256");long total=0;byte[] b=new byte[32768];int n;
        try(InputStream in=getAssets().open("documents/"+name)){while((n=in.read(b))!=-1){if(n==0)throw new IOException("Empty fixture read");d.update(b,0,n);total+=n;}}
        return new Doc(name,ProductPdfLease.hex(d.digest()),total);
    }
    private interface ChunkAction{void push(int index,byte[] bytes)throws Exception;}
    private void parts(Doc d,ChunkAction action)throws Exception{
        try(InputStream input=getAssets().open("documents/"+d.name)){
            long left=d.bytes;int i=0;
            while(left>0){int size=(int)Math.min(NativeChunkStore.CHUNK_BYTES,left);byte[] buf=new byte[size];int at=0;
                while(at<size){int n=input.read(buf,at,size-at);if(n<=0)throw new IOException("Fixture chunk truncated");at+=n;}
                action.push(i++,buf);left-=size;
            }
            if(input.read()!=-1)throw new IOException("Fixture excess");
        }
    }
    private NativeChunkStore.Sealed fill(NativeChunkStore store,int epoch,int page,Doc d)throws Exception{
        NativeChunkStore.Begin begin=store.begin(epoch,page,d.bytes,d.sha);if(begin.token==null)throw new IOException("Unexpected already sealed");
        parts(d,(i,b)->store.push(epoch,begin.token,i,b,sha(b)));
        NativeChunkStore.Sealed result=store.seal(epoch,begin.token);return result;
    }
    private String record(NativeChunkStore store,int epoch,int page,Doc d)throws Exception{
        NativeChunkStore.Sealed r=store.read(epoch,page);
        check(r.total==d.bytes&&r.digest.equals(d.sha),"logical page "+page+" exact streaming digest");
        android.util.Log.i(TAG,"SEALED page="+page+" bytes="+r.total+" digest="+r.digest+" receipt="+r.receipt);
        return r.receipt;
    }
    private void run()throws Exception{
        File root=root();
        completedRecoveryTests(root);
        File pdf=pdf(root);
        Doc[] docs=new Doc[NAMES.length];long quota=100;for(int i=0;i<NAMES.length;i++){docs[i]=doc(NAMES[i]);quota+=docs[i].bytes;}
        check(docs[0].bytes==912144&&docs[1].bytes==62864&&docs[2].bytes==779&&docs[3].bytes==153,"exact product classifier logical page fixtures");
        deny(()->{try(ProductPdfLease ignored=proof(root,pdf,Fixture64.TOTAL+1,Fixture64.SHA)){}});
        try(ProductPdfLease lease=proof(root,pdf,Fixture64.TOTAL,Fixture64.SHA)){
            ranges(lease);
            File db=new File(root,"logical.sqlite");
            try(NativeChunkStore store=NativeChunkStore.open(db,lease,Math.min(quota,new android.os.StatFs(root.getPath()).getAvailableBytes()))){
                NativeChunkStore.Head head=store.metadata();int epoch=head.epoch;
                if(head.done==0){
                    deny(()->store.begin(epoch,2,docs[0].bytes,docs[0].sha));
                    deny(()->store.begin(epoch,1,Long.MAX_VALUE,docs[0].sha));
                    NativeChunkStore.Begin begin=store.begin(epoch,1,docs[0].bytes,docs[0].sha);
                    int next=store.nextIndex(epoch,begin.token);
                    if(next==0){
                        denyReason(()->{try(ProductPdfLease wrong=proof(root,pdf,Fixture64.TOTAL,String.join("",Collections.nCopies(64,"0")))){}},"Source digest");
                        try(ProductPdfLease wrong=ProductPdfLease.prove(root,pdf,id("other"),id("incarnation"),id("source"),Fixture64.TOTAL,Fixture64.SHA)){
                            denyReason(()->{try(NativeChunkStore ignored=NativeChunkStore.open(db,wrong,docs[0].bytes)){}},"Source owner mismatch");
                        }
                        deny(()->store.read(epoch,1));deny(()->store.seal(epoch,begin.token));
                        parts(docs[0],(i,b)->{if(i<2){check(store.push(epoch,begin.token,i,b,sha(b))==i+1,"durable partial chunk "+i);
                            if(i==0){byte[] changed=b.clone();changed[0]^=1;deny(()->store.push(epoch,begin.token,0,changed,sha(changed)));deny(()->store.push(epoch,begin.token,2,b,sha(b)));}
                        }});
                        check(store.nextIndex(epoch,begin.token)==2&&store.metadata().done==0,"partial page not visible");
                        mark("CHUNK_PHASE1 "+checks+" checks");return;
                    }
                    check(next==2,"cold partial stage exact");
                    parts(docs[0],(i,b)->{if(i<2){check(store.push(epoch,begin.token,i,b,sha(b))==2,"cold idempotent chunk "+i);}else store.push(epoch,begin.token,i,b,sha(b));});
                    NativeChunkStore.Sealed one=store.seal(epoch,begin.token);
                    check(one.receipt.equals(store.begin(epoch,1,docs[0].bytes,docs[0].sha).receipt),"lost ACK stable receipt");
                    check(one.receipt.equals(record(store,epoch,1,docs[0])),"dense 100k+100 annotations sealed");
                    // Wrong physical page with valid chunk hashes/digest is rejected without advancing cursor.
                    // Remaining quota intentionally too small for duplicating dense page.
                    deny(()->store.begin(epoch,2,docs[0].bytes,docs[0].sha));
                }
                head=store.metadata();
                if(head.done==1){
                    int old=head.epoch;NativeChunkStore.Begin wrong=store.begin(old,2,docs[2].bytes,docs[2].sha);
                    parts(docs[2],(i,b)->store.push(old,wrong.token,i,b,sha(b)));denyReason(()->store.seal(old,wrong.token),"Physical page mismatch");check(store.metadata().done==1,"wrong physical page rollback");
                    int fresh=store.revoke(old);deny(()->store.seal(old,wrong.token));deny(()->store.cancel(old,wrong.token));
                    NativeChunkStore.Sealed two=fill(store,fresh,2,docs[1]);check(two.receipt.equals(record(store,fresh,2,docs[1])),"500 blocks sealed");
                    for(int page=3;page<=4;page++){NativeChunkStore.Sealed r=fill(store,fresh,page,docs[page-1]);check(r.receipt.equals(record(store,fresh,page,docs[page-1])),"exact final page "+page);}
                    NativeChunkStore.Head done=store.metadata();
                    check(done.done==4&&done.text==3&&done.chars==508655&&done.ocr==1&&done.attempted==2&&done.low==1&&done.unknown==0,"typed compact cursor counts");
                    mark("CHUNK_PHASE2 "+checks+" checks");return;
                }
                head=store.metadata();check(head.done==4&&head.chars==508655,"cold final cursor");
                String last="";for(int page=1;page<=4;page++)last=record(store,head.epoch,page,docs[page-1]);
                check(last.equals(head.receipt),"cold all page receipts and head");
            }
            InputStream window=lease.window(0,32768);lease.close();deny(()->window.read());window.close();
        }
        mark("CHUNK_PASS "+checks+" checks");
    }
}
