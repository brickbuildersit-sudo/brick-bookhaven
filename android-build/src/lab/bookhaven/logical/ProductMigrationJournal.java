package lab.bookhaven.logical;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.IOException;
import java.util.Objects;
import static lab.bookhaven.logical.LogicalRepository.Mode;

/** Durable migration binding on the SAME native catalog SQLite connection.
 * No browser or native writes are unlocked by this journal alone. */
public final class ProductMigrationJournal {
    private final SQLiteDatabase db;
    ProductMigrationJournal(SQLiteDatabase db) throws IOException {
        this.db=Objects.requireNonNull(db);
        try {
            db.execSQL("CREATE TABLE IF NOT EXISTS product_migration_journal(singleton INTEGER PRIMARY KEY CHECK(singleton=1),browser_digest TEXT NOT NULL CHECK(length(browser_digest)=64),export_digest TEXT NOT NULL CHECK(length(export_digest)=64),expectation_digest TEXT NOT NULL CHECK(length(expectation_digest)=64),phase TEXT NOT NULL CHECK(phase IN ('COPYING','SEALED','ACTIVE')))");
            db.execSQL("CREATE TABLE IF NOT EXISTS product_legacy_inventory(singleton INTEGER PRIMARY KEY CHECK(singleton=1),export_digest TEXT NOT NULL CHECK(length(export_digest)=64),browser_digest TEXT NOT NULL CHECK(length(browser_digest)=64),payload BLOB NOT NULL CHECK(length(payload)>0 AND length(payload)<=4194304))");
        } catch(RuntimeException x){throw new IOException("Migration journal unavailable",x);}
    }
    public static final class Witness {
        public final String browser,export,expectations,phase;
        Witness(String browser,String export,String expectations,String phase)throws IOException {
            this.browser=hash(browser);this.export=hash(export);this.expectations=hash(expectations);
            if(!"COPYING".equals(phase)&&!"SEALED".equals(phase)&&!"ACTIVE".equals(phase))throw new IOException("Migration phase");
            this.phase=phase;
        }
        boolean same(Witness other){return other!=null&&browser.equals(other.browser)&&export.equals(other.export)&&expectations.equals(other.expectations);}
    }
    private static String hash(String input)throws IOException {
        if(input==null||!input.matches("[a-f0-9]{64}"))throw new IOException("Migration witness");return input;
    }
    public Witness read()throws IOException {
        try(Cursor c=db.rawQuery("SELECT browser_digest,export_digest,expectation_digest,phase FROM product_migration_journal WHERE singleton=1",null)){
            return c.moveToFirst()?new Witness(c.getString(0),c.getString(1),c.getString(2),c.getString(3)):null;
        }catch(RuntimeException x){throw new IOException("Migration journal unreadable",x);}
    }
    void begin(String browser,String export,String expected)throws IOException {
        Witness requested=new Witness(browser,export,expected,"COPYING");
        db.beginTransaction();try{Witness old=read();
            if(old==null)db.execSQL("INSERT INTO product_migration_journal VALUES(1,?,?,?,'COPYING')",new Object[]{browser,export,expected});
            else if(!old.same(requested)||!"COPYING".equals(old.phase))throw new IOException("Different migration");
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
    }
    void transition(Witness requested,String before,String after)throws IOException {
        db.beginTransaction();try{Witness old=read();
            if(!requested.same(old)||!before.equals(old.phase))throw new IOException("Migration transition denied");
            // Only explicit forward transitions. No reverse activation/fallback.
            if(!(before.equals("COPYING")&&after.equals("SEALED"))&&!(before.equals("SEALED")&&after.equals("ACTIVE")))throw new IOException("Migration phase transition");
            db.execSQL("UPDATE product_migration_journal SET phase=? WHERE singleton=1",new Object[]{after});
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
    }
    void saveInventory(String export,byte[] payload)throws IOException{
        Witness w=read();if(w==null||!"COPYING".equals(w.phase)||!w.export.equals(export)||!w.browser.equals(CatalogTranscriptStore.digest(payload)))throw new IOException("Legacy inventory witness");
        new ProductLegacyHistory(payload);
        db.beginTransaction();try{
            try(Cursor c=db.rawQuery("SELECT export_digest,browser_digest,payload FROM product_legacy_inventory WHERE singleton=1",null)){
                if(c.moveToFirst()){if(!export.equals(c.getString(0))||!w.browser.equals(c.getString(1))||!java.util.Arrays.equals(payload,c.getBlob(2)))throw new IOException("Different legacy inventory");}
                else db.execSQL("INSERT INTO product_legacy_inventory VALUES(1,?,?,?)",new Object[]{export,w.browser,payload});
            }
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
    }
    ProductLegacyHistory inventory(String export)throws IOException{
        Witness w=read();try(Cursor c=db.rawQuery("SELECT export_digest,browser_digest,payload FROM product_legacy_inventory WHERE singleton=1",null)){
            if(!c.moveToFirst())return null;byte[] payload=c.getBlob(2);
            if(w==null||!export.equals(c.getString(0))||!w.browser.equals(c.getString(1))||!w.browser.equals(CatalogTranscriptStore.digest(payload)))throw new IOException("Legacy inventory damaged");
            return new ProductLegacyHistory(payload);
        }
    }
    /** Crash recovery only; never activates a shadow. */
    public void reconcile(LogicalRepository.State state)throws IOException {
        Witness w=read();if(state.mode==Mode.EMPTY){
            if(w!=null&&!"COPYING".equals(w.phase))throw new IOException("Inconsistent empty authority");return;
        }
        if(w==null||!w.export.equals(state.exportDigest))throw new IOException("Missing migration witness");
        if(state.mode==Mode.ACTIVE){
            if("SEALED".equals(w.phase))transition(w,"SEALED","ACTIVE");
            else if(!"ACTIVE".equals(w.phase))throw new IOException("Unsealed authority");
        }else if("ACTIVE".equals(w.phase))throw new IOException("Authority rollback prohibited");
    }
}
