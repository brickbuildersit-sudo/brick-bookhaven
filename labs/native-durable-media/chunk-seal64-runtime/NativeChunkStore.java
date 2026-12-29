package org.brick.bookhaven.r13;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.util.Base64;
import org.json.JSONObject;
import java.io.*;
import java.security.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import lab.bookhaven.transcript.StreamingPageValidator;

/** Single trusted synthetic owner, bounded chunk journal and atomic logical page seal.
 * No user-facing bridge, no source path request, no whole logical page in RAM.
 */
final class NativeChunkStore implements AutoCloseable {
    static final int WIRE_BYTES=16384,CHUNK_BYTES=11000;
    private static final String[] NONE=new String[0];
    private final SQLiteDatabase db;private final ProductPdfLease owner;private final long quota;
    interface Body<T>{T work()throws Exception;}
    static final class Begin {final String token,receipt;Begin(String token,String receipt){this.token=token;this.receipt=receipt;}}
    static final class Head {final int epoch,done,text,chars,ocr,attempted,low,unknown;final long used;final String receipt;
        Head(Cursor c){epoch=c.getInt(6);done=c.getInt(7);used=c.getLong(8);text=c.getInt(9);chars=c.getInt(10);ocr=c.getInt(11);attempted=c.getInt(12);low=c.getInt(13);unknown=c.getInt(14);receipt=c.getString(15);}}
    static final class Stage{final String token,digest;final int epoch,page,next;final long total,received;
        Stage(Cursor c){token=c.getString(0);epoch=c.getInt(1);page=c.getInt(2);total=c.getLong(3);digest=c.getString(4);received=c.getLong(5);next=c.getInt(6);}}
    static final class Sealed {final int page;final long total;final String digest,receipt;
        Sealed(int page,long total,String digest,String receipt){this.page=page;this.total=total;this.digest=digest;this.receipt=receipt;}}
    private NativeChunkStore(SQLiteDatabase db,ProductPdfLease owner,long quota){this.db=db;this.owner=owner;this.quota=quota;}
    static NativeChunkStore open(File path,ProductPdfLease owner,long quota)throws IOException{
        owner.admit();if(quota<=0)throw new IOException("Explicit quota");
        SQLiteDatabase db=SQLiteDatabase.openOrCreateDatabase(path,null);
        try{
            db.setForeignKeyConstraintsEnabled(true);
            try(Cursor c=db.rawQuery("PRAGMA journal_mode=DELETE",null)){if(!c.moveToFirst()||!"delete".equalsIgnoreCase(c.getString(0)))throw new IOException("Journal mode");}
            db.execSQL("PRAGMA synchronous=FULL");
            try(Cursor c=db.rawQuery("PRAGMA synchronous",null)){if(!c.moveToFirst()||c.getInt(0)!=2)throw new IOException("FULL required");}
            try(Cursor c=db.rawQuery("PRAGMA quick_check",null)){if(!c.moveToFirst()||!"ok".equals(c.getString(0)))throw new IOException("DB integrity");}
            try(Cursor c=db.rawQuery("PRAGMA foreign_key_check",null)){if(c.moveToFirst())throw new IOException("DB foreign keys");}
            NativeChunkStore s=new NativeChunkStore(db,owner,quota);
            s.tx(()->{s.schema();return null;});return s;
        }catch(IOException|RuntimeException failure){db.close();throw new IOException("Chunk DB unavailable",failure);}
    }
    private static List<String> manifest(SQLiteDatabase db){
        List<String> result=new ArrayList<>();
        try(Cursor c=db.rawQuery("SELECT type,name,sql FROM sqlite_master WHERE name GLOB 'logical_*' ORDER BY type,name",null)){
            while(c.moveToNext())result.add(c.getString(0)+"\n"+c.getString(1)+"\n"+c.getString(2));
        }
        return result;
    }
    private void schema()throws IOException{
        String[] ddl={
            "CREATE TABLE IF NOT EXISTS logical_head(slot INTEGER PRIMARY KEY CHECK(slot=1),entry TEXT NOT NULL,inc TEXT NOT NULL,source TEXT NOT NULL,sha TEXT NOT NULL,bytes INTEGER NOT NULL,pages INTEGER NOT NULL,epoch INTEGER NOT NULL DEFAULT 1,done INTEGER NOT NULL DEFAULT 0,used INTEGER NOT NULL DEFAULT 0,text_pages INTEGER NOT NULL DEFAULT 0,chars INTEGER NOT NULL DEFAULT 0,ocr INTEGER NOT NULL DEFAULT 0,attempted INTEGER NOT NULL DEFAULT 0,low INTEGER NOT NULL DEFAULT 0,unknown INTEGER NOT NULL DEFAULT 0,receipt TEXT NOT NULL DEFAULT '')",
            "CREATE TABLE IF NOT EXISTS logical_stage(slot INTEGER PRIMARY KEY CHECK(slot=1) REFERENCES logical_head(slot),token TEXT NOT NULL,epoch INTEGER NOT NULL,page INTEGER NOT NULL,total INTEGER NOT NULL,digest TEXT NOT NULL,received INTEGER NOT NULL DEFAULT 0,next INTEGER NOT NULL DEFAULT 0)",
            "CREATE TABLE IF NOT EXISTS logical_chunks(idx INTEGER PRIMARY KEY,slot INTEGER NOT NULL CHECK(slot=1) REFERENCES logical_stage(slot) ON DELETE CASCADE,digest TEXT NOT NULL,data BLOB NOT NULL CHECK(length(data) BETWEEN 1 AND 11000))",
            "CREATE TABLE IF NOT EXISTS logical_pages(page INTEGER PRIMARY KEY,total INTEGER NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL,prior_receipt TEXT NOT NULL,extraction TEXT NOT NULL,confidence INTEGER,regions INTEGER NOT NULL,narrable INTEGER NOT NULL,chars INTEGER NOT NULL,blocks INTEGER NOT NULL,annotations INTEGER NOT NULL,language TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS logical_sealed_chunks(page INTEGER NOT NULL REFERENCES logical_pages(page),idx INTEGER NOT NULL,digest TEXT NOT NULL,data BLOB NOT NULL CHECK(length(data) BETWEEN 1 AND 11000),PRIMARY KEY(page,idx))",
            "CREATE TRIGGER IF NOT EXISTS logical_page_sequence BEFORE INSERT ON logical_pages WHEN NEW.page!=(SELECT done+1 FROM logical_head WHERE slot=1) OR EXISTS(SELECT 1 FROM logical_pages WHERE page=NEW.page) BEGIN SELECT RAISE(ABORT,'logical page order'); END",
            "CREATE TRIGGER IF NOT EXISTS logical_pages_immutable BEFORE UPDATE ON logical_pages BEGIN SELECT RAISE(ABORT,'immutable sealed page'); END",
            "CREATE TRIGGER IF NOT EXISTS logical_pages_retained BEFORE DELETE ON logical_pages BEGIN SELECT RAISE(ABORT,'sealed page retained'); END",
            "CREATE TRIGGER IF NOT EXISTS logical_chunks_immutable BEFORE UPDATE ON logical_sealed_chunks BEGIN SELECT RAISE(ABORT,'immutable sealed chunk'); END",
            "CREATE TRIGGER IF NOT EXISTS logical_chunks_retained BEFORE DELETE ON logical_sealed_chunks BEGIN SELECT RAISE(ABORT,'sealed chunk retained'); END"
        };
        List<String> expected;
        try(SQLiteDatabase canonical=SQLiteDatabase.create(null)){
            canonical.setForeignKeyConstraintsEnabled(true);for(String sql:ddl)canonical.execSQL(sql);expected=manifest(canonical);
        }
        List<String> existing=manifest(db);
        if(!existing.isEmpty()&&!existing.equals(expected))throw new IOException("Chunk schema mismatch");
        for(String sql:ddl)db.execSQL(sql);
        if(!expected.equals(manifest(db)))throw new IOException("Chunk schema incomplete");
        try(Cursor c=db.rawQuery("SELECT count(*) FROM logical_head",null)){if(!c.moveToFirst())throw new IOException("Header");if(c.getInt(0)==0)db.execSQL("INSERT INTO logical_head(slot,entry,inc,source,sha,bytes,pages) VALUES(1,?,?,?,?,?,?)",new Object[]{owner.entry.toString(),owner.incarnation.toString(),owner.source.toString(),owner.sha,owner.bytes,owner.pages});}
        head();
    }
    private <T>T tx(Body<T> body)throws IOException{
        owner.admit();db.beginTransaction();try{T result=body.work();owner.admit();db.setTransactionSuccessful();return result;}
        catch(IOException e){throw e;}catch(Exception e){throw new IOException("Chunk transaction denied",e);}finally{db.endTransaction();}
    }
    private Head head()throws IOException{
        owner.admit();
        try(Cursor c=db.rawQuery("SELECT entry,inc,source,sha,bytes,pages,epoch,done,used,text_pages,chars,ocr,attempted,low,unknown,receipt FROM logical_head WHERE slot=1",null)){
            if(!c.moveToFirst()||!owner.entry.toString().equals(c.getString(0))||!owner.incarnation.toString().equals(c.getString(1))||!owner.source.toString().equals(c.getString(2))||!owner.sha.equals(c.getString(3))||owner.bytes!=c.getInt(4)||owner.pages!=c.getInt(5))throw new IOException("Source owner mismatch");
            Head h=new Head(c);if(h.epoch<1||h.done<0||h.done>owner.pages||h.used<0||h.text<0||h.text>h.done||h.ocr>h.attempted||h.attempted>h.done||h.low+h.unknown>h.ocr)throw new IOException("Header counters");return h;
        }
    }
    Head metadata()throws IOException{return tx(this::head);}
    private Head current(int epoch)throws IOException{Head h=head();if(h.epoch!=epoch)throw new IOException("Stale epoch");return h;}
    private Stage stage()throws IOException{
        try(Cursor c=db.rawQuery("SELECT token,epoch,page,total,digest,received,next FROM logical_stage WHERE slot=1",null)){
            if(!c.moveToFirst())return null;Stage s=new Stage(c);if(s.total<=0||s.received<0||s.received>s.total||s.next<0)throw new IOException("Stage integrity");return s;
        }
    }
    private Stage stage(int epoch,String token)throws IOException{
        current(epoch);Stage s=stage();if(s==null||s.epoch!=epoch||!s.token.equals(token))throw new IOException("Stale stage");return s;
    }
    private Sealed sealed(int page)throws IOException{
        try(Cursor c=db.rawQuery("SELECT total,digest,receipt FROM logical_pages WHERE page=?",new String[]{String.valueOf(page)})){return c.moveToFirst()?new Sealed(page,c.getLong(0),c.getString(1),c.getString(2)):null;}
    }
    private static MessageDigest digest()throws IOException{try{return MessageDigest.getInstance("SHA-256");}catch(NoSuchAlgorithmException e){throw new IOException(e);}}
    private static String hash(byte[] b)throws IOException{return ProductPdfLease.hex(digest().digest(b));}
    private static boolean isSha(String s){return s!=null&&s.matches("[0-9a-f]{64}");}
    Begin begin(int epoch,int page,long total,String sha)throws IOException{
        if(page<1||page>owner.pages||total<=0||!isSha(sha))throw new IOException("Begin shape");
        return tx(()->{Head h=current(epoch);Sealed old=sealed(page);
            if(old!=null){if(old.total!=total||!old.digest.equals(sha))throw new IOException("Conflicting replay");return new Begin(null,old.receipt);}
            if(page!=h.done+1)throw new IOException("Ordinal");
            Stage existing=stage();if(existing!=null){if(existing.epoch!=epoch||existing.page!=page||existing.total!=total||!existing.digest.equals(sha))throw new IOException("Conflicting stage");return new Begin(existing.token,null);}
            if(h.used>quota||total>quota-h.used)throw new IOException("Quota");String token=UUID.randomUUID().toString();
            db.execSQL("INSERT INTO logical_stage(slot,token,epoch,page,total,digest) VALUES(1,?,?,?,?,?)",new Object[]{token,epoch,page,total,sha});return new Begin(token,null);
        });
    }
    int push(int epoch,String token,int index,byte[] data,String sha)throws IOException{
        if(token==null||token.length()!=36||index<0||data==null||data.length<1||data.length>CHUNK_BYTES||!hash(data).equals(sha))throw new IOException("Chunk shape/digest");
        try{String raw=new JSONObject().put("token",token).put("epoch",epoch).put("index",index).put("sha256",sha).put("bytes",Base64.encodeToString(data,Base64.NO_WRAP)).toString();
            if(raw.getBytes(StandardCharsets.UTF_8).length>WIRE_BYTES)throw new IOException("Actual envelope bound");
        }catch(org.json.JSONException e){throw new IOException(e);}
        return tx(()->{Stage s=stage(epoch,token);
            if(index<s.next){try(Cursor c=db.rawQuery("SELECT digest,data FROM logical_chunks WHERE idx=?",new String[]{String.valueOf(index)})){
                if(!c.moveToFirst()||!sha.equals(c.getString(0))||!Arrays.equals(data,c.getBlob(1)))throw new IOException("Conflicting duplicate");return s.next;}}
            if(index!=s.next||data.length!=Math.min(CHUNK_BYTES,s.total-s.received))throw new IOException("Order/canonical chunk length");
            db.execSQL("INSERT INTO logical_chunks VALUES(?,1,?,?)",new Object[]{index,sha,data});
            db.execSQL("UPDATE logical_stage SET received=received+?,next=next+1 WHERE slot=1",new Object[]{data.length});return index+1;
        });
    }
    /** Indexed, one-chunk-at-a-time streaming reader for parser and digest. */
    private final class Chunks extends InputStream{
        final boolean sealed;final int page,epoch;final long total;final String expected;final MessageDigest all;
        long seen;int index,at;byte[] bytes;boolean verified;
        Chunks(boolean sealed,int page,int epoch,long total,String expected)throws IOException{this.sealed=sealed;this.page=page;this.epoch=epoch;this.total=total;this.expected=expected;all=digest();}
        private boolean next()throws IOException{
            owner.admit();current(epoch);
            if(seen==total){
                if(!verified){if(!expected.equals(ProductPdfLease.hex(all.digest())))throw new IOException("Logical digest");verified=true;}
                return false;
            }
            String sql=sealed?"SELECT digest,data FROM logical_sealed_chunks WHERE page=? AND idx=?":"SELECT digest,data FROM logical_chunks WHERE idx=?";
            String[] args=sealed?new String[]{String.valueOf(page),String.valueOf(index)}:new String[]{String.valueOf(index)};
            try(Cursor c=db.rawQuery(sql,args)){
                if(!c.moveToFirst())throw new IOException("Missing chunk");bytes=c.getBlob(1);if(bytes.length!=Math.min(CHUNK_BYTES,total-seen)||!hash(bytes).equals(c.getString(0)))throw new IOException("Chunk integrity");}
            index++;at=0;all.update(bytes);seen+=bytes.length;return true;
        }
        @Override public int read()throws IOException{byte[] a=new byte[1];int n=read(a,0,1);return n<0?-1:a[0]&255;}
        @Override public int read(byte[] out,int off,int len)throws IOException{
            if(out==null||off<0||len<0||off>out.length-len)throw new IndexOutOfBoundsException();if(len==0)return 0;
            if((bytes==null||at==bytes.length)&&!next())return -1;int n=Math.min(len,bytes.length-at);System.arraycopy(bytes,at,out,off,n);at+=n;return n;
        }
    }
    private String receipt(int page,long total,String digest,String prior)throws Exception{
        ByteArrayOutputStream b=new ByteArrayOutputStream();try(DataOutputStream d=new DataOutputStream(b)){
            for(String s:Arrays.asList("product-logical-page-seal-v1",owner.entry.toString(),owner.incarnation.toString(),owner.source.toString(),owner.sha,digest,prior)){byte[] bytes=s.getBytes(StandardCharsets.UTF_8);d.writeInt(bytes.length);d.write(bytes);}
            d.writeInt(owner.bytes);d.writeInt(owner.pages);d.writeInt(page);d.writeLong(total);
        }return hash(b.toByteArray());
    }
    Sealed seal(int epoch,String token)throws IOException{
        return tx(()->{Head h=current(epoch);Stage s=stage(epoch,token);
            if(s.received!=s.total||s.page!=h.done+1||h.used>quota||s.total>quota-h.used)throw new IOException("Incomplete/quota seal");
            StreamingPageValidator.Result parsed;
            try(Chunks input=new Chunks(false,s.page,epoch,s.total,s.digest)){parsed=StreamingPageValidator.validate(input,s.page);if(!input.verified||input.index!=s.next)throw new IOException("Seal final integrity");}
            String newReceipt=receipt(s.page,s.total,s.digest,h.receipt);
            db.execSQL("INSERT INTO logical_pages VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",new Object[]{s.page,s.total,s.digest,newReceipt,h.receipt,parsed.extraction,parsed.confidence,parsed.regions,parsed.narrable?1:0,parsed.length,parsed.blocks,parsed.annotations,parsed.language});
            db.execSQL("INSERT INTO logical_sealed_chunks SELECT ?,idx,digest,data FROM logical_chunks",new Object[]{s.page});
            int ocr="ocr".equals(parsed.extraction)?1:0;
            db.execSQL("UPDATE logical_head SET done=?,used=used+?,text_pages=text_pages+?,chars=chars+?,ocr=ocr+?,attempted=attempted+?,low=low+?,unknown=unknown+?,receipt=? WHERE slot=1",new Object[]{s.page,s.total,parsed.narrable?1:0,parsed.length,ocr,"native".equals(parsed.extraction)?0:1,ocr==1&&parsed.confidence!=null&&parsed.confidence<75?1:0,ocr==1&&parsed.confidence==null?1:0,newReceipt});
            db.execSQL("DELETE FROM logical_stage WHERE slot=1");
            return new Sealed(s.page,s.total,s.digest,newReceipt);
        });
    }
    Sealed read(int epoch,int page)throws IOException{
        if(page<1||page>owner.pages)throw new IOException("Page bound");
        return tx(()->{Head h=current(epoch);Sealed result=sealed(page);if(result==null||page>h.done)throw new IOException("Unsealed page");
            StreamingPageValidator.Result parsed;
            try(Chunks input=new Chunks(true,page,epoch,result.total,result.digest)){parsed=StreamingPageValidator.validate(input,page);if(!input.verified)throw new IOException("Read final integrity");}
            try(Cursor c=db.rawQuery("SELECT prior_receipt,extraction,confidence,regions,narrable,chars,blocks,annotations,language FROM logical_pages WHERE page=?",new String[]{String.valueOf(page)})){
                if(!c.moveToFirst()||!(page==1?c.getString(0).isEmpty():sealed(page-1)!=null&&sealed(page-1).receipt.equals(c.getString(0)))||!receipt(page,result.total,result.digest,c.getString(0)).equals(result.receipt)||!parsed.extraction.equals(c.getString(1))||!Objects.equals(parsed.confidence,c.isNull(2)?null:c.getInt(2))||parsed.regions!=c.getInt(3)||(parsed.narrable?1:0)!=c.getInt(4)||parsed.length!=c.getInt(5)||parsed.blocks!=c.getInt(6)||parsed.annotations!=c.getInt(7)||!parsed.language.equals(c.getString(8)))throw new IOException("Sealed projection");
            }
            if(page==h.done&&!h.receipt.equals(result.receipt))throw new IOException("Head receipt");return result;
        });
    }
    int nextIndex(int epoch,String token)throws IOException{return tx(()->stage(epoch,token).next);}
    void cancel(int epoch,String token)throws IOException{tx(()->{stage(epoch,token);db.execSQL("DELETE FROM logical_stage WHERE slot=1");return null;});}
    int revoke(int epoch)throws IOException{return tx(()->{current(epoch);if(epoch==Integer.MAX_VALUE)throw new IOException("Epoch bound");db.execSQL("DELETE FROM logical_stage WHERE slot=1");db.execSQL("UPDATE logical_head SET epoch=epoch+1 WHERE slot=1");return epoch+1;});}
    @Override public void close(){db.close();}
}
