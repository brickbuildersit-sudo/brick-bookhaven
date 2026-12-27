package lab.bookhaven;

import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.util.Log;
import android.widget.TextView;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;

/** Test-only process. It cannot read the production application's private storage. */
public final class DurableLabActivity extends Activity {
    private static final String PACKAGE = "org.brick.bookhaven.durablelab";
    private static final String TAG = "BH_DURABLELAB";
    private static final Set<String> PHASES = new HashSet<>(Arrays.asList("reserved","chunk","staged","rename-before-directory-sync","renamed","committed","sql-transaction"));
    private static final byte[] FIXTURE = new byte[MediaLab.BUFFER * 3 + 17];
    static { for (int i=0;i<FIXTURE.length;i++)FIXTURE[i]=(byte)(i*37+11); }
    private TextView status;
    private boolean running;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        status = new TextView(this); status.setText("BookHaven Durable Lab (synthetic only)");setContentView(status);
        if (state == null) launch(getIntent());
    }
    @Override public void onNewIntent(Intent i) { super.onNewIntent(i);setIntent(i);launch(i); }
    private void launch(Intent i) {
        if (!PACKAGE.equals(getPackageName()) || running) return;
        String command=i.getStringExtra("command"), run=i.getStringExtra("run"), phase=i.getStringExtra("phase");
        if (command==null) return;
        if(run==null||!run.matches("[a-z0-9]{1,24}")||!Arrays.asList("kill","recover","selfcheck","benchmark").contains(command))return;
        if(("kill".equals(command)||"recover".equals(command))&&!PHASES.contains(phase))return;
        if(("selfcheck".equals(command)||"benchmark".equals(command))&&phase!=null)return;
        running=true;
        new Thread(()->{
            try {
                Path privateRoot=getNoBackupFilesDir().getCanonicalFile().toPath();
                Path root=privateRoot.resolve("native-durable-media-lab-v1").resolve("runs").resolve(run).resolve(phase==null?command:phase);
                // All paths below are fixed/UUID-derived and within this package's no-backup storage.
                String proof;
                if("kill".equals(command))proof=kill(root,run,phase);
                else if("recover".equals(command))proof=recover(root,run,phase);
                else if("selfcheck".equals(command))proof=selfcheck(root,run);
                else proof=benchmark(root,run);
                report("PASS "+command+" "+run+" "+(phase==null?"-":phase)+" "+proof);
            } catch(Throwable error) {
                Log.e(TAG,"FAIL "+command+" "+run+" "+(phase==null?"-":phase),error);
                report("FAIL "+command+" "+run+" "+(phase==null?"-":phase)+" "+error.getClass().getSimpleName());
            }
        },"durable-lab").start();
    }
    private void report(String result){Log.i(TAG,result);runOnUiThread(()->{status.setText(result);running=false;});}
    private static void require(boolean value,String detail){if(!value)throw new AssertionError(detail);}
    private static String hash(byte[] bytes)throws Exception{return hex(MessageDigest.getInstance("SHA-256").digest(bytes));}
    private static String hex(byte[] bytes){StringBuilder out=new StringBuilder();for(byte b:bytes)out.append(String.format(Locale.ROOT,"%02x",b&255));return out.toString();}
    private static UUID id(String run,String label){return UUID.nameUUIDFromBytes(("bookhaven-synthetic:"+run+":"+label).getBytes(StandardCharsets.UTF_8));}
    private static MediaLab.Source source(byte[] b){return ()->new ByteArrayInputStream(b);}
    private static MediaLab engine(Path root,MediaLab.Catalog db,MediaLab.Fault fault)throws IOException{return new MediaLab(root,db,AndroidCatalog::forceDirectory,fault,AndroidCatalog::availableSpace);}
    private static void expectFailure(MediaLab.Work<?> work,String detail)throws IOException {
        boolean failed=false;try{work.run();}catch(IOException expected){failed=true;}require(failed,detail);
    }
    private static void ownProcessKill(String run,String phase){
        Log.i(TAG,"KILL "+run+" "+phase+" pid="+android.os.Process.myPid());
        android.os.Process.killProcess(android.os.Process.myPid());
        throw new AssertionError("Process did not terminate");
    }
    private static String kill(Path root,String run,String phase)throws Exception{
        try(AndroidCatalog db=AndroidCatalog.open(root)){
            UUID entry=id(run,phase);
            require(db.entry(entry)==null&&db.pending().isEmpty(),"Case already initialized; choose fresh run");
            MediaLab.Catalog port="sql-transaction".equals(phase)?new KillSqlPort(root,db,run):db;
            MediaLab lab=engine(root,port,p->{if(phase.equals(p))ownProcessKill(run,phase);});
            lab.importNew(entry,"pdf",hash(FIXTURE),FIXTURE.length,source(FIXTURE),()->false);
            throw new AssertionError("Failpoint not reached");
        }
    }
    private static String recover(Path root,String run,String phase)throws Exception{
        UUID entry=id(run,phase);boolean visible=!Arrays.asList("reserved","chunk").contains(phase);
        require(Files.isRegularFile(root.resolve("authority.sqlite"),LinkOption.NOFOLLOW_LINKS),"No seeded case");
        try(AndroidCatalog db=AndroidCatalog.open(root)){
            MediaLab lab=engine(root,db,p->{});
            Map<UUID,String> first=lab.recover(),second=lab.recover();
            MediaLab.Entry row=db.entry(entry);
            require((row!=null)==visible,"Wrong visibility");
            if(visible){
                require(Boolean.TRUE.equals(lab.audit().get(entry)),"Missing verified source");
                require(row.id.equals(entry)&&row.hash.equals(hash(FIXTURE))&&row.size==FIXTURE.length&&row.page==0,"Unexpected identity/metadata");
                require(db.entries().size()==1&&db.pending().isEmpty(),"Duplicate or pending after recovery");
            }else{
                require(db.entries().isEmpty()&&db.pending().size()==1,"Uncertain intent disappeared");
            }
            // Second reconciliation must not change the outcome or create another ref.
            require(db.entries().size()==(visible?1:0),"Reconciliation not idempotent");
            return "visible="+visible+" entries="+db.entries().size()+" pending="+db.pending().size()+" recovery="+first.values()+" repeat="+second.values();
        }
    }
    /** Test-only raw transaction kill at intermediate insert, not AndroidCatalog.complete instrumentation. */
    private static final class KillSqlPort implements MediaLab.Catalog {
        final Path root; final AndroidCatalog delegate; final String run;
        KillSqlPort(Path root,AndroidCatalog delegate,String run){this.root=root;this.delegate=delegate;this.run=run;}
        public MediaLab.Entry entry(UUID id)throws IOException{return delegate.entry(id);}
        public List<MediaLab.Entry> entries()throws IOException{return delegate.entries();}
        public List<MediaLab.Intent> pending()throws IOException{return delegate.pending();}
        public void reserve(MediaLab.Intent i)throws IOException{delegate.reserve(i);}
        public void abandon(MediaLab.Intent i)throws IOException{delegate.abandon(i);}
        public void complete(MediaLab.Intent i)throws IOException{
            // Called under MediaLab's same lock. Real Android SQLite transaction, never set successful.
            SQLiteDatabase db=SQLiteDatabase.openDatabase(root.resolve("authority.sqlite").toString(),null,SQLiteDatabase.OPEN_READWRITE);
            db.setForeignKeyConstraintsEnabled(true);db.execSQL("PRAGMA synchronous=FULL");
            db.beginTransaction();
            ContentValues g=new ContentValues();g.put("generation",i.generation.toString());g.put("sha256",i.hash);g.put("format",i.format);g.put("size",i.size);
            db.insertOrThrow("generations",null,g);
            ownProcessKill(run,"sql-transaction");
        }
        public void close(){/* delegate belongs to caller */}
    }
    private static void shareAndPage(Path root,UUID entry,UUID generation,UUID alias)throws IOException{
        // Synthetic-only seed of two refs and page; closes before reopening authority port.
        MediaLab.locked(root,()->{
            try(SQLiteDatabase sql=SQLiteDatabase.openDatabase(root.resolve("authority.sqlite").toString(),null,SQLiteDatabase.OPEN_READWRITE)){
                sql.setForeignKeyConstraintsEnabled(true);sql.execSQL("PRAGMA synchronous=FULL");sql.beginTransaction();
                try{
                    ContentValues page=new ContentValues();page.put("page",17);
                    require(sql.update("entries",page,"entry_id=?",new String[]{entry.toString()})==1,"Seed page failed");
                    ContentValues ref=new ContentValues();ref.put("entry_id",alias.toString());ref.put("generation",generation.toString());ref.put("page",3);
                    sql.insertOrThrow("entries",null,ref);sql.setTransactionSuccessful();
                }finally{sql.endTransaction();}
            }
            return null;
        });
    }
    private static String selfcheck(Path root,String run)throws Exception{
        UUID entry=id(run,"main"),alias=id(run,"alias");String h=hash(FIXTURE);MediaLab.Entry original;
        try(AndroidCatalog db=AndroidCatalog.open(root)){
            require(db.entries().isEmpty()&&db.pending().isEmpty(),"Case already initialized");
            original=engine(root,db,p->{}).importNew(entry,"pdf",h,FIXTURE.length,source(FIXTURE),()->false);
        }
        shareAndPage(root,entry,original.generation,alias);
        try(AndroidCatalog db=AndroidCatalog.open(root)){
            MediaLab lab=engine(root,db,p->{});
            require(Boolean.TRUE.equals(lab.audit().get(entry))&&Boolean.TRUE.equals(lab.audit().get(alias)),"Shared refs invalid");
            // Inject loss of ONLY the known generated synthetic fixture, without app deletion API.
            MediaLab.locked(root,()->{
                Path media=root.resolve("media").resolve(original.generation+".bin");
                require(Files.isRegularFile(media,LinkOption.NOFOLLOW_LINKS)&&Files.size(media)==FIXTURE.length,"Fixture mismatch");
                Files.delete(media);AndroidCatalog.forceDirectory(media.getParent());return null;
            });
            require(!lab.audit().get(entry)&&!lab.audit().get(alias),"Missing source not detected");
            expectFailure(()->lab.importNew(id(run,"blocked"),"pdf",h,FIXTURE.length,source(FIXTURE),()->false),"Read-only bypass");
            byte[] wrong=FIXTURE.clone();wrong[0]^=1;
            expectFailure(()->lab.repair(entry,source(wrong),()->false),"Hash mismatch accepted");
            require(db.entry(entry).generation.equals(original.generation)&&db.entry(entry).page==17,"Failed repair changed metadata");
            MediaLab.Entry repaired=lab.repair(entry,source(FIXTURE),()->false);
            require(repaired.id.equals(entry)&&repaired.page==17&&!repaired.generation.equals(original.generation),"Repair identity drift");
            require(lab.audit().get(entry)&&!lab.audit().get(alias),"Shared alias overwritten");
            MediaLab.Entry repairedAlias=lab.repair(alias,source(FIXTURE),()->false);
            require(repairedAlias.page==3&&!repairedAlias.generation.equals(repaired.generation),"Alias identity drift");
            lab.recover();require(lab.audit().get(entry)&&lab.audit().get(alias),"Recovery altered good refs");
            require(db.entry(entry).generation.equals(repaired.generation),"Stale intent won");
            AtomicInteger calls=new AtomicInteger();UUID cancelled=id(run,"cancelled");
            expectFailure(()->lab.importNew(cancelled,"txt",h,FIXTURE.length,source(FIXTURE),()->calls.incrementAndGet()==6),"Midstream cancel accepted");
            lab.recover();require(db.entry(cancelled)==null,"Abandoned bytes resurrected");
            require(db.entries().size()==2,"Unexpected visible records");
        }
        // Reopen native SQLite (quick_check and foreign_key_check in open).
        try(AndroidCatalog db=AndroidCatalog.open(root)){
            require(db.entry(entry).page==17&&db.entry(alias).page==3,"Reopen lost page");
            require(engine(root,db,p->{}).audit().values().stream().allMatch(v->v),"Reopen lost bytes");
        }
        return "shared-loss=detected read-only=confirmed wrong-hash=rejected uuid-page=preserved alias=separate cancellation=durable reopened=verified";
    }
    private static String benchmark(Path root,String run)throws Exception{
        // Deliberately raw synthetic payload, not a valid archive or PDF.
        final long length=120L*1024*1024;byte[] block=new byte[MediaLab.BUFFER];
        MessageDigest md=MessageDigest.getInstance("SHA-256");for(long i=0;i<length;i+=block.length)md.update(block);
        String h=hex(md.digest());UUID entry=id(run,"benchmark");
        MediaLab.Source stream=()->new InputStream(){long left=length;public int read(){if(left==0)return -1;left--;return 0;}public int read(byte[] b,int off,int len){if(left==0)return -1;int n=(int)Math.min(left,len);Arrays.fill(b,off,off+n,(byte)0);left-=n;return n;}};
        long started=android.os.SystemClock.elapsedRealtime(),before=android.os.Debug.getPss();
        try(AndroidCatalog db=AndroidCatalog.open(root)){
            MediaLab lab=engine(root,db,p->{});lab.importNew(entry,"cbz",h,length,stream,()->false);
            require(Boolean.TRUE.equals(lab.audit().get(entry)),"Large synthetic source failed");
        }
        return "size="+length+" buffer="+MediaLab.BUFFER+" elapsedMs="+(android.os.SystemClock.elapsedRealtime()-started)+" pssBeforeKiB="+before+" pssAfterKiB="+android.os.Debug.getPss()+" maxHeap="+Runtime.getRuntime().maxMemory();
    }
}
