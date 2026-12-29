package org.brick.bookhaven.r13;

import android.database.sqlite.SQLiteDatabase;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import lab.bookhaven.transcript.TranscriptV2;
import lab.bookhaven.transcript.LegacyV1;
import static lab.bookhaven.transcript.TranscriptV2.*;

/**
 * Separate native fixture adapter; not connected to the product or any bridge.
 * Caller holds the isolated owner lease; no live production identity admitted.
 * Compact commit stores only typed page; CAS uses predecessor receipt.
 */
final class TranscriptSqlite implements AutoCloseable {
    private static final String HEADS="lab_transcript_v2_heads",PAGES="lab_transcript_v2_pages",KEY="entry_id=? AND incarnation=? AND source_id=?";
    private final SQLiteDatabase db;
    private final Owner proof;
    interface Body<T>{T run()throws IOException;}
    static final class Record {
        final String document,receipt;final int page;
        Record(String document,String receipt,int page){this.document=document;this.receipt=receipt;this.page=page;}
    }
    private TranscriptSqlite(SQLiteDatabase db,Owner proof){this.db=db;this.proof=proof;}
    static TranscriptSqlite open(File path,Owner proof,String schema)throws IOException{
        if(proof==null||path==null||path.exists()&&!path.isFile())throw new IOException("Fixture DB scope");
        SQLiteDatabase db=SQLiteDatabase.openOrCreateDatabase(path,null);
        try{
            db.setForeignKeyConstraintsEnabled(true);
            try(android.database.Cursor c=db.rawQuery("PRAGMA journal_mode=DELETE",null)){if(!c.moveToFirst()||!"delete".equalsIgnoreCase(c.getString(0)))throw new IOException("Journal mode");}
            db.execSQL("PRAGMA synchronous=FULL");
            try(android.database.Cursor c=db.rawQuery("PRAGMA synchronous",null)){if(!c.moveToFirst()||c.getInt(0)!=2)throw new IOException("FULL required");}
            try(android.database.Cursor c=db.rawQuery("PRAGMA quick_check",null)){if(!c.moveToFirst()||!"ok".equals(c.getString(0)))throw new IOException("DB integrity");}
            try(android.database.Cursor c=db.rawQuery("PRAGMA foreign_key_check",null)){if(c.moveToFirst())throw new IOException("DB foreign keys");}
            TranscriptSqlite store=new TranscriptSqlite(db,proof);store.tx(()->{admitSchema(db,schema);return null;});return store;
        }catch(IOException|RuntimeException failure){db.close();throw new IOException("Transcript fixture DB unavailable",failure);}
    }
    private static List<String> statements(String schema)throws IOException{
        if(schema==null||schema.length()>16384)throw new IOException("Schema bound");
        List<String> statements=new ArrayList<>();StringBuilder current=new StringBuilder();boolean trigger=false;
        for(String line:schema.split("\n")){
            String text=line.trim();if(text.isEmpty()||text.startsWith("--"))continue;
            if(current.length()==0)trigger=text.startsWith("CREATE TRIGGER");
            current.append(line).append('\n');
            if(text.endsWith(";")&&(!trigger||text.endsWith("END;"))){
                statements.add(current.toString().trim());current.setLength(0);
            }
        }
        if(current.length()!=0||statements.isEmpty()||statements.size()>32)throw new IOException("Malformed schema statements");
        return statements;
    }
    private static List<String> manifest(SQLiteDatabase db){
        List<String> result=new ArrayList<>();
        try(android.database.Cursor c=db.rawQuery("SELECT type,name,sql FROM sqlite_master WHERE name GLOB 'lab_transcript_v2_*' ORDER BY type,name",null)){
            while(c.moveToNext())result.add(c.getString(0)+"\n"+c.getString(1)+"\n"+c.getString(2));
        }
        return result;
    }
    private static void admitSchema(SQLiteDatabase db,String sql)throws IOException{
        List<String> ddl=statements(sql);List<String> expected;
        try(SQLiteDatabase canonical=SQLiteDatabase.create(null)){
            canonical.setForeignKeyConstraintsEnabled(true);for(String q:ddl)canonical.execSQL(q);expected=manifest(canonical);
        }
        List<String> actual=manifest(db);
        if(!actual.isEmpty()&&!actual.equals(expected))throw new IOException("Transcript schema mismatch");
        for(String q:ddl)db.execSQL(q);
        if(!manifest(db).equals(expected))throw new IOException("Transcript schema incomplete");
    }
    private <T>T tx(Body<T> work)throws IOException{
        db.beginTransaction();try{T result=work.run();db.setTransactionSuccessful();return result;}
        catch(RuntimeException failure){throw new IOException("Transcript store denied",failure);}finally{db.endTransaction();}
    }
    private String[] key(Owner owner)throws IOException{
        if(!proof.same(owner))throw new IOException("Stale transcript authority");
        return new String[]{owner.entry.toString(),owner.incarnation.toString(),owner.source.toString()};
    }
    private String[] args(Owner owner,int n)throws IOException{
        String[] k=key(owner);return new String[]{k[0],k[1],k[2],String.valueOf(n)};
    }
    private void ensureHead(Owner owner,String language)throws IOException{
        String[] k=key(owner);TranscriptV2.Cursor existing=head(owner);
        if(existing!=null)return;
        initial(owner,language);db.execSQL("INSERT INTO "+HEADS+"(entry_id,incarnation,source_id,source_hash,source_bytes,source_pages,language) VALUES(?,?,?,?,?,?,?)",new Object[]{k[0],k[1],k[2],owner.sha,owner.size,owner.total,language});
    }
    private TranscriptV2.Cursor head(Owner owner)throws IOException{
        try(android.database.Cursor c=db.rawQuery("SELECT source_hash,source_bytes,source_pages,done,text_pages,char_count,ocr_pages,ocr_attempted,ocr_low,ocr_unknown,language,detected_language,status FROM "+HEADS+" WHERE "+KEY,key(owner))){
            if(!c.moveToFirst())return null;
            if(!owner.sha.equals(c.getString(0))||owner.size!=c.getInt(1)||owner.total!=c.getInt(2)||c.moveToNext())throw new IOException("Source head mismatch");
            c.moveToFirst();int done=c.getInt(3),text=c.getInt(4);
            return restore(owner,done,text,done-text,c.getInt(5),c.getInt(6),c.getInt(7),c.getInt(8),c.getInt(9),c.getString(10),c.getString(11),Status.valueOf(c.getString(12)));
        }
    }
    public TranscriptV2.Cursor begin(Owner owner,String language)throws IOException{return tx(()->{ensureHead(owner,language);return head(owner);});}
    public TranscriptV2.Cursor metadata(Owner owner)throws IOException{return tx(()->head(owner));}
    private static boolean same(TranscriptV2.Cursor a,TranscriptV2.Cursor b){
        return a!=null&&b!=null&&a.owner.same(b.owner)&&a.done==b.done&&a.textPages==b.textPages&&a.emptyPages==b.emptyPages&&a.chars==b.chars&&a.ocrPages==b.ocrPages&&a.attempted==b.attempted&&a.lowConfidence==b.lowConfidence&&a.unknownConfidence==b.unknownConfidence&&a.language.equals(b.language)&&a.detectedLanguage.equals(b.detectedLanguage)&&a.status==b.status;
    }
    /** Prefix projection used only for historical read/replay, not on normal append. */
    private TranscriptV2.Cursor prefix(Owner owner,int ordinal)throws IOException{
        if(ordinal==0)return initial(owner,""); // previous language not hashed or used for first transition
        try(android.database.Cursor c=db.rawQuery("SELECT COUNT(*),COALESCE(SUM(narrable),0),COALESCE(SUM(chars),0),COALESCE(SUM(extraction='OCR'),0),COALESCE(SUM(extraction!='NATIVE'),0),COALESCE(SUM(CASE WHEN extraction='OCR' AND confidence<75 THEN 1 ELSE 0 END),0),COALESCE(SUM(CASE WHEN extraction='OCR' AND confidence IS NULL THEN 1 ELSE 0 END),0) FROM "+PAGES+" WHERE "+KEY+" AND page<=?",args(owner,ordinal))){
            if(!c.moveToFirst()||c.getInt(0)!=ordinal)throw new IOException("Missing prefix");
            try(android.database.Cursor last=db.rawQuery("SELECT language,detected_language FROM "+PAGES+" WHERE "+KEY+" AND page=?",args(owner,ordinal))){
                if(!last.moveToFirst())throw new IOException("Missing prior page");int text=c.getInt(1);
                return restore(owner,ordinal,text,ordinal-text,c.getInt(2),c.getInt(3),c.getInt(4),c.getInt(5),c.getInt(6),last.getString(0),last.getString(1),ordinal<owner.total?Status.PREPARING:text>0?Status.READY:Status.NO_TEXT);
            }
        }
    }
    private String priorDigest(Owner owner,int ordinal)throws IOException{
        if(ordinal==1)return "";
        try(android.database.Cursor c=db.rawQuery("SELECT receipt FROM "+PAGES+" WHERE "+KEY+" AND page=?",args(owner,ordinal-1))){
            if(!c.moveToFirst())throw new IOException("Missing prior receipt");return c.getString(0);
        }
    }
    /** Compact native method: never accepts cumulative metadata arrays. */
    public Record commit(Owner owner,int ordinal,String document,String detected,String expectedPrevious)throws IOException{
        if(document==null||document.length()>MAX_RECORD_BYTES||detected==null||detected.length()>35)throw new IOException("Input bound");
        return tx(()->commitLocked(owner,ordinal,document,detected,expectedPrevious));
    }
    private Record commitLocked(Owner owner,int ordinal,String document,String detected,String expectedPrevious)throws IOException{
        String[] k=key(owner);TranscriptV2.Cursor current=head(owner);
        if(current==null||ordinal<1||ordinal>owner.total||ordinal>current.done+1)throw new IOException("Source head/ordinal");
        String actualPrior=priorDigest(owner,ordinal);if(!actualPrior.equals(expectedPrevious))throw new IOException("Prior receipt mismatch");
        // Compact fixed-width receipt and owner fields are budgeted conservatively;
        // future bridge must also measure exact UTF8 envelope before parsing.
        int size=document.getBytes(StandardCharsets.UTF_8).length+512;
        Page page=TranscriptJsonAndroid.page(owner,ordinal,document,size);
        TranscriptV2.Cursor prior=ordinal==current.done+1?current:prefix(owner,ordinal-1);
        TranscriptV2.Cursor next=advance(prior,owner,page,detected);String digest=receipt(owner,page,next);
        if(ordinal<=current.done){Record old=readLocked(owner,ordinal);if(!old.receipt.equals(digest)||!old.document.equals(document))throw new IOException("Conflicting replay");return old;}
        db.execSQL("INSERT INTO "+PAGES+" VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",new Object[]{k[0],k[1],k[2],ordinal,page.extraction.name(),page.confidence,page.regions,page.narrable?1:0,page.length,page.language,detected,document,digest});
        if(!same(next,head(owner)))throw new IOException("Cursor projection mismatch");return new Record(document,digest,ordinal);
    }
    public Record read(Owner owner,int ordinal)throws IOException{return tx(()->readLocked(owner,ordinal));}
    private Record readLocked(Owner owner,int ordinal)throws IOException{
        TranscriptV2.Cursor current=head(owner);
        if(current==null||ordinal<1||ordinal>current.done)throw new IOException("Unknown transcript page");
        try(android.database.Cursor c=db.rawQuery("SELECT document,receipt,extraction,confidence,regions,narrable,chars,language,detected_language FROM "+PAGES+" WHERE "+KEY+" AND page=?",args(owner,ordinal))){
            if(!c.moveToFirst())throw new IOException("Missing committed page");
            String document=c.getString(0),digest=c.getString(1),detected=c.getString(8);
            if(document.length()>MAX_RECORD_BYTES)throw new IOException("Stored page bound");
            Page page=TranscriptJsonAndroid.page(owner,ordinal,document,document.getBytes(StandardCharsets.UTF_8).length);
            Integer conf=c.isNull(3)?null:c.getInt(3);
            if(!page.extraction.name().equals(c.getString(2))||!Objects.equals(page.confidence,conf)||page.regions!=c.getInt(4)||(page.narrable?1:0)!=c.getInt(5)||page.length!=c.getInt(6)||!page.language.equals(c.getString(7)))throw new IOException("Page projection integrity");
            TranscriptV2.Cursor next=advance(prefix(owner,ordinal-1),owner,page,detected);
            if(!receipt(owner,page,next).equals(digest)||ordinal==current.done&&!same(next,current))throw new IOException("Transcript receipt integrity");
            return new Record(document,digest,ordinal);
        }
    }
    /** Independent bounded index endpoint: no full-page payload or cumulative request arrays. */
    public List<Integer> index(Owner owner,boolean ocr,int from,int limit)throws IOException{
        if(from<1||from>owner.total||limit<1||limit>128)throw new IOException("Index bound");
        return tx(()->{
            TranscriptV2.Cursor current=head(owner);if(current==null)throw new IOException("Missing head");
            String[] k=key(owner);List<Integer> result=new ArrayList<>();
            try(android.database.Cursor c=db.rawQuery("SELECT page FROM "+PAGES+" WHERE "+KEY+" AND page>=? AND "+(ocr?"extraction='OCR'":"narrable=1")+" ORDER BY page LIMIT ?",new String[]{k[0],k[1],k[2],String.valueOf(from),String.valueOf(limit)})){
                while(c.moveToNext()){int page=c.getInt(0);if(page>current.done)throw new IOException("Index ahead of cursor");result.add(page);}
            }
            return result;
        });
    }
    /** Synthetic exact v1 migration, append-only to v2, whole migration one transaction; v1 retained. */
    public TranscriptV2.Cursor migrateLegacy(Owner owner,String language)throws IOException{
        return tx(()->{
            ensureHead(owner,language);TranscriptV2.Cursor previous=initial(owner,language);
            try(android.database.Cursor old=db.rawQuery("SELECT page,source_hash,document,metadata,digest FROM lab_transcript_pages WHERE "+KEY+" ORDER BY page",key(owner))){
                while(old.moveToNext()){
                    int ordinal=old.getInt(0);String document=old.getString(2);
                    LegacyV1.Verified verified=LegacyV1.validate(owner,previous,ordinal,old.getString(1),document,old.getString(3),old.getString(4),TranscriptJsonAndroid::parse);
                    Record receipt=commitLocked(owner,ordinal,document,verified.cursor.detectedLanguage,priorDigest(owner,ordinal));
                    if(!verified.receipt.equals(receipt.receipt))throw new IOException("Migrated receipt mismatch");previous=verified.cursor;
                }
            }
            if(previous.done==0||!same(previous,head(owner)))throw new IOException("Legacy migration v2 mismatch");return previous;
        });
    }
    @Override public void close(){db.close();}
}
