package org.brick.bookhaven.r13;

import android.app.Activity;
import android.os.Bundle;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.widget.TextView;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import lab.bookhaven.transcript.TranscriptV2;
import static lab.bookhaven.transcript.TranscriptV2.*;

/** Non-production synthetic V3 workload: actual 1200-page source, exact ABBA reads. */
public final class V3RuntimeActivity extends Activity {
    private static final String PKG="org.brick.bookhaven.transcriptv3lab",TAG="BH_TRANSCRIPT_V3";
    private TextView view;private int checks;
    interface Attempt{void run()throws Exception;}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);view=new TextView(this);view.setText("Transcript V3 fixed-size witness laboratory");setContentView(view);
        if(!PKG.equals(getPackageName())){mark("TRANSCRIPT_V3_FAIL package");return;}
        new Thread(()->{try{run();}catch(Throwable failure){android.util.Log.e(TAG,"FAIL",failure);mark("TRANSCRIPT_V3_FAIL "+failure.getClass().getSimpleName());}},"witness-lab-run").start();
    }
    private void mark(String value){android.util.Log.i(TAG,value);runOnUiThread(()->view.setText(value));}
    private void check(boolean cond,String what)throws IOException{if(!cond)throw new IOException(what);checks++;android.util.Log.i(TAG,"PASS "+what);}
    private void deny(Attempt bad)throws Exception{try{bad.run();}catch(IOException expected){checks++;return;}throw new IOException("Unexpected admission");}
    private File root()throws IOException{File f=new File(getNoBackupFilesDir().getCanonicalFile(),"transcript-v3-only");if(!f.isDirectory()&&!f.mkdir())throw new IOException("Private root");return f.getCanonicalFile();}
    private UUID id(String s){return UUID.nameUUIDFromBytes((PKG+":"+s).getBytes(StandardCharsets.UTF_8));}
    private File asset(File root,String name,int size,String sha)throws IOException{
        File f=new File(root,name);
        if(!f.exists()){
            File stage=new File(root,name+".stage");if(stage.exists())throw new IOException("Unresolved stage");
            try(InputStream in=getAssets().open(name);FileOutputStream out=new FileOutputStream(stage)){
                byte[] buf=new byte[32768];int n,total=0;while((n=in.read(buf))!=-1){if(n==0||(total+=n)>size)throw new IOException("Source bound");out.write(buf,0,n);}
                if(total!=size)throw new IOException("Source size");out.getFD().sync();
            }
            try(InputStream in=new FileInputStream(stage)){if(!sha.equals(NativePdfProof.hash(in,size)))throw new IOException("Source sha");}
            if(!stage.renameTo(f))throw new IOException("Source publish");
        }
        return f;
    }
    private String textAsset(String name)throws IOException{
        try(InputStream in=getAssets().open(name);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1){if(n==0||out.size()+n>16384)throw new IOException("SQL bound");out.write(b,0,n);}
            return out.toString("UTF-8");
        }
    }
    private Owner proof(File root,File pdf,String name,int size,String sha,int pages)throws Exception{
        Owner o=NativePdfProof.prove(root,pdf,id(name+"e"),id(name+"i"),id(name+"s"),size,sha);
        check(o.total==pages,"actual PDF source count "+pages);return o;
    }
    private String doc(int p)throws Exception{
        String text="Synthetic page "+p;boolean empty=p%10==0,ocr=p%3==0&&!empty;
        JSONArray blocks=new JSONArray();if(!empty)blocks.put(new JSONObject().put("id","p"+p+"-b0").put("kind","paragraph").put("text",text).put("sourcePage",p).put("chapter",JSONObject.NULL).put("offset",0).put("sourceRef",JSONObject.NULL));
        return new JSONObject().put("version",1).put("format","pdf").put("sourcePage",p).put("language","es").put("extraction",empty?"empty":ocr?"ocr":"native").put("ocrConfidence",ocr?(p%2==0?74:91):JSONObject.NULL).put("ocrRegions",ocr?2:0).put("blocks",blocks).put("chapters",new JSONArray()).put("length",empty?0:text.length()+2).toString();
    }
    private String hex(byte[] b){StringBuilder h=new StringBuilder();for(byte v:b)h.append(String.format(Locale.ROOT,"%02x",v&255));return h.toString();}
    private String snapshot(File path)throws Exception{
        MessageDigest h=MessageDigest.getInstance("SHA-256");
        try(SQLiteDatabase db=SQLiteDatabase.openDatabase(path.getPath(),null,SQLiteDatabase.OPEN_READONLY)){
            for(String query:new String[]{"SELECT * FROM lab_transcript_v2_heads ORDER BY entry_id","SELECT * FROM lab_transcript_v2_pages ORDER BY page"}){
                try(Cursor c=db.rawQuery(query,null)){while(c.moveToNext())for(int i=0;i<c.getColumnCount();i++){
                    String v=c.isNull(i)?"<null>":c.getString(i);byte[] b=v.getBytes(StandardCharsets.UTF_8);
                    h.update(java.nio.ByteBuffer.allocate(4).putInt(b.length).array());h.update(b);
                }}
            }
        }
        return hex(h.digest());
    }
    private String timed(TranscriptSqlite store,Owner owner,String block)throws Exception{
        // Deterministic dispersion covers all ordinals, gcd(37,1200)=1.
        long[] elapsed=new long[owner.total];MessageDigest receipts=MessageDigest.getInstance("SHA-256");
        for(int i=0;i<owner.total;i++){
            int p=1+(i*37)%owner.total;long t=System.nanoTime();TranscriptSqlite.Record r=store.read(owner,p);elapsed[i]=System.nanoTime()-t;
            if(!doc(p).equals(r.document))throw new IOException("Historical document mismatch");
            receipts.update(r.receipt.getBytes(StandardCharsets.US_ASCII));
        }
        Arrays.sort(elapsed);String digest=hex(receipts.digest());
        android.util.Log.i(TAG,"TIMED "+block+" samples="+elapsed.length+" p50ns="+elapsed[(int)Math.ceil(elapsed.length*.5)-1]+" p95ns="+elapsed[(int)Math.ceil(elapsed.length*.95)-1]+" digest="+digest);
        return digest;
    }
    private int witnessCount(File file)throws Exception{
        try(SQLiteDatabase db=SQLiteDatabase.openDatabase(file.getPath(),null,SQLiteDatabase.OPEN_READONLY);
            Cursor c=db.rawQuery("SELECT count(*) FROM lab_transcript_v3_witness",null)){c.moveToFirst();return c.getInt(0);}
    }
    private boolean witnessExists(File file)throws Exception{
        try(SQLiteDatabase db=SQLiteDatabase.openDatabase(file.getPath(),null,SQLiteDatabase.OPEN_READONLY);Cursor c=db.rawQuery("SELECT count(*) FROM sqlite_master WHERE name GLOB 'lab_transcript_v3_*'",null)){c.moveToFirst();return c.getInt(0)>0;}
    }
    private void small(File path,Owner owner,String sql,String witness)throws Exception{
        try(TranscriptSqlite s=TranscriptSqlite.open(path,owner,sql)){
            s.begin(owner,"es");TranscriptSqlite.Record one=s.commit(owner,1,doc(1),"","");
            s.enableWitnesses(owner,sql,witness);TranscriptSqlite.Record two=s.commit(owner,2,doc(2),"es",one.receipt);
            check(s.read(owner,2).receipt.equals(two.receipt)&&s.commit(owner,2,doc(2),"es",one.receipt).receipt.equals(two.receipt),"post-migration atomic append and replay");
            deny(()->s.commit(owner,3,doc(3),"es","wrong"));
        }
        check(witnessCount(path)==2,"witness capture in same SQLite transaction");
    }
    private void corrupt(File path,Owner owner,String sql,String witness)throws Exception{
        try(TranscriptSqlite s=TranscriptSqlite.open(path,owner,sql)){s.begin(owner,"es");s.commit(owner,1,doc(1),"","");}
        // Privileged fixture-only invalid canonical receipt in existing V2 row.
        try(SQLiteDatabase db=SQLiteDatabase.openDatabase(path.getPath(),null,SQLiteDatabase.OPEN_READWRITE)){
            Page p=TranscriptJsonAndroid.page(owner,2,doc(2),doc(2).getBytes(StandardCharsets.UTF_8).length);
            db.execSQL("INSERT INTO lab_transcript_v2_pages VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",new Object[]{owner.entry.toString(),owner.incarnation.toString(),owner.source.toString(),2,p.extraction.name(),p.confidence,p.regions,p.narrable?1:0,p.length,p.language,"es",doc(2),String.join("",Collections.nCopies(64,"f"))});
        }
        String before=snapshot(path);
        try(TranscriptSqlite s=TranscriptSqlite.open(path,owner,sql)){deny(()->s.enableWitnesses(owner,sql,witness));}
        check(!witnessExists(path)&&before.equals(snapshot(path)),"corrupt receipt rolls back witness DDL and partial rows exactly");
    }
    private void run()throws Exception{
        File root=root();String sql=textAsset("normalized-schema.sql"),witness=textAsset("witness-schema.sql");
        File large=asset(root,"large.pdf",FixtureV3.LARGE_BYTES,FixtureV3.LARGE_SHA),small=asset(root,"small.pdf",FixtureV3.SMALL_BYTES,FixtureV3.SMALL_SHA);
        Owner owner=proof(root,large,"large",FixtureV3.LARGE_BYTES,FixtureV3.LARGE_SHA,1200);
        Owner other=proof(root,small,"small",FixtureV3.SMALL_BYTES,FixtureV3.SMALL_SHA,4);
        File db=new File(root,"history.sqlite");boolean migrated=witnessExistsIfFile(db);
        String before=snapshotIfFile(db);
        if(!migrated){
            try(TranscriptSqlite s=TranscriptSqlite.open(db,owner,sql)){
                TranscriptV2.Cursor c=s.begin(owner,"es");String prior=c.done==0?"":s.read(owner,c.done).receipt;
                for(int p=c.done+1;p<=owner.total;p++){prior=s.commit(owner,p,doc(p),p==1?"":"es",prior).receipt;if(p%200==0)android.util.Log.i(TAG,"SEED "+p);}
                check(s.metadata(owner).done==1200,"seed complete 1200 committed pages");
            }
            before=snapshot(db);
            String a,b;
            try(TranscriptSqlite s=TranscriptSqlite.open(db,owner,sql)){
                a=timed(s,owner,"A1");long start=System.nanoTime();s.enableWitnesses(owner,sql,witness);android.util.Log.i(TAG,"MIGRATION_NS "+(System.nanoTime()-start));b=timed(s,owner,"B1");
                check(a.equals(b),"first AB exact digest");check(s.metadata(owner).done==1200,"migration complete");
            }
            check(before.equals(snapshot(db))&&witnessCount(db)==1200,"migration original byte-identical");
            small(new File(root,"append.sqlite"),other,sql,witness);
            Owner bad=proof(root,small,"corrupt",FixtureV3.SMALL_BYTES,FixtureV3.SMALL_SHA,4);
            corrupt(new File(root,"corrupt.sqlite"),bad,sql,witness);
            mark("TRANSCRIPT_V3_PHASE1 "+checks+" checks "+a);return;
        }
        String b,a;
        try(TranscriptSqlite s=TranscriptSqlite.open(db,owner,sql)){long start=System.nanoTime();s.enableWitnesses(owner,sql,witness);android.util.Log.i(TAG,"COLD_VERIFY_NS "+(System.nanoTime()-start));b=timed(s,owner,"B2");}
        try(TranscriptSqlite s=TranscriptSqlite.open(db,owner,sql)){a=timed(s,owner,"A2");}
        check(a.equals(b)&&before.equals(snapshot(db))&&witnessCount(db)==1200,"cold ABBA byte-identical");
        mark("TRANSCRIPT_V3_PASS "+checks+" checks "+a);
    }
    private boolean witnessExistsIfFile(File f)throws Exception{return f.exists()&&witnessExists(f);}
    private String snapshotIfFile(File f)throws Exception{return f.exists()?snapshot(f):"";}
}
