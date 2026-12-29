package lab.bookhaven;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.system.Os;
import android.system.OsConstants;
import android.system.ErrnoException;
import java.io.*;
import java.nio.file.*;
import java.util.*;

/** Not linked into app. Separate no-backup lab root, API26+ adapter. */
public final class AndroidCatalog implements MediaLab.Catalog {
    private final SQLiteDatabase db;private boolean gcEnabled;
    private AndroidCatalog(SQLiteDatabase db) { this.db = db; }
    public static Path labRoot(Context c) {
        return c.getNoBackupFilesDir().toPath().resolve("native-durable-media-lab-v1");
    }
    public static AndroidCatalog open(Path root) throws IOException {
        return open(root,false);
    }
    // New disposable lab only; intentionally reject old schema instead of migrating.
    public static AndroidCatalog open(Path root,boolean derived) throws IOException {return open(root,derived,false);}
    public static AndroidCatalog open(Path root,boolean derived,boolean legacyDerived) throws IOException {return open(root,derived,legacyDerived,false);}
    public static AndroidCatalog open(Path root,boolean derived,boolean legacyDerived,boolean cbrPack) throws IOException {return openProfile(root,derived,legacyDerived,cbrPack,false);}
    public static AndroidCatalog openProduct(Path root)throws IOException{return openProfile(root,true,false,true,true);}
    private static AndroidCatalog openProfile(Path root,boolean derived,boolean legacyDerived,boolean cbrPack,boolean product) throws IOException {
        if(legacyDerived&&cbrPack)throw new IOException("Incompatible profile");
        if((legacyDerived||cbrPack)&&!derived)throw new IOException("Legacy profile requires derived policy");
        int version=product?5:cbrPack?4:legacyDerived?3:derived?2:1;
        return MediaLab.locked(root, () -> {
            Path database = root.resolve("authority.sqlite"), media = root.resolve("media");
            boolean exists=authorityExists(database,media);
            SQLiteDatabase d = SQLiteDatabase.openOrCreateDatabase(database.toFile(), null);
            try {
                configure(d);
                if(!exists)initialize(d,derived,legacyDerived,cbrPack,product,version);
                verify(d,version);
                return new AndroidCatalog(d);
            } catch (IOException | RuntimeException e) { d.close(); throw new IOException("Cannot open lab authority", e); }
        });
    }
    private static void verify(SQLiteDatabase d,int version)throws IOException{
                if (d.getVersion() != version) throw new IOException("Authority schema mismatch");
                try (Cursor c = d.rawQuery("PRAGMA quick_check", null)) { if (!c.moveToFirst() || !"ok".equals(c.getString(0))) throw new IOException("Authority integrity failure"); }
                try (Cursor c = d.rawQuery("PRAGMA foreign_key_check", null)) { if (c.moveToFirst()) throw new IOException("Authority reference failure"); }
    }
    private static String formats(boolean legacyDerived,boolean cbrPack,boolean product){
        if(product)return "'txt','image/png','image/jpeg','application/json','application/x-bh-cbr-pages-v1','application/x-bh-legacy-v2'))";
        if(cbrPack)return "'txt','image/png','image/jpeg','application/json','application/x-bh-cbr-pages-v1'))";
        if(legacyDerived)return "'txt','image/png','image/jpeg','application/json','application/x-bh-legacy'))";
        return "'txt','image/png','image/jpeg','application/json'))";
    }
    private static void initialize(SQLiteDatabase d,boolean derived,boolean legacyDerived,boolean cbrPack,boolean product,int version){
        d.beginTransaction();try{for(String sql:Schema.DDL)d.execSQL(derived?sql.replace("'txt'))",formats(legacyDerived,cbrPack,product)):sql);d.setVersion(version);d.setTransactionSuccessful();}finally{d.endTransaction();}
    }
    private static void configure(SQLiteDatabase d)throws IOException{
                d.setForeignKeyConstraintsEnabled(true);
                try (Cursor ignored = d.rawQuery("PRAGMA journal_mode=DELETE", null)) { if (!ignored.moveToFirst() || !"delete".equalsIgnoreCase(ignored.getString(0))) throw new IOException("Journal mode unavailable"); }
                d.execSQL("PRAGMA synchronous=FULL");
                try (Cursor c = d.rawQuery("PRAGMA synchronous", null)) { if (!c.moveToFirst() || c.getInt(0) != 2) throw new IOException("FULL synchronous unavailable"); }
    }
    private static boolean authorityExists(Path database,Path media)throws IOException{
            // Do not silently bootstrap a catalog after authority loss.
            boolean exists = Files.isRegularFile(database, LinkOption.NOFOLLOW_LINKS);
            if (!exists && Files.exists(database, LinkOption.NOFOLLOW_LINKS))
                throw new IOException("Invalid authority path");
            if (!exists && Files.isDirectory(media, LinkOption.NOFOLLOW_LINKS)) {
                try (DirectoryStream<Path> files = Files.newDirectoryStream(media)) {
                    if (files.iterator().hasNext()) throw new IOException("Missing authority, existing media: read-only");
                }
            }
        return exists;
    }
    private static final String GC_DDL="CREATE TABLE gc_intents(generation TEXT PRIMARY KEY NOT NULL REFERENCES generations(generation) ON DELETE RESTRICT,media_id TEXT NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,removal_op TEXT NOT NULL,owner TEXT NOT NULL,incarnation TEXT NOT NULL,after_revision INTEGER NOT NULL CHECK(after_revision>0),receipt_digest TEXT NOT NULL CHECK(length(receipt_digest)=64),sha256 TEXT NOT NULL CHECK(length(sha256)=64),format TEXT NOT NULL,size INTEGER NOT NULL CHECK(size>0),phase TEXT NOT NULL CHECK(phase IN ('prepared','done')))";
    /** Explicit lab profile, append-only intent proof. Keep generation metadata and tombstone. */
    public void enableGc()throws IOException{
        db.beginTransaction();try{
            String existing=null;try(Cursor c=db.rawQuery("SELECT sql FROM sqlite_master WHERE type='table' AND name='gc_intents'",null)){if(c.moveToFirst())existing=c.getString(0);}
            if(existing==null)db.execSQL(GC_DDL);else if(!GC_DDL.equals(existing))throw new IOException("GC schema mismatch");
            db.setTransactionSuccessful();gcEnabled=true;
        }catch(RuntimeException failure){throw new IOException("GC schema unavailable",failure);}finally{db.endTransaction();}
    }
    @Override public boolean intentionallyCollected(MediaLab.Entry e)throws IOException{
        if(!gcEnabled)return false;
        try(Cursor c=db.rawQuery("SELECT media_id,sha256,format,size,phase FROM gc_intents WHERE generation=?",new String[]{e.generation.toString()})){
            if(!c.moveToFirst())return false;
            if(!e.id.toString().equals(c.getString(0))||!e.hash.equals(c.getString(1))||!e.format.equals(c.getString(2))||e.size!=c.getLong(3))throw new IOException("Collected generation identity mismatch");
            return "done".equals(c.getString(4));
        }catch(RuntimeException failure){throw new IOException("Cannot establish collection proof",failure);}
    }
    private void exactGcGeneration(GcIntent g)throws IOException{
        MediaLab.Entry live=entry(g.media);
        if(live==null||!live.generation.equals(g.generation)||!live.hash.equals(g.hash)||!live.format.equals(g.kind)||live.size!=g.size)throw new IOException("GC generation changed");
        try(Cursor c=db.rawQuery("SELECT count(*) FROM entries WHERE generation=?",new String[]{g.generation.toString()})){if(!c.moveToFirst()||c.getInt(0)!=1)throw new IOException("GC shared vault generation");}
        for(MediaLab.Intent i:pending())if(i.entry.equals(g.media)||g.generation.equals(i.prior)||g.generation.equals(i.generation))throw new IOException("GC pending generation");
    }
    private String gcPhase(GcIntent g)throws IOException{
        try(Cursor c=db.rawQuery("SELECT media_id,removal_op,owner,incarnation,after_revision,receipt_digest,sha256,format,size,phase FROM gc_intents WHERE generation=?",new String[]{g.generation.toString()})){
            if(!c.moveToFirst())return null;
            if(!g.media.toString().equals(c.getString(0))||!g.removal.toString().equals(c.getString(1))||!g.owner.toString().equals(c.getString(2))||!g.incarnation.toString().equals(c.getString(3))||g.after!=c.getLong(4)||!g.receiptDigest.equals(c.getString(5))||!g.hash.equals(c.getString(6))||!g.kind.equals(c.getString(7))||g.size!=c.getLong(8))throw new IOException("GC intent collision");
            return c.getString(9);
        }
    }
    public String prepareGc(GcIntent g,boolean exactFilePresent)throws IOException{
        db.beginTransaction();try{
            exactGcGeneration(g);String phase=gcPhase(g);
            if(phase==null){
                if(!exactFilePresent)throw new IOException("No prior GC intent for missing generation");
                ContentValues v=new ContentValues();v.put("generation",g.generation.toString());v.put("media_id",g.media.toString());v.put("removal_op",g.removal.toString());v.put("owner",g.owner.toString());v.put("incarnation",g.incarnation.toString());v.put("after_revision",g.after);v.put("receipt_digest",g.receiptDigest);v.put("sha256",g.hash);v.put("format",g.kind);v.put("size",g.size);v.put("phase","prepared");
                db.insertOrThrow("gc_intents",null,v);phase="prepared";
            }
            db.setTransactionSuccessful();return phase;
        }catch(RuntimeException failure){throw new IOException("GC intent unavailable",failure);}finally{db.endTransaction();}
    }
    public void completeGc(GcIntent g)throws IOException{
        db.beginTransaction();try{
            exactGcGeneration(g);String phase=gcPhase(g);
            if(!"prepared".equals(phase))throw new IOException("No prepared GC intent");
            ContentValues change=new ContentValues();change.put("phase","done");
            if(db.update("gc_intents",change,"generation=? AND phase='prepared'",new String[]{g.generation.toString()})!=1)throw new IOException("GC CAS");
            db.setTransactionSuccessful();
        }catch(RuntimeException failure){throw new IOException("GC completion unavailable",failure);}finally{db.endTransaction();}
    }
    public static long availableSpace(Path dir) throws IOException {
        try {
            android.os.StatFs stats = new android.os.StatFs(dir.toString());
            long blocks = stats.getAvailableBlocksLong(), blockSize = stats.getBlockSizeLong();
            if (blocks < 0 || blockSize <= 0) throw new IOException("Invalid filesystem capacity");
            return Math.multiplyExact(blocks, blockSize);
        } catch (RuntimeException failure) {
            throw new IOException("Cannot establish available filesystem capacity", failure);
        }
    }
    public static void forceDirectory(Path dir) throws IOException {
        FileDescriptor fd = null;
        try { fd = Os.open(dir.toString(), OsConstants.O_RDONLY | OsConstants.O_NOFOLLOW, 0); if(!OsConstants.S_ISDIR(Os.fstat(fd).st_mode))throw new IOException("Not a directory"); Os.fsync(fd); }
        catch (ErrnoException e) { throw new IOException("Directory sync failed", e); }
        finally { if (fd != null) try { Os.close(fd); } catch (ErrnoException e) { throw new IOException("Directory close failed", e); } }
    }
    private static MediaLab.Entry entryFrom(Cursor c) {
        return new MediaLab.Entry(UUID.fromString(c.getString(0)), UUID.fromString(c.getString(1)), c.getString(2), c.getString(3), c.getLong(4), c.getInt(5));
    }
    @Override public MediaLab.Entry entry(UUID id) {
        try (Cursor c = db.rawQuery(Schema.ENTRY_SELECT + " WHERE e.entry_id=?", new String[]{id.toString()})) {
            return c.moveToFirst() ? entryFrom(c) : null;
        }
    }
    @Override public List<MediaLab.Entry> entries() {
        List<MediaLab.Entry> rows = new ArrayList<>();
        try (Cursor c = db.rawQuery(Schema.ENTRY_SELECT, null)) { while (c.moveToNext()) rows.add(entryFrom(c)); }
        return rows;
    }
    private static MediaLab.Intent intentFrom(Cursor c) {
        return new MediaLab.Intent(UUID.fromString(c.getString(0)), UUID.fromString(c.getString(1)), c.isNull(2)?null:UUID.fromString(c.getString(2)), c.getString(3), c.getString(4), c.getLong(5));
    }
    private static final String INTENT_SELECT = "SELECT generation,entry_id,prior_generation,sha256,format,size FROM intents";
    @Override public List<MediaLab.Intent> pending() {
        List<MediaLab.Intent> rows = new ArrayList<>();
        try (Cursor c = db.rawQuery(INTENT_SELECT+" WHERE phase='prepared'", null)) { while (c.moveToNext()) rows.add(intentFrom(c)); }
        return rows;
    }
    private void checkTarget(MediaLab.Intent i) throws IOException {
        MediaLab.Entry e = entry(i.entry);
        if (i.prior == null) { if (e != null) throw new IOException("Entry already exists"); return; }
        if (e == null || !i.prior.equals(e.generation) || !i.hash.equals(e.hash) || !i.format.equals(e.format) || i.size != e.size)
            throw new IOException("Reimport identity mismatch");
    }
    private static boolean same(MediaLab.Intent a, MediaLab.Intent b) {
        return a != null && a.generation.equals(b.generation) && a.entry.equals(b.entry) && Objects.equals(a.prior,b.prior) && a.hash.equals(b.hash) && a.format.equals(b.format) && a.size == b.size;
    }
    @Override public void reserve(MediaLab.Intent i) throws IOException {
        db.beginTransaction();
        try {
            checkTarget(i);
            ContentValues v = new ContentValues();
            v.put("generation",i.generation.toString()); v.put("entry_id",i.entry.toString());
            if(i.prior==null)v.putNull("prior_generation");else v.put("prior_generation",i.prior.toString());
            v.put("sha256",i.hash);v.put("format",i.format);v.put("size",i.size);v.put("phase","prepared");
            db.insertOrThrow("intents",null,v);db.setTransactionSuccessful();
        } catch (RuntimeException e) { throw new IOException("Reserve transaction failed",e); }
        finally { db.endTransaction(); }
    }
    @Override public void abandon(MediaLab.Intent i) throws IOException {
        db.beginTransaction();
        try {
            MediaLab.Intent row;
            try (Cursor c=db.rawQuery(INTENT_SELECT+" WHERE generation=? AND phase='prepared'",new String[]{i.generation.toString()})) { row=c.moveToFirst()?intentFrom(c):null; }
            if(!same(row,i))throw new IOException("Missing or conflicting durable intent");
            ContentValues cancelled=new ContentValues();cancelled.put("phase","abandoned");
            if(db.update("intents",cancelled,"generation=? AND phase='prepared'",new String[]{i.generation.toString()})!=1)throw new IOException("Intent changed");
            db.setTransactionSuccessful();
        } catch(RuntimeException e){throw new IOException("Cancellation receipt failed",e);}
        finally{db.endTransaction();}
    }
    @Override public void complete(MediaLab.Intent i) throws IOException {
        db.beginTransaction();
        try {
            MediaLab.Intent row;
            try (Cursor c=db.rawQuery(INTENT_SELECT+" WHERE generation=? AND phase='prepared'",new String[]{i.generation.toString()})) { row=c.moveToFirst()?intentFrom(c):null; }
            if(!same(row,i))throw new IOException("Missing or conflicting durable intent");
            checkTarget(i);
            ContentValues g=new ContentValues();g.put("generation",i.generation.toString());g.put("sha256",i.hash);g.put("format",i.format);g.put("size",i.size);
            db.insertOrThrow("generations",null,g);
            ContentValues ref=new ContentValues();ref.put("generation",i.generation.toString());
            if(i.prior==null){ref.put("entry_id",i.entry.toString());db.insertOrThrow("entries",null,ref);}
            else if(db.update("entries",ref,"entry_id=? AND generation=?",new String[]{i.entry.toString(),i.prior.toString()})!=1)throw new IOException("Entry generation changed");
            ContentValues done=new ContentValues();done.put("phase","done");
            if(db.update("intents",done,"generation=? AND phase='prepared'",new String[]{i.generation.toString()})!=1)throw new IOException("Intent changed");
            db.setTransactionSuccessful();
        } catch (RuntimeException e) { throw new IOException("Commit transaction failed",e); }
        finally { db.endTransaction(); }
    }
    @Override public void close() { db.close(); }
}
