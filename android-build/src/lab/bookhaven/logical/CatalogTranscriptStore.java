package lab.bookhaven.logical;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import lab.bookhaven.transcript.StreamingPageValidator;
import org.json.*;

/** Candidate derived transcript authority in the existing normalized catalog DB.
 * No DB/file path, source count or owner supplied directly by JS. Caller creates
 * Owner from native vault/PdfRenderer proof and provides the live catalog guard.
 * This class borrows the catalog connection and never closes it.
 */
final class CatalogTranscriptStore {
    static final int CHUNK=11000,MAX_WIRE=16384;
    private static final String K="entry_id=? AND incarnation=? AND source_id=?";
    private static final String[] NONE=new String[0];
    private static final String P="lab_transcript2_";
    private final SQLiteDatabase db;
    private final Guard guard;
    private final long quota;
    interface Guard {void admit(Owner owner)throws IOException;}
    interface Work<T>{T run()throws Exception;}
    static final class Owner {
        final long revision,size;final UUID entry,incarnation,source;final String sha;final int pages;
        final String shadowExport;final boolean shadowReadonly;
        Owner(long revision,UUID entry,UUID incarnation,UUID source,String sha,long size,int pages)throws IOException{
            this(revision,entry,incarnation,source,sha,size,pages,null,false);
        }
        private Owner(long revision,UUID entry,UUID incarnation,UUID source,String sha,long size,int pages,String shadowExport,boolean shadowReadonly)throws IOException{
            if(revision<0||entry==null||incarnation==null||source==null||!isSha(sha)||size<8||size>67108864||pages<1||pages>StreamingPageValidator.MAX_PDF_PAGES)throw new IOException("Transcript source proof");
            if(shadowExport!=null&&!isSha(shadowExport)||shadowExport==null&&shadowReadonly)throw new IOException("Shadow transcript identity");
            this.revision=revision;this.entry=entry;this.incarnation=incarnation;this.source=source;this.sha=sha;this.size=size;this.pages=pages;this.shadowExport=shadowExport;this.shadowReadonly=shadowReadonly;
        }
        Owner shadow(String export,boolean readonly)throws IOException{return new Owner(revision,entry,incarnation,source,sha,size,pages,export,readonly);}
        void writable()throws IOException{if(shadowReadonly)throw new IOException("Read-only shadow proof");
        }
        String[] key(Object... suffix){String[] a=new String[3+suffix.length];a[0]=entry.toString();a[1]=incarnation.toString();a[2]=source.toString();for(int i=0;i<suffix.length;i++)a[3+i]=String.valueOf(suffix[i]);return a;}
        Object[] values(Object... suffix){Object[] a=new Object[3+suffix.length];System.arraycopy(key(),0,a,0,3);System.arraycopy(suffix,0,a,3,suffix.length);return a;}
    }
    static final class Head {
        final int epoch,done,text,ocr,attempted,low,unknown;final long used,chars;final String receipt,language,detected;
        Head(Cursor c){epoch=c.getInt(3);done=c.getInt(4);used=c.getLong(5);text=c.getInt(6);chars=c.getLong(7);ocr=c.getInt(8);attempted=c.getInt(9);low=c.getInt(10);unknown=c.getInt(11);receipt=c.getString(12);language=c.getString(13);detected=c.getString(14);}
    }
    static final class Stage {
        final String token,digest;final long revision,total,received;final int epoch,page,next;
        Stage(Cursor c){token=c.getString(0);revision=c.getLong(1);epoch=c.getInt(2);page=c.getInt(3);total=c.getLong(4);digest=c.getString(5);received=c.getLong(6);next=c.getInt(7);}
    }
    static final class Seal {
        final int page;final long total;final String digest,receipt,prior,kind,language,detected;final Integer confidence;
        final int regions,narrable,length,blocks,annotations,text,ocr,attempted,low,unknown;final long chars,used;
        Seal(int page,Cursor c){this.page=page;total=c.getLong(0);digest=c.getString(1);receipt=c.getString(2);prior=c.getString(3);kind=c.getString(4);confidence=c.isNull(5)?null:c.getInt(5);regions=c.getInt(6);narrable=c.getInt(7);length=c.getInt(8);blocks=c.getInt(9);annotations=c.getInt(10);language=c.getString(11);text=c.getInt(12);chars=c.getLong(13);ocr=c.getInt(14);attempted=c.getInt(15);low=c.getInt(16);unknown=c.getInt(17);used=c.getLong(18);detected=c.getString(19);}
    }
    static final class Begin {
        final String token,receipt;final int next;
        Begin(String token,String receipt,int next){this.token=token;this.receipt=receipt;this.next=next;}
    }
    static final String[] DDL={
      "CREATE TABLE lab_transcript2_quota(singleton INTEGER PRIMARY KEY CHECK(singleton=1),used INTEGER NOT NULL CHECK(used>=0),reserved INTEGER NOT NULL CHECK(reserved>=0))",
      "CREATE TABLE lab_transcript2_heads(entry_id TEXT NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,incarnation TEXT NOT NULL,source_id TEXT NOT NULL REFERENCES media(media_id) ON DELETE RESTRICT,source_hash TEXT NOT NULL CHECK(length(source_hash)=64),source_size INTEGER NOT NULL CHECK(source_size BETWEEN 8 AND 67108864),pages INTEGER NOT NULL CHECK(pages BETWEEN 1 AND 1200),epoch INTEGER NOT NULL DEFAULT 1 CHECK(epoch>=1),done INTEGER NOT NULL DEFAULT 0 CHECK(done BETWEEN 0 AND pages),used INTEGER NOT NULL DEFAULT 0 CHECK(used>=0),text_pages INTEGER NOT NULL DEFAULT 0 CHECK(text_pages BETWEEN 0 AND done),chars INTEGER NOT NULL DEFAULT 0 CHECK(chars>=0),ocr INTEGER NOT NULL DEFAULT 0 CHECK(ocr BETWEEN 0 AND done),attempted INTEGER NOT NULL DEFAULT 0 CHECK(attempted BETWEEN ocr AND done),low INTEGER NOT NULL DEFAULT 0 CHECK(low>=0),unknown INTEGER NOT NULL DEFAULT 0 CHECK(unknown>=0 AND low+unknown<=ocr),receipt TEXT NOT NULL DEFAULT '' CHECK(length(receipt) IN (0,64)),language TEXT NOT NULL DEFAULT '',detected TEXT NOT NULL DEFAULT '',PRIMARY KEY(entry_id,incarnation,source_id))",
      "CREATE TABLE lab_transcript2_stage(entry_id TEXT NOT NULL,incarnation TEXT NOT NULL,source_id TEXT NOT NULL,token TEXT NOT NULL UNIQUE,revision INTEGER NOT NULL CHECK(revision>=0),epoch INTEGER NOT NULL CHECK(epoch>=1),page INTEGER NOT NULL CHECK(page BETWEEN 1 AND 1200),total INTEGER NOT NULL CHECK(total>0),digest TEXT NOT NULL CHECK(length(digest)=64),received INTEGER NOT NULL DEFAULT 0 CHECK(received BETWEEN 0 AND total),next INTEGER NOT NULL DEFAULT 0 CHECK(next>=0),PRIMARY KEY(entry_id,incarnation,source_id),FOREIGN KEY(entry_id,incarnation,source_id) REFERENCES lab_transcript2_heads ON DELETE RESTRICT)",
      "CREATE TABLE lab_transcript2_chunks(entry_id TEXT NOT NULL,incarnation TEXT NOT NULL,source_id TEXT NOT NULL,idx INTEGER NOT NULL CHECK(idx>=0),digest TEXT NOT NULL CHECK(length(digest)=64),data BLOB NOT NULL CHECK(length(data) BETWEEN 1 AND 11000),PRIMARY KEY(entry_id,incarnation,source_id,idx),FOREIGN KEY(entry_id,incarnation,source_id) REFERENCES lab_transcript2_stage ON DELETE CASCADE)",
      "CREATE TABLE lab_transcript2_pages(entry_id TEXT NOT NULL,incarnation TEXT NOT NULL,source_id TEXT NOT NULL,page INTEGER NOT NULL CHECK(page BETWEEN 1 AND 1200),total INTEGER NOT NULL CHECK(total>0),digest TEXT NOT NULL CHECK(length(digest)=64),receipt TEXT NOT NULL CHECK(length(receipt)=64),prior TEXT NOT NULL CHECK(length(prior) IN (0,64)),extraction TEXT NOT NULL CHECK(extraction IN ('native','ocr','empty')),confidence INTEGER CHECK(confidence BETWEEN 0 AND 100),regions INTEGER NOT NULL CHECK(regions BETWEEN 0 AND 2),narrable INTEGER NOT NULL CHECK(narrable IN (0,1)),chars INTEGER NOT NULL CHECK(chars>=0),blocks INTEGER NOT NULL CHECK(blocks>=0),annotations INTEGER NOT NULL CHECK(annotations BETWEEN 0 AND 100),language TEXT NOT NULL,text_total INTEGER NOT NULL CHECK(text_total BETWEEN 0 AND page),char_total INTEGER NOT NULL CHECK(char_total>=0),ocr_total INTEGER NOT NULL CHECK(ocr_total BETWEEN 0 AND page),attempted_total INTEGER NOT NULL CHECK(attempted_total BETWEEN ocr_total AND page),low_total INTEGER NOT NULL CHECK(low_total>=0),unknown_total INTEGER NOT NULL CHECK(unknown_total>=0 AND low_total+unknown_total<=ocr_total),used_total INTEGER NOT NULL CHECK(used_total>=total),detected TEXT NOT NULL,PRIMARY KEY(entry_id,incarnation,source_id,page),FOREIGN KEY(entry_id,incarnation,source_id) REFERENCES lab_transcript2_heads ON DELETE RESTRICT)",
      "CREATE TABLE lab_transcript2_sealed(entry_id TEXT NOT NULL,incarnation TEXT NOT NULL,source_id TEXT NOT NULL,page INTEGER NOT NULL,idx INTEGER NOT NULL CHECK(idx>=0),digest TEXT NOT NULL CHECK(length(digest)=64),data BLOB NOT NULL CHECK(length(data) BETWEEN 1 AND 11000),PRIMARY KEY(entry_id,incarnation,source_id,page,idx),FOREIGN KEY(entry_id,incarnation,source_id,page) REFERENCES lab_transcript2_pages ON DELETE RESTRICT)",
      "CREATE TABLE lab_transcript2_migration(entry_id TEXT NOT NULL,incarnation TEXT NOT NULL,source_id TEXT NOT NULL,page INTEGER NOT NULL,legacy_digest TEXT NOT NULL CHECK(length(legacy_digest)=64),receipt TEXT NOT NULL CHECK(length(receipt)=64),PRIMARY KEY(entry_id,incarnation,source_id,page),FOREIGN KEY(entry_id,incarnation,source_id,page) REFERENCES lab_transcript2_pages ON DELETE RESTRICT)",
      "CREATE TRIGGER lab_transcript2_sequence BEFORE INSERT ON lab_transcript2_pages WHEN NEW.page!=(SELECT done+1 FROM lab_transcript2_heads WHERE entry_id=NEW.entry_id AND incarnation=NEW.incarnation AND source_id=NEW.source_id) BEGIN SELECT RAISE(ABORT,'transcript order'); END",
      "CREATE TRIGGER lab_transcript2_pages_update BEFORE UPDATE ON lab_transcript2_pages BEGIN SELECT RAISE(ABORT,'sealed pages immutable'); END",
      "CREATE TRIGGER lab_transcript2_pages_delete BEFORE DELETE ON lab_transcript2_pages BEGIN SELECT RAISE(ABORT,'sealed pages retained'); END",
      "CREATE TRIGGER lab_transcript2_sealed_update BEFORE UPDATE ON lab_transcript2_sealed BEGIN SELECT RAISE(ABORT,'sealed chunks immutable'); END",
      "CREATE TRIGGER lab_transcript2_sealed_delete BEFORE DELETE ON lab_transcript2_sealed BEGIN SELECT RAISE(ABORT,'sealed chunks retained'); END",
      "CREATE TRIGGER lab_transcript2_migration_update BEFORE UPDATE ON lab_transcript2_migration BEGIN SELECT RAISE(ABORT,'migration immutable'); END",
      "CREATE TRIGGER lab_transcript2_migration_delete BEFORE DELETE ON lab_transcript2_migration BEGIN SELECT RAISE(ABORT,'migration retained'); END"
    };
    CatalogTranscriptStore(SQLiteDatabase db,Guard guard,long quota)throws IOException{
        if(db==null||guard==null||quota<1)throw new IOException("Explicit transcript reservation policy");
        this.db=db;this.guard=guard;this.quota=quota;
        db.beginTransaction();try{
            List<String> expected;
            try(SQLiteDatabase canon=SQLiteDatabase.create(null)){for(String ddl:DDL)canon.execSQL(ddl);expected=manifest(canon);}
            List<String> old=manifest(db);
            if(old.isEmpty()){for(String ddl:DDL)db.execSQL(ddl);db.execSQL("INSERT INTO "+P+"quota VALUES(1,0,0)");}
            if(!expected.equals(manifest(db)))throw new IOException("Transcript schema mismatch");
            long[] q=quota();if(q[0]!=sum("heads","used")||q[1]!=sum("stage","total"))throw new IOException("Transcript quota witness");
            db.setTransactionSuccessful();
        }catch(RuntimeException e){throw new IOException("Transcript schema",e);}finally{db.endTransaction();}
    }
    private static List<String> manifest(SQLiteDatabase db){
        List<String> rows=new ArrayList<>();
        try(Cursor c=db.rawQuery("SELECT type,name,sql FROM sqlite_master WHERE name GLOB 'lab_transcript2_*' ORDER BY type,name",NONE)){
            while(c.moveToNext())rows.add(c.getString(0)+"\n"+c.getString(1)+"\n"+c.getString(2));
        }return rows;
    }
    private long sum(String table,String column){try(Cursor c=db.rawQuery("SELECT COALESCE(sum("+column+"),0) FROM "+P+table,NONE)){if(!c.moveToFirst())throw new IllegalStateException("Missing quota witness");return c.getLong(0);}}
    private long[] quota()throws IOException{try(Cursor c=db.rawQuery("SELECT used,reserved FROM "+P+"quota WHERE singleton=1",NONE)){if(!c.moveToFirst()||c.getLong(0)<0||c.getLong(1)<0)throw new IOException("Missing quota");return new long[]{c.getLong(0),c.getLong(1)};}}
    private <T>T tx(Owner owner,Work<T> work)throws IOException{
        db.beginTransaction();try{guard.admit(owner);T result=work.run();guard.admit(owner);db.setTransactionSuccessful();return result;}
        catch(IOException e){throw e;}catch(Exception e){throw new IOException("Transcript transaction denied",e);}finally{db.endTransaction();}
    }
    private Head head(Owner o)throws IOException{
        try(Cursor c=db.rawQuery("SELECT source_hash,source_size,pages,epoch,done,used,text_pages,chars,ocr,attempted,low,unknown,receipt,language,detected FROM "+P+"heads WHERE "+K,o.key())){
            if(!c.moveToFirst())return null;if(!o.sha.equals(c.getString(0))||o.size!=c.getLong(1)||o.pages!=c.getInt(2))throw new IOException("Transcript proof mismatch");
            Head h=new Head(c);if(!language(h.language)||!language(h.detected)||!h.detected.isEmpty()&&!h.detected.equals(h.language))throw new IOException("Transcript language witness");return h;
        }
    }
    private Head current(Owner o,int epoch)throws IOException{Head h=head(o);if(h==null||h.epoch!=epoch)throw new IOException("Stale transcript epoch");return h;}
    private boolean legacyExists(Owner o){
        try(Cursor c=db.rawQuery("SELECT 1 FROM sqlite_master WHERE type='table' AND name='lab_transcript_pages'",NONE)){if(!c.moveToFirst())return false;}
        try(Cursor c=db.rawQuery("SELECT 1 FROM lab_transcript_pages WHERE "+K+" LIMIT 1",o.key())){return c.moveToFirst();}
    }
    Head open(Owner o,String language)throws IOException{o.writable();
        if(!language(language))throw new IOException("Language");
        return tx(o,()->{Head h=head(o);if(h==null){
            if(legacyExists(o))throw new IOException("Explicit transcript migration required");
            db.execSQL("INSERT INTO "+P+"heads(entry_id,incarnation,source_id,source_hash,source_size,pages,language) VALUES(?,?,?,?,?,?,?)",o.values(o.sha,o.size,o.pages,language));
            h=head(o);
        }else if(!h.language.equals(language))throw new IOException("Transcript language mismatch");return h;});
    }
    private boolean exists(String sql,String... args){
        try(Cursor c=db.rawQuery(sql,args)){return c.moveToFirst();}
    }
    private boolean shadowAuthority(String export,long revision){
        return exists("SELECT 1 FROM authority a JOIN product_migration_journal j ON j.singleton=1 WHERE a.singleton=1 AND a.mode='SHADOW' AND a.revision=? AND a.export_digest=? AND j.export_digest=a.export_digest AND j.phase IN ('COPYING','SEALED')",Long.toString(revision),export);
    }
    private boolean shadowHeadsOwned(){
        return !exists("SELECT 1 FROM lab_transcript2_heads h WHERE NOT EXISTS(SELECT 1 FROM entries e JOIN refs r ON r.entry_id=e.entry_id AND r.slot='source' JOIN media m ON m.media_id=r.media_id WHERE e.entry_id=h.entry_id AND e.incarnation=h.incarnation AND e.phase='LIVE' AND e.format='pdf' AND r.media_id=h.source_id AND m.kind='pdf' AND m.sha256=h.source_hash AND m.size=h.source_size) LIMIT 1");
    }
    private boolean shadowPageCoverage(){
        if(exists("SELECT 1 FROM lab_transcript2_heads h WHERE h.done!=(SELECT count(*) FROM lab_transcript2_pages p WHERE p.entry_id=h.entry_id AND p.incarnation=h.incarnation AND p.source_id=h.source_id) LIMIT 1"))return false;
        if(exists("SELECT 1 FROM lab_transcript2_pages p WHERE NOT EXISTS(SELECT 1 FROM lab_transcript2_heads h WHERE h.entry_id=p.entry_id AND h.incarnation=p.incarnation AND h.source_id=p.source_id AND p.page BETWEEN 1 AND h.done) LIMIT 1"))return false;
        if(exists("SELECT 1 FROM lab_transcript2_pages p WHERE (p.total-1)/11000+1!=(SELECT count(*) FROM lab_transcript2_sealed s WHERE s.entry_id=p.entry_id AND s.incarnation=p.incarnation AND s.source_id=p.source_id AND s.page=p.page) LIMIT 1"))return false;
        return !exists("SELECT 1 FROM lab_transcript2_sealed s WHERE NOT EXISTS(SELECT 1 FROM lab_transcript2_pages p WHERE p.entry_id=s.entry_id AND p.incarnation=s.incarnation AND p.source_id=s.source_id AND p.page=s.page AND s.idx<=(p.total-1)/11000) LIMIT 1");
    }
    /** A journal root over live books is not a proof of global row coverage by
     * itself. Deny orphan/stale heads, surplus chunks, stages or unaccounted
     * legacy transcripts, even with an empty catalog commitment.
     */
    boolean shadowCoverage(String export,long revision)throws IOException{
        if(!isSha(export)||revision<0)return false;
        db.beginTransaction();try{
            if(!shadowAuthority(export,revision)||!shadowHeadsOwned()||!shadowPageCoverage())return false;
            if(exists("SELECT 1 FROM "+P+"stage LIMIT 1")||exists("SELECT 1 FROM "+P+"chunks LIMIT 1")||exists("SELECT 1 FROM "+P+"migration LIMIT 1"))return false;
            if(exists("SELECT 1 FROM sqlite_master WHERE type='table' AND name='lab_transcript_pages'")&&exists("SELECT 1 FROM lab_transcript_pages LIMIT 1"))return false;
            long[] q=quota();boolean exact=q[1]==0&&q[0]==sum("heads","used")&&q[0]==sum("pages","total");
            db.setTransactionSuccessful();return exact;
        }catch(RuntimeException e){throw new IOException("Shadow transcript coverage",e);}finally{db.endTransaction();}
    }
    Head metadata(Owner o)throws IOException{return tx(o,()->head(o));}
    boolean hasIncomplete(Owner o,int epoch)throws IOException{return tx(o,()->{current(o,epoch);return stage(o)!=null;});}
    boolean hasLegacy(Owner o)throws IOException{return tx(o,()->legacyExists(o));}
    private Stage stage(Owner o)throws IOException{try(Cursor c=db.rawQuery("SELECT token,revision,epoch,page,total,digest,received,next FROM "+P+"stage WHERE "+K,o.key())){return c.moveToFirst()?new Stage(c):null;}}
    private Stage stage(Owner o,int epoch,String token)throws IOException{current(o,epoch);Stage s=stage(o);if(s==null||s.revision!=o.revision||s.epoch!=epoch||!s.token.equals(token))throw new IOException("Stale transcript stage");return s;}
    private Seal page(Owner o,int page)throws IOException{
        try(Cursor c=db.rawQuery("SELECT total,digest,receipt,prior,extraction,confidence,regions,narrable,chars,blocks,annotations,language,text_total,char_total,ocr_total,attempted_total,low_total,unknown_total,used_total,detected FROM "+P+"pages WHERE "+K+" AND page=?",o.key(page))){return c.moveToFirst()?new Seal(page,c):null;}
    }
    static boolean isSha(String s){return s!=null&&s.matches("[a-f0-9]{64}");}
    private static boolean language(String s){return s!=null&&(s.isEmpty()||s.matches("(?i)[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}"))&&s.length()<=35;}
    private static MessageDigest sha()throws IOException{try{return MessageDigest.getInstance("SHA-256");}catch(NoSuchAlgorithmException e){throw new IOException(e);}}
    private static String hex(byte[] bytes){StringBuilder b=new StringBuilder();for(byte x:bytes)b.append(String.format(Locale.ROOT,"%02x",x&255));return b.toString();}
    static String digest(byte[] bytes)throws IOException{return hex(sha().digest(bytes));}
    private Begin beginLocked(Owner o,int epoch,int page,long total,String hash)throws Exception{
        Head h=current(o,epoch);Seal old=page(o,page);
        if(old!=null){if(old.total!=total||!old.digest.equals(hash))throw new IOException("Conflicting replay");readLocked(o,epoch,page);return new Begin(null,old.receipt,0);}
        if(page!=h.done+1)throw new IOException("Transcript page order");
        Stage prior=stage(o);if(prior!=null){if(prior.revision!=o.revision||prior.epoch!=epoch||prior.page!=page||prior.total!=total||!prior.digest.equals(hash))throw new IOException("Conflicting stage");return new Begin(prior.token,null,prior.next);}
        long[] q=quota();if(q[0]>quota||q[1]>quota-q[0]||total>quota-q[0]-q[1])throw new IOException("Transcript quota");
        String token=UUID.randomUUID().toString();
        db.execSQL("INSERT INTO "+P+"stage(entry_id,incarnation,source_id,token,revision,epoch,page,total,digest) VALUES(?,?,?,?,?,?,?,?,?)",o.values(token,o.revision,epoch,page,total,hash));
        db.execSQL("UPDATE "+P+"quota SET reserved=reserved+? WHERE singleton=1",new Object[]{total});return new Begin(token,null,0);
    }
    Begin begin(Owner o,int epoch,int page,long total,String hash)throws IOException{o.writable();
        if(page<1||page>o.pages||total<=0||!isSha(hash))throw new IOException("Transcript begin shape");
        return tx(o,()->beginLocked(o,epoch,page,total,hash));
    }
    private int pushLocked(Owner o,int epoch,String token,int index,byte[] data,String hash)throws IOException{
        Stage s=stage(o,epoch,token);
        if(index<s.next){try(Cursor c=db.rawQuery("SELECT digest,data FROM "+P+"chunks WHERE "+K+" AND idx=?",o.key(index))){
            if(!c.moveToFirst()||!hash.equals(c.getString(0))||!Arrays.equals(data,c.getBlob(1)))throw new IOException("Conflicting chunk replay");return s.next;}}
        if(index!=s.next||data.length!=Math.min(CHUNK,s.total-s.received))throw new IOException("Canonical chunk order/length");
        db.execSQL("INSERT INTO "+P+"chunks VALUES(?,?,?,?,?,?)",o.values(index,hash,data));
        db.execSQL("UPDATE "+P+"stage SET next=next+1,received=received+? WHERE "+K,new Object[]{data.length,o.entry.toString(),o.incarnation.toString(),o.source.toString()});
        return index+1;
    }
    int push(Owner o,int epoch,String token,int index,byte[] data,String hash)throws IOException{o.writable();
        if(token==null||token.length()!=36||index<0||data==null||data.length<1||data.length>CHUNK||!digest(data).equals(hash))throw new IOException("Transcript chunk shape");
        return tx(o,()->pushLocked(o,epoch,token,index,data,hash));
    }
    private final class Chunks extends InputStream {
        final Owner o;final boolean sealed;final int page,epoch;final long total;final String expected;final MessageDigest digest;final Guard readGuard;
        long seen;int index,at;byte[] data;boolean verified;
        Chunks(Owner o,boolean sealed,int page,int epoch,long total,String expected)throws IOException{this(o,sealed,page,epoch,total,expected,guard);}
        Chunks(Owner o,boolean sealed,int page,int epoch,long total,String expected,Guard readGuard)throws IOException{this.o=o;this.sealed=sealed;this.page=page;this.epoch=epoch;this.total=total;this.expected=expected;this.readGuard=readGuard;digest=sha();}
        private boolean next()throws IOException{
            readGuard.admit(o);current(o,epoch);
            if(seen==total){if(!verified){if(!expected.equals(hex(digest.digest())))throw new IOException("Transcript full digest");verified=true;}return false;}
            String sql="SELECT digest,data FROM "+P+(sealed?"sealed":"chunks")+" WHERE "+K+(sealed?" AND page=? AND idx=?":" AND idx=?");
            try(Cursor c=db.rawQuery(sql,sealed?o.key(page,index):o.key(index))){
                if(!c.moveToFirst())throw new IOException("Missing transcript chunk");data=c.getBlob(1);
                if(data.length!=Math.min(CHUNK,total-seen)||!CatalogTranscriptStore.digest(data).equals(c.getString(0)))throw new IOException("Transcript chunk integrity");
            }index++;at=0;digest.update(data);seen+=data.length;return true;
        }
        @Override public int read()throws IOException{byte[] b=new byte[1];return read(b,0,1)<0?-1:b[0]&255;}
        @Override public int read(byte[] out,int off,int len)throws IOException{if(out==null||off<0||len<0||off>out.length-len)throw new IndexOutOfBoundsException();if(len==0)return 0;if((data==null||at==data.length)&&!next())return -1;int n=Math.min(len,data.length-at);System.arraycopy(data,at,out,off,n);at+=n;return n;}
    }
    private static String receipt(Owner o,int page,long total,String hash,String prior,long chars,long used,int text,int ocr,int attempted,int low,int unknown,String detected)throws IOException{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        try(DataOutputStream d=new DataOutputStream(bytes)){for(String s:Arrays.asList("catalog-transcript-seal-v2",o.entry.toString(),o.incarnation.toString(),o.source.toString(),o.sha,hash,prior,detected)){byte[] b=s.getBytes(StandardCharsets.UTF_8);d.writeInt(b.length);d.write(b);}d.writeLong(o.size);d.writeInt(o.pages);d.writeInt(page);d.writeLong(total);d.writeLong(chars);d.writeLong(used);d.writeInt(text);d.writeInt(ocr);d.writeInt(attempted);d.writeInt(low);d.writeInt(unknown);}
        return digest(bytes.toByteArray());
    }
    private static final class Totals {
        final int text,ocr,attempted,low,unknown;
        final long chars,used;
        Totals(int t,int o,int a,int l,int u,long c,long b,StreamingPageValidator.Result p,long size){
            boolean recognized="ocr".equals(p.extraction);
            text=t+(p.narrable?1:0);ocr=o+(recognized?1:0);
            attempted=a+("native".equals(p.extraction)?0:1);
            low=l+(recognized&&p.confidence!=null&&p.confidence<75?1:0);
            unknown=u+(recognized&&p.confidence==null?1:0);
            chars=Math.addExact(c,p.length);used=Math.addExact(b,size);
        }
        static Totals after(Head h,StreamingPageValidator.Result p,long size){
            return new Totals(h.text,h.ocr,h.attempted,h.low,h.unknown,h.chars,h.used,p,size);
        }
        static Totals after(Seal h,StreamingPageValidator.Result p,long size){
            return h==null?new Totals(0,0,0,0,0,0,0,p,size):new Totals(h.text,h.ocr,h.attempted,h.low,h.unknown,h.chars,h.used,p,size);
        }
        String receiptFor(Owner o,int page,long total,String hash,String prior,String detected)throws IOException{
            return receipt(o,page,total,hash,prior,chars,used,text,ocr,attempted,low,unknown,detected);
        }
        boolean matches(Seal s){return s.text==text&&s.chars==chars&&s.ocr==ocr&&s.attempted==attempted&&s.low==low&&s.unknown==unknown&&s.used==used;}
        boolean matches(Head h){return h.text==text&&h.chars==chars&&h.ocr==ocr&&h.attempted==attempted&&h.low==low&&h.unknown==unknown&&h.used==used;}
    }
    private void validateReservation(Head h,Stage s)throws IOException{
        if(s.received!=s.total||s.page!=h.done+1)throw new IOException("Incomplete transcript");
        long[] q=quota();if(q[0]>quota||q[1]>quota-q[0]||q[1]<s.total)throw new IOException("Transcript quota changed");
    }
    private StreamingPageValidator.Result parseStaged(Owner o,int epoch,Stage s)throws IOException{
        try(Chunks in=new Chunks(o,false,s.page,epoch,s.total,s.digest)){
            StreamingPageValidator.Result p=StreamingPageValidator.validate(in,s.page);
            if(!in.verified||in.index!=s.next)throw new IOException("Seal integrity");return p;
        }
    }
    private static void checkDetected(Head h,StreamingPageValidator.Result p,String detected)throws IOException{
        if(!h.detected.isEmpty()&&!h.detected.equals(detected)||!detected.isEmpty()&&!detected.equals(p.language))throw new IOException("Detected language drift");
    }
    private void commitSeal(Owner o,Head h,Stage s,StreamingPageValidator.Result p,Totals totals,String detected)throws IOException{
        int text=totals.text,ocr=totals.ocr,attempted=totals.attempted,low=totals.low,unknown=totals.unknown;
        long chars=totals.chars,used=totals.used;
        String receipt=totals.receiptFor(o,s.page,s.total,s.digest,h.receipt,detected);
        db.execSQL("INSERT INTO "+P+"pages VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",o.values(s.page,s.total,s.digest,receipt,h.receipt,p.extraction,p.confidence,p.regions,p.narrable?1:0,p.length,p.blocks,p.annotations,p.language,text,chars,ocr,attempted,low,unknown,used,detected));
        db.execSQL("INSERT INTO "+P+"sealed SELECT entry_id,incarnation,source_id,?,idx,digest,data FROM "+P+"chunks WHERE "+K,new Object[]{s.page,o.entry.toString(),o.incarnation.toString(),o.source.toString()});
        db.execSQL("UPDATE "+P+"heads SET done=?,used=?,text_pages=?,chars=?,ocr=?,attempted=?,low=?,unknown=?,receipt=?,language=?,detected=? WHERE "+K,new Object[]{s.page,used,text,chars,ocr,attempted,low,unknown,receipt,p.language,detected,o.entry.toString(),o.incarnation.toString(),o.source.toString()});
        db.execSQL("UPDATE "+P+"quota SET used=used+?,reserved=reserved-? WHERE singleton=1",new Object[]{s.total,s.total});
        db.execSQL("DELETE FROM "+P+"stage WHERE "+K,o.key());
    }
    private Seal sealLocked(Owner o,int epoch,String token,String detected)throws Exception{
        Head h=current(o,epoch);Stage s=stage(o,epoch,token);
        validateReservation(h,s);
        StreamingPageValidator.Result p=parseStaged(o,epoch,s);
        checkDetected(h,p,detected);
        commitSeal(o,h,s,p,Totals.after(h,p,s.total),detected);
        return page(o,s.page);
    }
    Seal seal(Owner o,int epoch,String token,String detected)throws IOException{o.writable();if(!language(detected))throw new IOException("Detected language");return tx(o,()->sealLocked(o,epoch,token,detected));}
    private StreamingPageValidator.Result parseSealed(Owner o,int epoch,Seal s,Guard reader,Map<String,Integer> offsets)throws IOException{
        try(Chunks in=new Chunks(o,true,s.page,epoch,s.total,s.digest,reader)){
            StreamingPageValidator.Result p=StreamingPageValidator.validate(in,s.page,offsets);
            if(!in.verified)throw new IOException("Read integrity");return p;
        }
    }
    private static void validatePayload(Seal s,StreamingPageValidator.Result p)throws IOException{
        if(!p.extraction.equals(s.kind)||!Objects.equals(p.confidence,s.confidence)||p.regions!=s.regions||(p.narrable?1:0)!=s.narrable||p.length!=s.length||p.blocks!=s.blocks||p.annotations!=s.annotations||!p.language.equals(s.language))throw new IOException("Transcript payload mismatch");
    }
    private static void validateChain(Owner o,Seal s,Seal prev,Totals totals)throws IOException{
        String prior=prev==null?"":prev.receipt;
        if(!s.prior.equals(prior)||!s.receipt.equals(totals.receiptFor(o,s.page,s.total,s.digest,prior,s.detected))||!totals.matches(s))throw new IOException("Transcript witness mismatch");
    }
    private static void validateHead(Head h,Seal s,Totals totals)throws IOException{
        if(s.page==h.done&&(!h.receipt.equals(s.receipt)||!totals.matches(h)||!h.detected.equals(s.detected)||!h.language.equals(s.language)))throw new IOException("Transcript head witness");
    }
    private Seal readLocked(Owner o,int epoch,int number)throws IOException{
        return readLocked(o,epoch,number,guard,Collections.emptyMap());
    }
    private Seal readLocked(Owner o,int epoch,int number,Guard reader,Map<String,Integer> offsets)throws IOException{
        Head h=current(o,epoch);Seal s=page(o,number);
        if(s==null||number>h.done)throw new IOException("Unsealed transcript");
        StreamingPageValidator.Result p=parseSealed(o,epoch,s,reader,offsets);
        Seal prev=number==1?null:page(o,number-1);
        if(number>1&&prev==null)throw new IOException("Missing prior witness");
        Totals totals=Totals.after(prev,p,s.total);
        validatePayload(s,p);validateChain(o,s,prev,totals);validateHead(h,s,totals);
        return s;
    }
    /** Internal restore witness only: old owner admitted by exact retained row/receipt
     * before this call on the serial catalog queue. No old payload leaves the store. */
    boolean matchingHistoricalPages(Owner active,Owner retired,Map<Integer,Map<String,Integer>> pages)throws IOException{
        if(active.entry.equals(retired.entry)||active.revision!=retired.revision||active.shadowExport!=null||retired.shadowExport!=null||!active.sha.equals(retired.sha)||active.size!=retired.size||active.pages!=retired.pages||pages.isEmpty()||pages.size()>131)throw new IOException("Historical transcript owner");
        return tx(active,()->compareHistorical(active,retired,pages));
    }
    private void verifyRetiredSource(Owner o)throws IOException{
        String sql="SELECT 1 FROM entries e JOIN refs r ON r.entry_id=e.entry_id AND r.slot='source' JOIN media m ON m.media_id=r.media_id JOIN removal_receipts rm ON rm.entry_id=e.entry_id AND rm.incarnation=e.incarnation WHERE e.entry_id=? AND e.incarnation=? AND e.phase='RETIRED' AND e.format='pdf' AND m.media_id=? AND m.kind='pdf' AND m.sha256=? AND m.size=?";
        try(Cursor c=db.rawQuery(sql,new String[]{o.entry.toString(),o.incarnation.toString(),o.source.toString(),o.sha,Long.toString(o.size)})){
            if(!c.moveToFirst()||c.moveToNext())throw new IOException("Historical retired source admission");
        }
    }
    private boolean compareHistorical(Owner active,Owner retired,Map<Integer,Map<String,Integer>> pages)throws IOException{
        verifyRetiredSource(retired);
        Head current=head(active),old=head(retired);
        if(current==null||old==null)return false;
        // Private callback bound to this single exact owner and active revision.
        Guard retiredRead=o->{if(o!=retired)throw new IOException("Historical transcript scope");guard.admit(active);};
        for(Map.Entry<Integer,Map<String,Integer>> item:pages.entrySet()){
            int page=item.getKey();
            if(page<1||page>active.pages||page>current.done||page>old.done)return false;
            Seal before=readLocked(retired,old.epoch,page,retiredRead,item.getValue());
            Seal after=readLocked(active,current.epoch,page,guard,item.getValue());
            if(!before.digest.equals(after.digest))return false;
        }
        return true;
    }
    /** Bounded exact manifest of sealed payload digests and the validated required offsets.
     * Computed on the same serial authority queue before the typed CAS, never from the renderer. */
    String preparedManifest(Owner active,Map<Integer,Map<String,Integer>> pages)throws IOException{
        if(pages.isEmpty()||pages.size()>131)throw new IOException("Prepared witness page bound");
        return tx(active,()->{
            Head current=head(active);if(current==null)throw new IOException("Prepared witness head missing");
            JSONArray rows=new JSONArray();
            for(Map.Entry<Integer,Map<String,Integer>> item:pages.entrySet()){
                int page=item.getKey();
                if(page<1||page>active.pages||page>current.done)throw new IOException("Prepared witness page missing");
                Seal seal=readLocked(active,current.epoch,page,guard,item.getValue());
                JSONObject offsets=new JSONObject();
                for(Map.Entry<String,Integer> offset:item.getValue().entrySet())offsets.put(offset.getKey(),offset.getValue());
                rows.put(new JSONArray().put(page).put(seal.digest).put(offsets));
            }
            return digest(ReaderDelta.canonical(rows).getBytes(StandardCharsets.UTF_8));
        });
    }
    boolean proveCurrentOffsets(Owner active,Map<Integer,Map<String,Integer>> pages)throws IOException{
        if(pages.isEmpty()||pages.size()>131)return false;
        return tx(active,()->verifyCurrentOffsets(active,pages));
    }
    private boolean verifyCurrentOffsets(Owner active,Map<Integer,Map<String,Integer>> pages)throws IOException{
        Head current=head(active);if(current==null)return false;
        for(Map.Entry<Integer,Map<String,Integer>> item:pages.entrySet()){
            int page=item.getKey();if(page<1||page>active.pages||page>current.done)return false;
            readLocked(active,current.epoch,page,guard,item.getValue());
        }
        return true;
    }
    Seal read(Owner o,int epoch,int page)throws IOException{if(page<1||page>o.pages)throw new IOException("Source page");return tx(o,()->readLocked(o,epoch,page));}
    byte[] readChunk(Owner o,int epoch,int page,int idx,String receipt)throws IOException{
        if(page<1||page>o.pages||idx<0||!isSha(receipt))throw new IOException("Read chunk shape");
        return tx(o,()->{Head h=current(o,epoch);Seal s=page(o,page);
            if(s==null||page>h.done||!receipt.equals(s.receipt)||(long)idx*CHUNK>=s.total)throw new IOException("Read chunk manifest");
            try(Cursor c=db.rawQuery("SELECT digest,data FROM "+P+"sealed WHERE "+K+" AND page=? AND idx=?",o.key(page,idx))){
                if(!c.moveToFirst())throw new IOException("Missing sealed chunk");byte[] data=c.getBlob(1);
                if(data.length!=Math.min(CHUNK,s.total-(long)idx*CHUNK)||!digest(data).equals(c.getString(0)))throw new IOException("Read chunk integrity");return data;
            }});
    }
    List<Integer> index(Owner o,int epoch,boolean ocr,int after,int limit)throws IOException{
        if(after<0||after>o.pages||limit<1||limit>128)throw new IOException("Index bound");
        return tx(o,()->{Head h=current(o,epoch);List<Integer> rows=new ArrayList<>();
            try(Cursor c=db.rawQuery("SELECT page FROM "+P+"pages WHERE "+K+" AND page>? AND page<=? AND "+(ocr?"extraction='ocr'":"narrable=1")+" ORDER BY page LIMIT ?",o.key(after,h.done,limit))){while(c.moveToNext())rows.add(c.getInt(0));}return rows;});
    }
    private static JSONObject ordered(JSONObject source,String... keys)throws JSONException{
        JSONObject result=new JSONObject();for(String key:keys)result.put(key,source.get(key));return result;
    }
    /** Historical two-page v1 is the only migration admitted. Preserve legacy rows.
     * The old native validator and digest are checked before streaming v2 validation.
     * Any malformed cursor, source proof, quota or parser failure rolls back all rows.
     */
    Head migrateLegacy(Owner o)throws IOException{o.writable();
        if(o.shadowExport!=null||o.pages!=2||o.size>4L*1024*1024)throw new IOException("Legacy transcript profile");
        return tx(o,()->migrateLocked(o));
    }
    private String legacyLanguage(Owner o)throws Exception{
        if(!legacyExists(o))throw new IOException("No legacy transcript");
        try(Cursor first=db.rawQuery("SELECT metadata FROM lab_transcript_pages WHERE "+K+" AND page=1",o.key())){
            if(!first.moveToFirst())throw new IOException("Legacy first page missing");
            String language=new JSONObject(first.getString(0)).getString("language");
            if(!language(language))throw new IOException("Legacy language");return language;
        }
    }
    private void initLegacyHead(Owner o,String language)throws IOException{
        db.execSQL("INSERT INTO "+P+"heads(entry_id,incarnation,source_id,source_hash,source_size,pages,language) VALUES(?,?,?,?,?,?,?)",o.values(o.sha,o.size,o.pages,language));
    }
    private static final class LegacyRow {
        final int page;final JSONObject original,meta;final String digest;
        LegacyRow(Owner o,Cursor c,int expected,JSONObject previous)throws Exception{
            page=c.getInt(0);
            if(page!=expected||page>2||!o.sha.equals(c.getString(1)))throw new IOException("Legacy source page order");
            original=new JSONObject(c.getString(2));meta=new JSONObject(c.getString(3));digest=c.getString(4);
            if(!TranscriptPage.digest(original,meta).equals(digest))throw new IOException("Legacy transcript digest");
            TranscriptPage.document(original,page);TranscriptPage.metadata(meta,original,page,o.size,previous);
        }
        byte[] canonical()throws JSONException{
            JSONObject copy=ordered(original,"version","format","sourcePage","language","extraction","ocrConfidence","ocrRegions","blocks","chapters","length");
            JSONArray blocks=new JSONArray(),chapters=new JSONArray();
            JSONArray originals=original.getJSONArray("blocks"),chapterRows=original.getJSONArray("chapters");
            for(int i=0;i<originals.length();i++)blocks.put(ordered(originals.getJSONObject(i),"id","kind","text","sourcePage","chapter","offset","sourceRef"));
            for(int i=0;i<chapterRows.length();i++)chapters.put(ordered(chapterRows.getJSONObject(i),"id","title"));
            copy.put("blocks",blocks);copy.put("chapters",chapters);
            return copy.toString().getBytes(StandardCharsets.UTF_8);
        }
    }
    private void verifyMigrationReplay(Owner o,Head h,LegacyRow row)throws IOException{
        Seal sealed=readLocked(o,h.epoch,row.page);
        try(Cursor m=db.rawQuery("SELECT legacy_digest,receipt FROM "+P+"migration WHERE "+K+" AND page=?",o.key(row.page))){
            if(!m.moveToFirst()||!row.digest.equals(m.getString(0))||!sealed.receipt.equals(m.getString(1)))throw new IOException("Migration replay conflict");
        }
    }
    private void sealLegacy(Owner o,Head h,LegacyRow row)throws Exception{
        byte[] data=row.canonical();Begin b=beginLocked(o,h.epoch,row.page,data.length,digest(data));
        if(b.token==null||b.next!=0)throw new IOException("Migration stage conflict");
        for(int at=0,index=0;at<data.length;at+=CHUNK,index++){
            byte[] chunk=Arrays.copyOfRange(data,at,Math.min(data.length,at+CHUNK));pushLocked(o,h.epoch,b.token,index,chunk,digest(chunk));
        }
        Seal sealed=sealLocked(o,h.epoch,b.token,row.meta.optString("detectedLanguage",""));
        db.execSQL("INSERT INTO "+P+"migration VALUES(?,?,?,?,?,?)",o.values(row.page,row.digest,sealed.receipt));
    }
    private void checkMigrationCardinality(Owner o,int count)throws IOException{
        if(count==0)throw new IOException("Legacy rows missing");
        try(Cursor m=db.rawQuery("SELECT count(*) FROM "+P+"migration WHERE "+K,o.key())){
            if(!m.moveToFirst()||m.getInt(0)!=count)throw new IOException("Migration cardinality mismatch");
        }
    }
    private Head migrateLocked(Owner o)throws Exception{
        String language=legacyLanguage(o);Head h=head(o);boolean replay=h!=null;
        if(!replay)initLegacyHead(o,language);
        h=head(o);if(stage(o)!=null)throw new IOException("Migration owner state");
        JSONObject previous=null;int expected=1;
        try(Cursor c=db.rawQuery("SELECT page,source_hash,document,metadata,digest FROM lab_transcript_pages WHERE "+K+" ORDER BY page",o.key())){
            while(c.moveToNext()){
                LegacyRow row=new LegacyRow(o,c,expected,previous);
                if(replay)verifyMigrationReplay(o,h,row);else sealLegacy(o,h,row);
                expected++;previous=row.meta;
            }
        }
        checkMigrationCardinality(o,expected-1);return head(o);
    }
    private void clearStage(Owner o,Stage s){if(s==null)return;db.execSQL("DELETE FROM "+P+"stage WHERE "+K,o.key());db.execSQL("UPDATE "+P+"quota SET reserved=reserved-? WHERE singleton=1",new Object[]{s.total});}
    void cancel(Owner o,int epoch,String token)throws IOException{o.writable();tx(o,()->{clearStage(o,stage(o,epoch,token));return null;});}
    int resetIncomplete(Owner o,int epoch)throws IOException{o.writable();return tx(o,()->{Head h=current(o,epoch);Stage old=stage(o);if(old==null)return h.epoch;if(old.epoch!=h.epoch||old.page!=h.done+1||old.revision>o.revision||h.epoch==Integer.MAX_VALUE)throw new IOException("Incomplete stage witness");if(h.done>0)readLocked(o,h.epoch,h.done);clearStage(o,old);db.execSQL("UPDATE "+P+"heads SET epoch=epoch+1 WHERE "+K+" AND epoch=?",o.values(h.epoch));return h.epoch+1;});}
}
