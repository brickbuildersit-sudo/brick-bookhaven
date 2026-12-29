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

public final class TranscriptV2LabActivity extends Activity {
    private static final String PKG="org.brick.bookhaven.transcriptv2lab";
    private static final String TAG="BH_TRANSCRIPT_V2";
    private static final String V1="CREATE TABLE IF NOT EXISTS lab_transcript_pages(entry_id TEXT NOT NULL,incarnation TEXT NOT NULL,source_id TEXT NOT NULL,source_hash TEXT NOT NULL,page INTEGER NOT NULL CHECK(page BETWEEN 1 AND 2),document TEXT NOT NULL,metadata TEXT NOT NULL,digest TEXT NOT NULL,PRIMARY KEY(entry_id,incarnation,source_id,page))";
    private TextView view;private int tests;
    interface Attempt{void run()throws Exception;}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);view=new TextView(this);view.setText("Transcript V2 lab: isolated Prague");setContentView(view);
        if(!PKG.equals(getPackageName())){mark("LAB WRONG PACKAGE");return;}
        new Thread(()->{try{run();}catch(Throwable failure){android.util.Log.e(TAG,"FAIL",failure);mark("TRANSCRIPT_V2_FAIL "+failure.getClass().getSimpleName());}},"transcript-fixture-test").start();
    }
    private void mark(String value){android.util.Log.i(TAG,value);runOnUiThread(()->view.setText(value));}
    private void check(boolean valid,String msg)throws IOException{if(!valid)throw new IOException(msg);tests++;android.util.Log.i(TAG,"PASS "+msg);}
    private void deny(Attempt bad)throws Exception{try{bad.run();}catch(IOException expected){tests++;return;}throw new IOException("Unexpected admission");}
    private File root()throws IOException{
        File root=new File(getNoBackupFilesDir().getCanonicalFile(),"transcript-v2-only");if(!root.isDirectory()&&!root.mkdir())throw new IOException("Fixture root");return root.getCanonicalFile();
    }
    private File fixture(File root,String name,int size,String sha)throws IOException{
        File file=new File(root,name);
        if(!file.exists()){
            File tmp=new File(root,name+".staged");if(tmp.exists())throw new IOException("Unresolved fixture stage");
            try(InputStream input=getAssets().open(name);FileOutputStream output=new FileOutputStream(tmp)){
                byte[] bytes=new byte[32768];int n,total=0;while((n=input.read(bytes))!=-1){if(n==0||(total+=n)>size)throw new IOException("Fixture bound");output.write(bytes,0,n);}if(total!=size)throw new IOException("Fixture size");output.getFD().sync();
            }
            try(InputStream input=new FileInputStream(tmp)){if(!NativePdfProof.hash(input,size).equals(sha))throw new IOException("Fixture pin");}
            if(!tmp.renameTo(file))throw new IOException("Fixture publish");
        }
        return file;
    }
    private String schema()throws IOException{
        try(InputStream input=getAssets().open("normalized-schema.sql");ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buffer=new byte[4096];int n;while((n=input.read(buffer))!=-1){if(n==0||out.size()+n>16384)throw new IOException("Schema asset bound");out.write(buffer,0,n);}return new String(out.toByteArray(),StandardCharsets.UTF_8);
        }
    }
    private UUID id(String text){return UUID.nameUUIDFromBytes(("bookhaven-transcript-v2-lab:"+text).getBytes(StandardCharsets.UTF_8));}
    private Owner proof(File root,File file,String name,int size,String hash)throws IOException{return NativePdfProof.prove(root,file,id(name+"entry"),id(name+"incarnation"),id(name+"source"),size,hash);}
    private JSONObject block(int page,int index,String kind,String body,String heading,int offset)throws JSONException{
        return new JSONObject().put("id","p"+page+"-b"+index).put("kind",kind).put("text",body).put("sourcePage",page).put("chapter",heading==null?JSONObject.NULL:heading).put("offset",offset).put("sourceRef",JSONObject.NULL);
    }
    private String doc(int page,String extraction,Integer confidence,int regions,String... bodies)throws JSONException{
        JSONArray blocks=new JSONArray();int offset=0;
        for(int i=0;i<bodies.length;i++){blocks.put(block(page,i,"paragraph",bodies[i],null,offset));offset+=bodies[i].length()+2;}
        return new JSONObject().put("version",1).put("format","pdf").put("sourcePage",page).put("language","es").put("extraction",extraction).put("ocrConfidence",confidence==null?JSONObject.NULL:confidence).put("ocrRegions",regions).put("blocks",blocks).put("chapters",new JSONArray()).put("length",offset).toString();
    }
    private void run()throws Exception{
        File root=root(),mixedFile=fixture(root,"mixed.pdf",FixtureManifest.MIXED_SIZE,FixtureManifest.MIXED_SHA),legacyFile=fixture(root,"legacy.pdf",FixtureManifest.LEGACY_SIZE,FixtureManifest.LEGACY_SHA);
        Owner mixed=proof(root,mixedFile,"mixed",FixtureManifest.MIXED_SIZE,FixtureManifest.MIXED_SHA);
        Owner legacy=proof(root,legacyFile,"legacy",FixtureManifest.LEGACY_SIZE,FixtureManifest.LEGACY_SHA);
        check(mixed.total==4&&legacy.total==2,"actual PdfRenderer source page counts 4/2");
        deny(()->proof(root,mixedFile,"mixed",FixtureManifest.MIXED_SIZE,(FixtureManifest.MIXED_SHA.startsWith("0")?"1":"0")+FixtureManifest.MIXED_SHA.substring(1)));
        deny(()->proof(root,mixedFile,"mixed",FixtureManifest.MIXED_SIZE-1,FixtureManifest.MIXED_SHA));
        String sql=schema();
        String d1=doc(1,"native",null,0,"Native fixture"),d2=doc(2,"ocr",74,2,"left","right"),d3=doc(3,"empty",null,0),d4=doc(4,"ocr",null,1,"Last fixture");
        try(TranscriptSqlite store=TranscriptSqlite.open(new File(root,"mixed.sqlite"),mixed,sql)){
            TranscriptV2.Cursor state=store.begin(mixed,"es");
            if(state.done==0){
                deny(()->store.commit(mixed,2,d2,"es",""));
                deny(()->store.commit(mixed,1,d1.replace("\"version\":1","\"version\":1,\"version\":1"),"es",""));
                deny(()->store.commit(mixed,1,d1.replace("\"sourcePage\":1","\"sourcePage\":2"),"es",""));
                deny(()->store.commit(mixed,1,d1.replace("\"ocrConfidence\":null","\"ocrConfidence\":90"),"es",""));
                deny(()->store.commit(legacy,1,d1,"es",""));
                TranscriptSqlite.Record first=store.commit(mixed,1,d1,"","");
                check(first.receipt.equals(store.read(mixed,1).receipt)&&store.metadata(mixed).done==1,"native commit 1 durable");
                mark("TRANSCRIPT_V2_PHASE1 "+tests+" checks: force-stop and relaunch");return;
            }
            TranscriptSqlite.Record first=store.read(mixed,1);
            check(first.document.equals(d1)&&first.receipt.equals(store.commit(mixed,1,d1,"","").receipt),"cold page1 exact and duplicate receipt");
            deny(()->store.commit(mixed,1,doc(1,"native",null,0,"different"),"",""));
            deny(()->store.commit(mixed,2,d2,"es","wrong"));
            TranscriptSqlite.Record second=store.commit(mixed,2,d2,"es",first.receipt);
            deny(()->store.commit(mixed,3,d3,"en",second.receipt));
            TranscriptSqlite.Record third=store.commit(mixed,3,d3,"es",second.receipt);
            TranscriptSqlite.Record fourth=store.commit(mixed,4,d4,"es",third.receipt);
            TranscriptV2.Cursor finalState=store.metadata(mixed);
            check(finalState.done==4&&finalState.status==Status.READY&&finalState.textPages==3&&finalState.emptyPages==1&&finalState.ocrPages==2&&finalState.attempted==3&&finalState.lowConfidence==1&&finalState.unknownConfidence==1,"mixed typed counters");
            check(store.read(mixed,2).document.equals(d2)&&store.read(mixed,4).receipt.equals(fourth.receipt),"exact historical page and final receipt");
            check(store.index(mixed,false,1,128).equals(Arrays.asList(1,2,4))&&store.index(mixed,true,1,128).equals(Arrays.asList(2,4))&&store.index(mixed,false,2,1).equals(Collections.singletonList(2)),"bounded indexes");
            deny(()->store.index(mixed,false,1,129));deny(()->store.commit(mixed,5,d4,"es",fourth.receipt));deny(()->store.read(mixed,0));
        }
        migrate(root,legacy,sql,false);migrate(root,legacy,sql,true);
        mark("TRANSCRIPT_V2_PASS "+tests+" checks; synthetic classified documents, no actual OCR");
    }
    private static String sha(String raw)throws Exception{
        StringBuilder out=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8)))out.append(String.format(Locale.ROOT,"%02x",b&255));return out.toString();
    }
    private String legacyMeta(Owner owner,int i,int chars)throws JSONException{
        JSONArray pages=new JSONArray();for(int n=1;n<=i;n++)pages.put(n);
        return new JSONObject().put("schema",2).put("total",2).put("size",owner.size).put("done",i).put("textPages",pages).put("emptyPages",0).put("charCount",chars).put("language","es").put("status",i==2?"ready":"preparing").put("ocrPages",new JSONArray()).put("ocrAttemptedPages",0).put("ocrLowConfidencePages",0).put("error","").toString();
    }
    private List<String> oldRows(File dbFile)throws IOException{
        List<String> rows=new ArrayList<>();
        try(SQLiteDatabase db=SQLiteDatabase.openDatabase(dbFile.getPath(),null,SQLiteDatabase.OPEN_READONLY);
            Cursor c=db.rawQuery("SELECT entry_id,incarnation,source_id,source_hash,page,document,metadata,digest FROM lab_transcript_pages ORDER BY page",null)){
            while(c.moveToNext()){StringBuilder b=new StringBuilder();for(int i=0;i<8;i++)b.append(c.getString(i)).append('\n');rows.add(b.toString());}
        }
        return rows;
    }
    private void migrate(File root,Owner owner,String sql,boolean bad)throws Exception{
        File dbFile=new File(root,bad?"legacy-bad.sqlite":"legacy-good.sqlite");boolean fresh=!dbFile.exists();
        try(SQLiteDatabase db=SQLiteDatabase.openOrCreateDatabase(dbFile,null)){
            db.execSQL(V1);
            if(fresh){
                int cumulative=0;
                for(int i=1;i<=2;i++){
                    String text=i==1?"Legacy one":"Legacy two",document=doc(i,"native",null,0,text);cumulative+=text.length()+2;
                    String metadata=legacyMeta(owner,i,cumulative),digest=bad&&i==2?"0":sha(document+"\n"+metadata);
                    db.execSQL("INSERT INTO lab_transcript_pages VALUES(?,?,?,?,?,?,?,?)",new Object[]{owner.entry.toString(),owner.incarnation.toString(),owner.source.toString(),owner.sha,i,document,metadata,digest});
                }
            }
        }
        List<String> before=oldRows(dbFile);
        try(TranscriptSqlite store=TranscriptSqlite.open(dbFile,owner,sql)){
            if(bad){deny(()->store.migrateLegacy(owner,"es"));check(store.metadata(owner)==null,"legacy bad second row rolls back v2 header and first page");}
            else {
                check(store.migrateLegacy(owner,"es").done==2&&store.read(owner,1).document.equals(doc(1,"native",null,0,"Legacy one")),"actual Android JSON and transactional legacy migration");
                check(store.migrateLegacy(owner,"es").status==Status.READY,"idempotent legacy replay");
            }
        }
        check(before.equals(oldRows(dbFile)),"v1 rows byte-exact retained");
    }
}
