package lab.bookhaven.logical;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import org.json.*;
import lab.bookhaven.MediaLab;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Additive lab normalized relational authority. No media bytes stored in SQLite. */
public final class NormalizedStateStore implements ListingStore,RestoreStore,AutoCloseable {
    private final SQLiteDatabase db;
    private final Fault fault;private boolean removalsEnabled,restoresEnabled,comicIndexEnabled,productRecoveryEnabled;
    @FunctionalInterface public interface Fault { void phase(String phase)throws IOException; }
    private NormalizedStateStore(SQLiteDatabase db,Fault fault){this.db=db;this.fault=fault;}
    public static NormalizedStateStore open(Path root,Fault fault)throws IOException{return open(root,fault,false);}
    // Explicit fresh synthetic representation profile; never silently convert v2.
    public static NormalizedStateStore open(Path root,Fault fault,boolean legacyDerived)throws IOException{return open(root,fault,legacyDerived,false);}
    public static NormalizedStateStore open(Path root,Fault fault,boolean legacyDerived,boolean cbrPack)throws IOException{return openProfile(root,fault,legacyDerived,cbrPack,false);}
    public static NormalizedStateStore openProduct(Path root,Fault fault)throws IOException{return openProfile(root,fault,false,true,true);}
    private static NormalizedStateStore openProfile(Path root,Fault fault,boolean legacyDerived,boolean cbrPack,boolean product)throws IOException{
        if(legacyDerived&&cbrPack)throw new IOException("Incompatible profile");
        int version=product?5:cbrPack?4:legacyDerived?3:2;
        return MediaLab.locked(root,()->{
            Path path=root.resolve(product?"logical-normalized-product.sqlite":"logical-normalized-lab.sqlite");
            boolean exists=authorityExists(path,root);
            SQLiteDatabase db=SQLiteDatabase.openOrCreateDatabase(path.toFile(),null);
            try{
                configure(db);
                initialize(db,exists,legacyDerived,cbrPack,product,version);
                if(db.getVersion()!=version)throw new IOException("Schema mismatch");
                try(Cursor c=db.rawQuery("PRAGMA quick_check",null)){if(!c.moveToFirst()||!"ok".equals(c.getString(0)))throw new IOException("SQLite integrity failure");}
                try(Cursor c=db.rawQuery("PRAGMA foreign_key_check",null)){if(c.moveToFirst())throw new IOException("Foreign key failure");}
                NormalizedStateStore store=new NormalizedStateStore(db,fault);store.header();if(product)store.enableProductRecovery();return store;
            }catch(IOException|RuntimeException failure){db.close();throw new IOException("Logical authority unavailable",failure);}
        });
    }
    private static String schemaSql(String sql,boolean legacyDerived,boolean cbrPack,boolean product){return product?NormalizedSchema.product(sql):cbrPack?NormalizedSchema.cbrPack(sql):legacyDerived?NormalizedSchema.legacyDerived(sql):sql;}
    private static void initialize(SQLiteDatabase db,boolean exists,boolean legacyDerived,boolean cbrPack,boolean product,int version){
        if(!exists){db.beginTransaction();try{for(String sql:NormalizedSchema.DDL)db.execSQL(schemaSql(sql,legacyDerived,cbrPack,product));db.execSQL("INSERT INTO authority VALUES(1,0,'EMPTY',NULL)");db.setVersion(1);db.setTransactionSuccessful();}finally{db.endTransaction();}}
        if(db.getVersion()==1&&((!legacyDerived&&!cbrPack)||!exists)){db.beginTransaction();try{db.execSQL(product?NormalizedSchema.productReceipts():cbrPack?NormalizedSchema.cbrReceipts():NormalizedSchema.RECEIPTS);db.setVersion(version);db.setTransactionSuccessful();}finally{db.endTransaction();}}
    }
    private static void configure(SQLiteDatabase db)throws IOException{
                db.setForeignKeyConstraintsEnabled(true);
                try(Cursor c=db.rawQuery("PRAGMA journal_mode=DELETE",null)){if(!c.moveToFirst()||!"delete".equalsIgnoreCase(c.getString(0)))throw new IOException("Journal unsupported");}
                db.execSQL("PRAGMA synchronous=FULL");
                try(Cursor c=db.rawQuery("PRAGMA synchronous",null)){if(!c.moveToFirst()||c.getInt(0)!=2)throw new IOException("FULL unsupported");}
    }
    private static boolean authorityExists(Path path,Path root)throws IOException{
            boolean exists=Files.isRegularFile(path,LinkOption.NOFOLLOW_LINKS);
            if(!exists&&Files.exists(path,LinkOption.NOFOLLOW_LINKS))throw new IOException("Invalid authority path");
            if(!exists&&Files.isDirectory(root.resolve("media"),LinkOption.NOFOLLOW_LINKS))try(DirectoryStream<Path> ds=Files.newDirectoryStream(root.resolve("media"))){if(ds.iterator().hasNext())throw new IOException("Missing logical authority");}
        return exists;
    }
    private static final String PRODUCT_RECOVERY_DDL="CREATE TABLE IF NOT EXISTS product_import_recovery(op_id TEXT PRIMARY KEY,entry_id TEXT NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,incarnation TEXT NOT NULL,before_revision INTEGER NOT NULL,after_revision INTEGER NOT NULL CHECK(after_revision=before_revision+1),digest TEXT NOT NULL CHECK(length(digest)=64),kind TEXT NOT NULL CHECK(kind='abandon-incomplete'))";
    private static final String PREPARED_HISTORY_DDL="CREATE TABLE IF NOT EXISTS product_prepared_history(entry_id TEXT PRIMARY KEY NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,incarnation TEXT NOT NULL,source_id TEXT NOT NULL REFERENCES media(media_id) ON DELETE RESTRICT,source_sha TEXT NOT NULL,source_size INTEGER NOT NULL,op_id TEXT NOT NULL UNIQUE REFERENCES reader_receipts(op_id) ON DELETE RESTRICT,before_revision INTEGER NOT NULL,after_revision INTEGER NOT NULL CHECK(after_revision=before_revision+1),text_digest TEXT NOT NULL CHECK(length(text_digest)=64),manifest TEXT NOT NULL CHECK(length(manifest)=64))";
    private void enableProductRecovery(){db.execSQL(PRODUCT_RECOVERY_DDL);db.execSQL(PREPARED_HISTORY_DDL);productRecoveryEnabled=true;}
    private void writePreparedWitness(ProductPreparedHistory.Witness witness){
        Receipt r=witness.receipt;Ref source=witness.source();ContentValues v=new ContentValues();
        v.put("entry_id",r.entry.toString());v.put("incarnation",r.incarnation.toString());v.put("source_id",source.id.toString());
        v.put("source_sha",source.sha);v.put("source_size",source.size);v.put("op_id",r.op.toString());
        v.put("before_revision",r.before);v.put("after_revision",r.after);v.put("text_digest",witness.text);v.put("manifest",witness.manifest);
        if(db.insertWithOnConflict("product_prepared_history",null,v,SQLiteDatabase.CONFLICT_REPLACE)<0)throw new IllegalStateException("Prepared witness insert");
    }
    String retiredPreparedWitness(State state,Book old)throws IOException{
        try(Cursor c=db.rawQuery("SELECT incarnation,source_id,source_sha,source_size,op_id,before_revision,after_revision,text_digest,manifest FROM product_prepared_history WHERE entry_id=?",key(old.id))){
            if(!c.moveToFirst())return null;
            Ref source=old.refs.get("source");Receipt receipt=receipt(UUID.fromString(c.getString(4)));
            Receipt removal=removalForOwner(old.id,old.incarnation);RestoreRecord restore=restorationForEntry(old.id);
            if(!old.incarnation.toString().equals(c.getString(0))||!source.id.toString().equals(c.getString(1))||
                !source.sha.equals(c.getString(2))||source.size!=c.getLong(3)||!Objects.equals(ProductPreparedHistory.textDigest(old),c.getString(7)))
                throw new IOException("Prepared retired witness identity");
            String manifest=c.getString(8);
            if(!preparedChronology(state,old,receipt,removal,restore,c.getLong(5),c.getLong(6))||!manifest.matches("[0-9a-f]{64}")||c.moveToNext())
                throw new IOException("Prepared retired witness chronology");
            return manifest;
        }catch(RuntimeException failure){throw new IOException("Prepared retired witness unavailable",failure);}
    }
    private static boolean preparedChronology(State state,Book old,Receipt receipt,Receipt removal,RestoreRecord restore,long before,long after){
        return receipt!=null&&"text".equals(receipt.kind)&&old.id.equals(receipt.entry)&&old.incarnation.equals(receipt.incarnation)&&
            receipt.before==before&&receipt.after==after&&restore!=null&&restore.done&&restore.before<=before-2&&removal!=null&&
            removal.before>=after&&removal.after<=state.revision;
    }
    void compareAndSetPrepared(long expected,State next,Receipt receipt,ProductPreparedHistory.Witness witness)throws IOException{
        commit(expected,next,receipt,null,null,null,null,null,Objects.requireNonNull(witness));
    }
    private void guardPrepared(State old,State next,Receipt receipt,ProductPreparedHistory.Witness witness)throws IOException{
        if(!productRecoveryEnabled){if(witness!=null)throw new IOException("Prepared product profile");return;}
        if(witness!=null)witness.check(old,next,receipt);
        for(Book before:old.books.values())if("pdf".equals(before.format))guardPreparedRow(old,next,receipt,witness,before);
    }
    private void guardPreparedRow(State old,State next,Receipt receipt,ProductPreparedHistory.Witness witness,Book before)throws IOException{
        Book after=next.books.get(before.id);if(after==null)after=next.retired.get(before.id);
        if(after==null||before.readerRecord.equals(after.readerRecord)&&before.refs.get("source").equals(after.refs.get("source")))return;
        RestoreRecord restored=restorationForEntry(before.id);if(restored==null)return;
        if(!before.refs.get("source").equals(after.refs.get("source")))throw new IOException("Prepared restored source changed");
        Book ancestor=old.retired.get(restored.oldEntry);
        if(ancestor==null)throw new IOException("Prepared restored ancestor missing");
        boolean changed=!Objects.equals(ProductPreparedHistory.textDigest(before),ProductPreparedHistory.textDigest(after));
        if(changed&&ProductPreparedHistory.textDigest(ancestor)!=null&&!typedPreparedOwner(next,receipt,witness,before))
            throw new IOException("Restored prepared text requires typed witness");
    }
    private static boolean typedPreparedOwner(State next,Receipt receipt,ProductPreparedHistory.Witness witness,Book before){
        return witness!=null&&receipt!=null&&before.id.equals(receipt.entry)&&next.books.containsKey(before.id);
    }
    /** Exact pending owner becomes retained retired evidence. No physical media is deleted. */
    void abandonProductPending(long revision,UUID operation,Book pending)throws IOException{
        if(!productRecoveryEnabled||restore(operation)!=null)throw new IOException("Product recovery profile");
        abandonPending(revision,operation,pending);
    }
    void abandonProductRestore(long revision,UUID operation,Book pending)throws IOException{
        RestoreRecord intent=restore(operation);
        if(!productRecoveryEnabled||intent==null||intent.done||"cbr".equals(intent.kind)||ProductDerivedTxtRestore.KIND.equals(intent.kind))throw new IOException("Typed restore recovery profile");
        abandonPending(revision,operation,pending);
    }
    void abandonDerivedTxtRestore(long revision,UUID operation,Book pending,ProductDerivedTxtRestore.Witness witness)throws IOException{
        RestoreRecord intent=restore(operation);if(!productRecoveryEnabled||intent==null||intent.done||!ProductDerivedTxtRestore.KIND.equals(intent.kind))throw new IOException("Derived TXT recovery profile");
        abandonPending(revision,operation,pending,Objects.requireNonNull(witness));
    }
    private void abandonPending(long revision,UUID operation,Book pending)throws IOException{abandonPending(revision,operation,pending,null);}
    private void abandonPending(long revision,UUID operation,Book pending,ProductDerivedTxtRestore.Witness witness)throws IOException{
        State old=read();Book actual=old.pending.get(operation);
        if(old.mode!=Mode.ACTIVE||old.revision!=revision||old.pending.size()!=1||actual==null||!Codec.digestBooks(Collections.singletonMap(actual.id,actual)).equals(Codec.digestBooks(Collections.singletonMap(pending.id,pending))))throw new IOException("Recovery operation mismatch");
        Map<UUID,Book> remaining=new LinkedHashMap<>(old.pending),retired=new LinkedHashMap<>(old.retired);
        remaining.remove(operation);retired.put(actual.id,actual);
        commit(revision,new State(revision+1,old.mode,old.exportDigest,old.books,remaining,retired),null,null,operation,witness,null,null);
    }
    private void writeAbandon(State old,State next,UUID operation)throws IOException{
        if(!productRecoveryEnabled||abandonedOperation(operation))throw new IOException("Product recovery profile");
        RestoreRecord intent=restore(operation);
        if(intent!=null)verifyPendingRestoreArchive(old,intent);
        Book before=old.pending.get(operation),after=before==null?null:next.retired.get(before.id);
        if(before==null||after==null||!before.incarnation.equals(after.incarnation))throw new IOException("Recovery evidence mismatch");
        String digest=Codec.digestBooks(Collections.singletonMap(before.id,before));
        db.execSQL("INSERT INTO product_import_recovery VALUES(?,?,?,?,?,?,'abandon-incomplete')",new Object[]{operation.toString(),before.id.toString(),before.incarnation.toString(),old.revision,next.revision,digest});
        if(intent!=null)archiveRestore(intent,next.revision);
    }
    /** A pending import abandoned before commit is not a user removal and does not own reader history. */
    interface DerivedArchiveProof{void verify(RestoreRecord record,Book retired,long revision)throws IOException;}
    boolean abandonedImportRetry(Book retired,long revision)throws IOException{return abandonedImportRetry(retired,revision,null);}
    boolean abandonedImportRetry(Book retired,long revision,DerivedArchiveProof proof)throws IOException{
        if(!productRecoveryEnabled||!removalsEnabled)throw new IOException("Recovery receipt profile");
        String digest=Codec.digestBooks(Collections.singletonMap(retired.id,retired));
        String[] owner={retired.id.toString(),retired.incarnation.toString()};
        AbandonEvidence evidence=readAbandonedReceipt(owner,digest,revision);
        if(evidence!=null){
            RestoreRecord archived=verifyArchivedRestore(evidence.op,retired,evidence.after,revision);
            if(archived!=null&&ProductDerivedTxtRestore.KIND.equals(archived.kind)){
                if(proof==null)throw new IOException("Derived TXT archived native proof required");proof.verify(archived,retired,revision);
            }
            try(Cursor removal=db.rawQuery("SELECT 1 FROM removal_receipts WHERE entry_id=? AND incarnation=?",owner)){if(removal.moveToFirst())throw new IOException("Conflicting retirement receipt");}
            return true;
        }
        Receipt removal=removalForOwner(retired.id,retired.incarnation);
        if(removal.after>revision||!digest.equals(removal.digest))throw new IOException("Removal receipt mismatch");
        return false;
    }
    private static final class AbandonEvidence {
        final UUID op;final long after;
        AbandonEvidence(UUID op,long after){this.op=op;this.after=after;}
    }
    private AbandonEvidence readAbandonedReceipt(String[] owner,String digest,long revision)throws IOException{
        try(Cursor c=db.rawQuery("SELECT op_id,before_revision,after_revision,digest,kind FROM product_import_recovery WHERE entry_id=? AND incarnation=?",owner)){
            if(!c.moveToFirst())return null;return validateAbandonedReceipt(c,digest,revision);
        }catch(RuntimeException failure){throw new IOException("Recovery receipt unavailable",failure);}
    }
    private AbandonEvidence validateAbandonedReceipt(Cursor c,String digest,long revision)throws IOException{
        long before=c.getLong(1),after=c.getLong(2);UUID op=UUID.fromString(c.getString(0));
        if(before<0||after!=before+1||after>revision||!digest.equals(c.getString(3))||!"abandon-incomplete".equals(c.getString(4))||c.moveToNext()||receipt(op)!=null||restore(op)!=null)throw new IOException("Abandoned import receipt mismatch");
        return new AbandonEvidence(op,after);
    }
    @Override public boolean abandonedOperation(UUID op)throws IOException{
        if(!productRecoveryEnabled)return false;
        try(Cursor c=db.rawQuery("SELECT 1 FROM product_import_recovery WHERE op_id=?",key(op))){return c.moveToFirst();}
        catch(RuntimeException failure){throw new IOException("Abandoned operation unavailable",failure);}
    }
    // LAB profile only; bounded per-page semantic text, not original media bytes.
    static final String REMOVAL_DDL="CREATE TABLE removal_receipts(op_id TEXT PRIMARY KEY NOT NULL,entry_id TEXT NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,incarnation TEXT NOT NULL,before_revision INTEGER NOT NULL CHECK(before_revision>=0),after_revision INTEGER NOT NULL CHECK(after_revision=before_revision+1),digest TEXT NOT NULL CHECK(length(digest)=64),kind TEXT NOT NULL CHECK(kind='remove'))";
    /** Additive explicit laboratory profile. Existing reader receipts/schema and all rows remain unchanged. */
    public void enableRemovals()throws IOException{
        db.beginTransaction();try{
            String existing=null;try(Cursor c=db.rawQuery("SELECT sql FROM sqlite_master WHERE type='table' AND name='removal_receipts'",null)){if(c.moveToFirst())existing=c.getString(0);}
            if(existing==null)db.execSQL(REMOVAL_DDL);else if(!REMOVAL_DDL.equals(existing))throw new IOException("Removal receipt schema mismatch");
            db.setTransactionSuccessful();removalsEnabled=true;
        }catch(RuntimeException failure){throw new IOException("Removal receipt schema",failure);}finally{db.endTransaction();}
    }
    static final String RESTORE_DDL="CREATE TABLE restore_intents(op_id TEXT PRIMARY KEY NOT NULL,removal_op TEXT NOT NULL UNIQUE REFERENCES removal_receipts(op_id) ON DELETE RESTRICT,old_entry TEXT NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,old_incarnation TEXT NOT NULL,new_entry TEXT NOT NULL UNIQUE REFERENCES entries(entry_id) ON DELETE RESTRICT,new_incarnation TEXT NOT NULL UNIQUE,media_id TEXT NOT NULL REFERENCES media(media_id) ON DELETE RESTRICT,before_revision INTEGER NOT NULL CHECK(before_revision>=0),sha256 TEXT NOT NULL CHECK(length(sha256)=64),format TEXT NOT NULL,size INTEGER NOT NULL CHECK(size>0),phase TEXT NOT NULL CHECK(phase IN ('pending','done')))";
    private static final String RESTORE_ARCHIVE_DDL="CREATE TABLE product_restore_abandonments(op_id TEXT PRIMARY KEY NOT NULL REFERENCES product_import_recovery(op_id) ON DELETE RESTRICT,removal_op TEXT NOT NULL REFERENCES removal_receipts(op_id) ON DELETE RESTRICT,old_entry TEXT NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,old_incarnation TEXT NOT NULL,new_entry TEXT NOT NULL UNIQUE REFERENCES entries(entry_id) ON DELETE RESTRICT,new_incarnation TEXT NOT NULL UNIQUE,media_id TEXT NOT NULL UNIQUE REFERENCES media(media_id) ON DELETE RESTRICT,before_revision INTEGER NOT NULL CHECK(before_revision>=0),sha256 TEXT NOT NULL CHECK(length(sha256)=64),format TEXT NOT NULL,size INTEGER NOT NULL CHECK(size>0),phase TEXT NOT NULL CHECK(phase='abandoned'),abandoned_revision INTEGER NOT NULL CHECK(abandoned_revision=before_revision+2))";
    private void ensureRestoreArchive()throws IOException{
        String existing=null;try(Cursor c=db.rawQuery("SELECT sql FROM sqlite_master WHERE type='table' AND name='product_restore_abandonments'",null)){if(c.moveToFirst())existing=c.getString(0);}
        if(existing==null)db.execSQL(RESTORE_ARCHIVE_DDL);else if(!RESTORE_ARCHIVE_DDL.equals(existing))throw new IOException("Restore archive schema mismatch");
    }
    public void enableRestores()throws IOException{
        if(!removalsEnabled)throw new IOException("Restore requires removal receipts");
        db.beginTransaction();try{
            String existing=null;try(Cursor c=db.rawQuery("SELECT sql FROM sqlite_master WHERE type='table' AND name='restore_intents'",null)){if(c.moveToFirst())existing=c.getString(0);}
            if(existing==null)db.execSQL(RESTORE_DDL);else if(!RESTORE_DDL.equals(existing))throw new IOException("Restore schema mismatch");
            if(productRecoveryEnabled)ensureRestoreArchive();
            db.setTransactionSuccessful();restoresEnabled=true;
        }catch(RuntimeException failure){throw new IOException("Restore schema",failure);}finally{db.endTransaction();}
    }
    private RestoreRecord readRestore(String where,String[] args)throws IOException{return readRestoreFrom("restore_intents",where,args);}
    private RestoreRecord readArchivedRestore(UUID op)throws IOException{
        if(!productRecoveryEnabled||!restoresEnabled)return null;
        return readRestoreFrom("product_restore_abandonments","op_id=?",key(op));
    }
    private RestoreRecord readRestoreFrom(String table,String where,String[] args)throws IOException{
        if(!restoresEnabled)return null;
        try(Cursor c=db.rawQuery("SELECT op_id,removal_op,old_entry,old_incarnation,new_entry,new_incarnation,media_id,before_revision,sha256,format,size,phase FROM "+table+" WHERE "+where,args)){
            if(!c.moveToFirst())return null;RestoreRecord r=new RestoreRecord(UUID.fromString(c.getString(0)),UUID.fromString(c.getString(1)),UUID.fromString(c.getString(2)),UUID.fromString(c.getString(3)),UUID.fromString(c.getString(4)),UUID.fromString(c.getString(5)),UUID.fromString(c.getString(6)),c.getLong(7),c.getString(8),c.getString(9),c.getLong(10),"done".equals(c.getString(11)));
            if(c.moveToNext())throw new IOException("Ambiguous restoration");return r;
        }catch(RuntimeException failure){throw new IOException("Restore read unavailable",failure);}
    }
    @Override public RestoreRecord restore(UUID op)throws IOException{return readRestore("op_id=?",key(op));}
    @Override public RestoreRecord restorationForRemoval(UUID op)throws IOException{return readRestore("removal_op=?",key(op));}
    RestoreRecord restorationForEntry(UUID entry)throws IOException{return readRestore("new_entry=?",key(entry));}
    @Override public RestoreRecord pendingRestore()throws IOException{return readRestore("phase='pending'",null);}
    private static void validateRestoreRow(RestoreRecord r,State next)throws IOException{
        Book b=r.done?next.books.get(r.newEntry):next.pending.get(r.op);Ref ref=b==null?null:b.refs.get("source");
        if(b==null||!b.id.equals(r.newEntry)||!b.incarnation.equals(r.newIncarnation)||ref==null||!ref.id.equals(r.media)||!ref.sha.equals(r.sha)||!ref.kind.equals(r.kind)||ref.size!=r.size||next.revision!=r.before+(r.done?2:1))throw new IOException("Restore row mismatch");
    }
    private void writeRestore(RestoreRecord r,State next)throws IOException{
        if(!restoresEnabled)throw new IOException("Restore profile disabled");
        validateRestoreRow(r,next);
        if(r.done){
            RestoreRecord old=restore(r.op);if(old==null||old.done||!old.same(r))throw new IOException("Restore commit mismatch");
            ContentValues v=new ContentValues();v.put("phase","done");if(db.update("restore_intents",v,"op_id=? AND phase='pending'",key(r.op))!=1)throw new IOException("Restore completion CAS");return;
        }
        if(restore(r.op)!=null||receipt(r.op)!=null||abandonedOperation(r.op)||restorationForRemoval(r.removal)!=null)throw new IOException("Restore operation collision");
        ContentValues v=new ContentValues();v.put("op_id",r.op.toString());v.put("removal_op",r.removal.toString());v.put("old_entry",r.oldEntry.toString());v.put("old_incarnation",r.oldIncarnation.toString());v.put("new_entry",r.newEntry.toString());v.put("new_incarnation",r.newIncarnation.toString());v.put("media_id",r.media.toString());v.put("before_revision",r.before);v.put("sha256",r.sha);v.put("format",r.kind);v.put("size",r.size);v.put("phase","pending");
        db.insertOrThrow("restore_intents",null,v);
    }
    /** Exact old owner receipt remains immutable and available for a fresh retry after archive. */
    private Book restoreAncestor(State state,RestoreRecord record)throws IOException{
        Book old=state.retired.get(record.oldEntry);
        if(old==null||!old.incarnation.equals(record.oldIncarnation)||!(ProductDerivedTxtRestore.KIND.equals(record.kind)?ProductDerivedTxtRestore.profile(old):"cbr".equals(record.kind)?ProductCbrRestore.profile(old):LogicalRepository.restorableOriginal(old)))throw new IOException("Restore ancestor owner");
        Receipt removal=removalForOwner(old.id,old.incarnation);
        if(!removal.op.equals(record.removal)||removal.after>record.before||!removal.digest.equals(Codec.digestBooks(Collections.singletonMap(old.id,old))))throw new IOException("Restore ancestor receipt");
        return old;
    }
    private static void verifyRestoreReplacement(Book old,Book replacement,RestoreRecord record)throws IOException{
        Ref ref=replacement==null?null:replacement.refs.get("source");
        if(ref==null||!replacement.id.equals(record.newEntry)||!replacement.incarnation.equals(record.newIncarnation)||!ref.id.equals(record.media)||ref.size!=record.size||!ref.sha.equals(record.sha)||!ref.kind.equals(record.kind))throw new IOException("Restore replacement owner");
        if(!(ProductDerivedTxtRestore.KIND.equals(record.kind)?ProductDerivedTxtRestore.sameRestored(old,replacement):"cbr".equals(record.kind)?ProductCbrRestore.sameRestored(old,replacement):LogicalRepository.sameRestoredBook(old,replacement,old.refs.get("source"))))throw new IOException("Restore replacement reader");
    }
    private void verifyPendingRestoreArchive(State state,RestoreRecord intent)throws IOException{
        if(intent.done||state.pending.size()!=1||state.revision!=intent.before+1||readArchivedRestore(intent.op)!=null)throw new IOException("Restore archive owner");
        verifyRestoreReplacement(restoreAncestor(state,intent),state.pending.get(intent.op),intent);
    }
    private void archiveRestore(RestoreRecord intent,long revision)throws IOException{
        // One transaction: abandonment receipt and exact archive must exist before
        // freeing only the pending active intent. No entry/media/receipt is deleted.
        db.execSQL("INSERT INTO product_restore_abandonments SELECT op_id,removal_op,old_entry,old_incarnation,new_entry,new_incarnation,media_id,before_revision,sha256,format,size,'abandoned',? FROM restore_intents WHERE op_id=? AND phase='pending'",new Object[]{revision,intent.op.toString()});
        RestoreRecord archived=readArchivedRestore(intent.op);
        if(archived==null||!archived.same(intent)||db.delete("restore_intents","op_id=? AND phase='pending'",key(intent.op))!=1)throw new IOException("Restore archive CAS");
    }
    private RestoreRecord verifyArchivedRestore(UUID op,Book retired,long abandonedRevision,long revision)throws IOException{
        RestoreRecord archived=readArchivedRestore(op);if(archived==null)return null;
        State state=read();
        if(state.revision!=revision||abandonedRevision!=archived.before+2)throw new IOException("Restore archive revision");
        Book actual=state.retired.get(retired.id);
        if(actual==null||!Codec.digestBooks(Collections.singletonMap(actual.id,actual)).equals(Codec.digestBooks(Collections.singletonMap(retired.id,retired))))throw new IOException("Archived retry owner mismatch");
        verifyRestoreReplacement(restoreAncestor(state,archived),actual,archived);return archived;
    }
    boolean hasTranscriptHistory(Book book)throws IOException{
        if(!"pdf".equals(book.format))return false;
        if(transcript2==null)throw new IOException("Transcript profile unavailable");
        try(Cursor c=db.rawQuery("SELECT 1 FROM lab_transcript2_heads WHERE entry_id=? AND incarnation=?",new String[]{book.id.toString(),book.incarnation.toString()})){return c.moveToFirst();}
        catch(RuntimeException failure){throw new IOException("Transcript history unavailable",failure);}
    }
    private static final String COMIC_INDEX_DDL="CREATE TABLE lab_comic_index(entry_id TEXT NOT NULL,incarnation TEXT NOT NULL,source_id TEXT NOT NULL,source_hash TEXT NOT NULL CHECK(length(source_hash)=64),source_size INTEGER NOT NULL CHECK(source_size>0),payload TEXT NOT NULL CHECK(length(CAST(payload AS BLOB))<=32768),digest TEXT NOT NULL CHECK(length(digest)=64),PRIMARY KEY(entry_id,incarnation,source_id))";
    public void enableComicIndex()throws IOException{
        db.beginTransaction();try{
            String existing=null;try(Cursor c=db.rawQuery("SELECT sql FROM sqlite_master WHERE type='table' AND name='lab_comic_index'",null)){if(c.moveToFirst())existing=c.getString(0);}
            if(existing==null)db.execSQL(COMIC_INDEX_DDL);else if(!COMIC_INDEX_DDL.equals(existing))throw new IOException("Comic index schema mismatch");
            db.setTransactionSuccessful();comicIndexEnabled=true;
        }catch(RuntimeException failure){throw new IOException("Comic index schema",failure);}finally{db.endTransaction();}
    }
    private void indexOwner(SourceRangeSession.Owner owner,Book book,Ref ref)throws IOException{
        if(!comicIndexEnabled||!sourceOwnerCurrent(owner,book,ref))throw new IOException("Comic index owner revoked");
    }
    Object comicIndexRead(SourceRangeSession.Owner owner,Book book,Ref ref)throws IOException,JSONException{
        db.beginTransactionNonExclusive();try{
            indexOwner(owner,book,ref);JSONObject result=null;
            try(Cursor c=db.rawQuery("SELECT source_hash,source_size,payload,digest FROM lab_comic_index WHERE entry_id=? AND incarnation=? AND source_id=?",new String[]{owner.entry.toString(),owner.incarnation.toString(),owner.media.toString()})){
                if(c.moveToFirst()&&ref.sha.equals(c.getString(0))&&ref.size==c.getLong(1))try{result=ComicIndexCache.restore(c.getString(2),c.getString(3));}catch(IOException|JSONException invalid){/* derived cache only: reconstruct from verified source */}
            }
            db.setTransactionSuccessful();return result==null?JSONObject.NULL:result;
        }finally{db.endTransaction();}
    }
    JSONObject comicIndexWrite(SourceRangeSession.Owner owner,Book book,Ref ref,JSONObject index)throws IOException,JSONException{
        String payload=ComicIndexCache.fixed(index),digest=ComicIndexCache.digest(payload);
        db.beginTransaction();try{
            indexOwner(owner,book,ref);
            db.execSQL("INSERT OR REPLACE INTO lab_comic_index VALUES(?,?,?,?,?,?,?)",new Object[]{owner.entry.toString(),owner.incarnation.toString(),owner.media.toString(),ref.sha,ref.size,payload,digest});
            db.setTransactionSuccessful();return new JSONObject().put("index",new JSONObject(payload)).put("digest",digest);
        }finally{db.endTransaction();}
    }
    private CatalogTranscriptStore transcript2;
    // Explicit opt-in lab profile. Borrow the existing catalog connection; no sidecar DB.
    void enableTranscript2(long quota)throws IOException{
        if(transcript2!=null)throw new IOException("Transcript v2 already enabled");
        transcript2=new CatalogTranscriptStore(db,this::admitTranscript2,quota);
    }
    CatalogTranscriptStore transcript2()throws IOException{
        if(transcript2==null)throw new IOException("Transcript v2 disabled");return transcript2;
    }
    // Called inside each transcript transaction, indexed exact owner admission; no catalog scan.
    public ProductMigrationJournal productMigrationJournal()throws IOException{return new ProductMigrationJournal(db);}
    private void admitTranscript2(CatalogTranscriptStore.Owner o)throws IOException{
        String prefix="SELECT 1 FROM authority a JOIN entries e ON e.entry_id=? JOIN refs r ON r.entry_id=e.entry_id AND r.slot='source' JOIN media m ON m.media_id=r.media_id WHERE a.singleton=1 AND a.revision=? AND e.incarnation=? AND e.phase='LIVE' AND e.format='pdf' AND r.media_id=? AND m.sha256=? AND m.size=? AND m.kind='pdf' AND NOT EXISTS(SELECT 1 FROM entries WHERE phase='PENDING')";
        String sql=prefix+" AND a.mode='ACTIVE'";
        List<String> args=new ArrayList<>(Arrays.asList(o.entry.toString(),Long.toString(o.revision),o.incarnation.toString(),o.source.toString(),o.sha,Long.toString(o.size)));
        if(o.shadowExport!=null){
            sql=prefix+" AND a.mode='SHADOW' AND a.export_digest=? AND EXISTS(SELECT 1 FROM product_migration_journal j WHERE j.singleton=1 AND j.export_digest=a.export_digest AND (j.phase='COPYING'"+(o.shadowReadonly?" OR j.phase='SEALED'":"")+"))";
            args.add(o.shadowExport);
        }
        try(Cursor c=db.rawQuery(sql,args.toArray(new String[0]))){if(!c.moveToFirst())throw new IOException("Stale transcript catalog owner");}
    }
    public void enableTranscript()throws IOException{
        try{db.execSQL("CREATE TABLE IF NOT EXISTS lab_transcript_pages(entry_id TEXT NOT NULL,incarnation TEXT NOT NULL,source_id TEXT NOT NULL,source_hash TEXT NOT NULL,page INTEGER NOT NULL CHECK(page BETWEEN 1 AND 2),document TEXT NOT NULL,metadata TEXT NOT NULL,digest TEXT NOT NULL,PRIMARY KEY(entry_id,incarnation,source_id,page))");}catch(RuntimeException e){throw new IOException("Transcript schema",e);}
    }
    private Book transcriptOwner(long rev,UUID entry,UUID inc,UUID media,String hash)throws IOException{
        State s=readLocked();Book b=s.books.get(entry);Ref ref=b==null?null:b.refs.get("source");
        if(s.mode!=Mode.ACTIVE||s.revision!=rev||!s.pending.isEmpty()||b==null||!b.incarnation.equals(inc)||!"pdf".equals(b.format)||ref==null||!ref.id.equals(media)||!ref.sha.equals(hash))throw new IOException("Stale transcript owner");return b;
    }
    private JSONObject transcriptRow(UUID entry,UUID inc,UUID media,String hash,int page)throws JSONException,IOException{
        try(Cursor c=db.rawQuery("SELECT document,metadata,digest,source_hash FROM lab_transcript_pages WHERE entry_id=? AND incarnation=? AND source_id=? AND page=?",new String[]{entry.toString(),inc.toString(),media.toString(),Integer.toString(page)})){
            if(!c.moveToFirst())return null;JSONObject d=new JSONObject(c.getString(0)),m=new JSONObject(c.getString(1));String digest=TranscriptPage.digest(d,m);
            if(!hash.equals(c.getString(3))||!digest.equals(c.getString(2)))throw new IOException("Transcript integrity");return new JSONObject().put("document",d).put("metadata",m).put("digest",digest);
        }
    }
    public Object transcriptRead(long rev,UUID entry,UUID inc,UUID media,String hash,int page)throws IOException,JSONException{
        db.beginTransactionNonExclusive();try{transcriptOwner(rev,entry,inc,media,hash);JSONObject row=transcriptRow(entry,inc,media,hash,page==0?2:page);
            if(page==0&&row==null)row=transcriptRow(entry,inc,media,hash,1);db.setTransactionSuccessful();return row==null?JSONObject.NULL:row;
        }finally{db.endTransaction();}
    }
    public JSONObject transcriptCommit(long rev,UUID entry,UUID inc,UUID media,String hash,int page,JSONObject document,JSONObject metadata)throws IOException,JSONException{
        db.beginTransaction();try{Book b=transcriptOwner(rev,entry,inc,media,hash);
            if(transcript2!=null)try(Cursor v2=db.rawQuery("SELECT 1 FROM lab_transcript2_heads WHERE entry_id=? AND incarnation=? AND source_id=?",new String[]{entry.toString(),inc.toString(),media.toString()})){if(v2.moveToFirst())throw new IOException("Legacy transcript is retained read-only");}
            TranscriptPage.document(document,page);JSONObject existing=transcriptRow(entry,inc,media,hash,page);
            String digest=TranscriptPage.digest(document,metadata);
            if(existing!=null){if(!digest.equals(existing.getString("digest")))throw new IOException("Conflicting transcript replay");db.setTransactionSuccessful();return existing;}
            JSONObject previous=page==1?null:transcriptRow(entry,inc,media,hash,page-1);if(page>1&&previous==null)throw new IOException("Missing prior page");
            TranscriptPage.metadata(metadata,document,page,b.refs.get("source").size,previous==null?null:previous.getJSONObject("metadata"));
            db.execSQL("INSERT INTO lab_transcript_pages VALUES(?,?,?,?,?,?,?,?)",new Object[]{entry.toString(),inc.toString(),media.toString(),hash,page,document.toString(),metadata.toString(),digest});
            db.setTransactionSuccessful();return new JSONObject().put("document",document).put("metadata",metadata).put("digest",digest);
        }finally{db.endTransaction();}
    }
    private static final class Header {long rev;Mode mode;String digest;}
    private Header header()throws IOException{
        try(Cursor c=db.rawQuery("SELECT revision,mode,export_digest FROM authority WHERE singleton=1",null)){
            if(!c.moveToFirst())throw new IOException("Missing authority");Header h=new Header();h.rev=c.getLong(0);h.mode=Mode.valueOf(c.getString(1));h.digest=c.isNull(2)?null:c.getString(2);return h;
        }
    }
    private static String[] key(UUID id){return new String[]{id.toString()};}
    private List<String> strings(String table,UUID id){
        List<String> values=new ArrayList<>();try(Cursor c=db.rawQuery("SELECT value FROM "+table+" WHERE entry_id=? ORDER BY ordinal",key(id))){while(c.moveToNext())values.add(c.getString(0));}return values;
    }
    private Map<String,Ref> refs(UUID id){
        Map<String,Ref> refs=new TreeMap<>();try(Cursor c=db.rawQuery("SELECT r.slot,m.media_id,m.sha256,m.kind,m.size FROM refs r JOIN media m ON m.media_id=r.media_id WHERE r.entry_id=?",key(id))){
            while(c.moveToNext())refs.put(c.getString(0),new Ref(UUID.fromString(c.getString(1)),c.getString(2),c.getString(3),c.getLong(4)));
        }return refs;
    }
    private Book row(Cursor c)throws IOException{
        UUID id=UUID.fromString(c.getString(0));return new Book(id,UUID.fromString(c.getString(1)),c.getString(2),c.getString(3),strings("aliases",id),strings("collections",id),c.getInt(5),c.getString(6),c.getString(4),refs(id));
    }
    private static final String ENTRY_SELECT="SELECT e.entry_id,e.incarnation,e.title,e.format,e.metadata,p.page,p.reader_record,e.phase,e.operation_id,e.position FROM entries e JOIN progress p ON p.entry_id=e.entry_id";
    private State readLocked()throws IOException{
        Header h=header();Map<UUID,Book> books=new LinkedHashMap<>(),pending=new LinkedHashMap<>(),retired=new LinkedHashMap<>();
        try(Cursor c=db.rawQuery(ENTRY_SELECT+" ORDER BY e.phase,e.position",null)){
            while(c.moveToNext()){
                Book b=row(c);String phase=c.getString(7);
                Map<UUID,Book> target=phase.equals("LIVE")?books:phase.equals("PENDING")?pending:retired;
                UUID k=phase.equals("PENDING")?UUID.fromString(c.getString(8)):b.id;
                if(c.getInt(9)!=target.size()||target.put(k,b)!=null)throw new IOException("Invalid order/identity");
                if(books.size()+retired.size()>MAX_BOOKS||pending.size()>MAX_PENDING)throw new IOException("Catalog limit");
            }
        }
        try(Cursor c=db.rawQuery("SELECT count(*) FROM entries",null)){if(!c.moveToFirst()||c.getInt(0)!=books.size()+pending.size()+retired.size())throw new IOException("Missing progress row");}
        verifyMigration(h);
        return new State(h.rev,h.mode,h.digest,books,pending,retired);
    }
    private void verifyMigration(Header h)throws IOException{
        try(Cursor c=db.rawQuery("SELECT digest,phase,started_revision,activated_revision FROM migration_intent WHERE singleton=1",null)){
            if(h.mode==Mode.EMPTY){if(c.moveToFirst())throw new IOException("Unexpected migration");return;}
            if(!c.moveToFirst()||!Objects.equals(h.digest,c.getString(0))||!h.mode.name().equals(c.getString(1))||c.getLong(2)>h.rev)throw new IOException("Migration receipt mismatch");
            if(h.mode==Mode.ACTIVE&&(c.isNull(3)||c.getLong(3)>h.rev))throw new IOException("Missing activation receipt");
        }
    }
    /** Exact durable activation receipt; initially rehash the complete canonical manifest. */
    public JSONObject activationProof(long expected)throws IOException,JSONException{
        db.beginTransactionNonExclusive();try{
            State s=readLocked();if(s.mode!=Mode.ACTIVE||s.revision!=expected)throw new IOException("Activation proof stale");long activated;
            try(Cursor c=db.rawQuery("SELECT activated_revision FROM migration_intent WHERE singleton=1 AND phase='ACTIVE' AND digest=?",new String[]{s.exportDigest})){if(!c.moveToFirst()||c.isNull(0))throw new IOException("Missing activation receipt");activated=c.getLong(0);}
            if(activated<1||activated>s.revision)throw new IOException("Activation revision mismatch");boolean initial=activated==s.revision;
            if(initial&&(!s.pending.isEmpty()||!s.retired.isEmpty()||!Codec.digestBooks(s.books).equals(s.exportDigest)))throw new IOException("Initial manifest digest mismatch");
            JSONObject proof=new JSONObject().put("version",1).put("mode","ACTIVE").put("digest",s.exportDigest).put("revision",s.revision).put("activatedRevision",activated).put("initialManifestVerified",initial);db.setTransactionSuccessful();return proof;
        }finally{db.endTransaction();}
    }
    @Override public State read()throws IOException{
        db.beginTransactionNonExclusive();try{State s=readLocked();db.setTransactionSuccessful();return s;}catch(RuntimeException failure){throw new IOException("Logical read failed",failure);}finally{db.endTransaction();}
    }
    // Range admission performs a complete state read. During the lease, recheck only
    // the exact revision, migration witness and live immutable source owner.
    // One SQLite statement observes authority, migration witness, and pending state
    // from the same MVCC snapshot. No authorization result is cached between reads.
    static final String SELECTION_SQL="SELECT 1 FROM authority a JOIN migration_intent m ON m.singleton=a.singleton AND m.digest=a.export_digest AND m.phase=a.mode WHERE a.singleton=1 AND a.mode='ACTIVE' AND a.revision=? AND m.started_revision<=a.revision AND m.activated_revision IS NOT NULL AND m.activated_revision<=a.revision AND NOT EXISTS(SELECT 1 FROM entries WHERE phase='PENDING')";
    static final String SOURCE_OWNER_SQL="SELECT 1 FROM entries e JOIN progress p ON p.entry_id=e.entry_id JOIN refs r ON r.entry_id=e.entry_id AND r.slot='source' JOIN media m ON m.media_id=r.media_id WHERE e.phase='LIVE' AND e.entry_id=? AND e.incarnation=? AND e.format=? AND e.metadata=? AND m.media_id=? AND m.sha256=? AND m.kind=? AND m.size=? AND EXISTS ("+SELECTION_SQL+")";
    boolean sourceOwnerCurrent(SourceRangeSession.Owner owner,Book expected,Ref ref)throws IOException{
        String[] args={owner.entry.toString(),owner.incarnation.toString(),expected.format,expected.legacyMetadata,owner.media.toString(),ref.sha,ref.kind,Long.toString(ref.size),Long.toString(owner.revision)};
        return currentRangeOwner(SOURCE_OWNER_SQL,args);
    }
    static final String CBR_OWNER_SQL="SELECT 1 FROM entries e JOIN refs sr ON sr.entry_id=e.entry_id AND sr.slot='source' JOIN media sm ON sm.media_id=sr.media_id JOIN refs pr ON pr.entry_id=e.entry_id AND pr.slot='comicPages' JOIN media pm ON pm.media_id=pr.media_id WHERE e.phase='LIVE' AND e.format='cbr' AND e.entry_id=? AND e.incarnation=? AND e.metadata=? AND sm.media_id=? AND sm.sha256=? AND sm.kind='cbr' AND sm.size=? AND pm.media_id=? AND pm.sha256=? AND pm.kind=? AND pm.size=? AND (EXISTS(SELECT 1 FROM reader_receipts rr WHERE rr.entry_id=e.entry_id AND rr.incarnation=e.incarnation AND rr.kind='cbr-import') OR EXISTS(SELECT 1 FROM restore_intents ri JOIN removal_receipts rm ON rm.op_id=ri.removal_op AND rm.entry_id=ri.old_entry AND rm.incarnation=ri.old_incarnation JOIN entries old ON old.entry_id=ri.old_entry AND old.incarnation=ri.old_incarnation JOIN refs osr ON osr.entry_id=old.entry_id AND osr.slot='source' JOIN media osm ON osm.media_id=osr.media_id JOIN refs opr ON opr.entry_id=old.entry_id AND opr.slot='comicPages' JOIN media opm ON opm.media_id=opr.media_id WHERE ri.phase='done' AND ri.format='cbr' AND ri.new_entry=e.entry_id AND ri.new_incarnation=e.incarnation AND ri.media_id=sm.media_id AND ri.sha256=sm.sha256 AND ri.size=sm.size AND old.phase='RETIRED' AND old.format='cbr' AND rm.after_revision<=ri.before_revision AND ri.before_revision+2<=(SELECT revision FROM authority WHERE singleton=1) AND osm.sha256=sm.sha256 AND osm.kind=sm.kind AND osm.size=sm.size AND opm.sha256=pm.sha256 AND opm.kind=pm.kind AND opm.size=pm.size)) AND EXISTS ("+SELECTION_SQL+")";
    boolean cbrOwnerCurrent(CbrPageSession.Owner owner,Book expected,Ref source,Ref pack)throws IOException{
        String[] args={owner.entry.toString(),owner.incarnation.toString(),expected.legacyMetadata,owner.source.toString(),source.sha,Long.toString(source.size),owner.pack.toString(),pack.sha,pack.kind,Long.toString(pack.size),Long.toString(owner.revision)};
        return currentRangeOwner(CBR_OWNER_SQL,args);
    }
    boolean selectionRevisionCurrent(long revision)throws IOException{
        return currentRangeOwner(SELECTION_SQL,new String[]{Long.toString(revision)});
    }
    private boolean currentRangeOwner(String sql,String[] args)throws IOException{
        try(Cursor c=db.rawQuery(sql,args)){return c.moveToFirst();}
        catch(RuntimeException failure){throw new IOException("Range authority unavailable",failure);}
    }
    @Override public Listing listPage(long revision,int offset)throws IOException{
        db.beginTransactionNonExclusive();
        try{
            Header h=header();if(h.mode!=Mode.ACTIVE||(revision!=-1&&h.rev!=revision))throw new IOException("Stale/inactive catalog");
            verifyMigration(h);if(offset<0||offset>MAX_BOOKS)throw new IOException("Offset bounds");
            int count;try(Cursor c=db.rawQuery("SELECT count(*) FROM entries WHERE phase='LIVE'",null)){c.moveToFirst();count=c.getInt(0);}
            if(offset>count)throw new IOException("Offset bounds");
            List<Summary> result=new ArrayList<>();
            try(Cursor c=db.rawQuery("SELECT e.entry_id,e.incarnation,e.title,e.format,p.page FROM entries e JOIN progress p ON p.entry_id=e.entry_id WHERE e.phase='LIVE' ORDER BY e.position LIMIT 5 OFFSET ?",new String[]{Integer.toString(offset)})){
                while(c.moveToNext())result.add(new Summary(UUID.fromString(c.getString(0)),UUID.fromString(c.getString(1)),c.getString(2),c.getString(3),c.getInt(4)));
            }
            if(result.size()!=Math.min(5,count-offset))throw new IOException("Missing progress row");
            db.setTransactionSuccessful();return new Listing(h.rev,offset+result.size()==count?-1:offset+result.size(),result);
        }catch(RuntimeException failure){throw new IOException("Listing failed",failure);}finally{db.endTransaction();}
    }
    private static final class Row {
        final Book book;final String phase;final UUID operation;final int position;
        Row(Book b,String p,UUID op,int n){book=b;phase=p;operation=op;position=n;}
    }
    private static Map<UUID,Row> rows(State s){
        Map<UUID,Row> rows=new LinkedHashMap<>();int i=0;
        for(Book b:s.books.values())rows.put(b.id,new Row(b,"LIVE",null,i++));i=0;
        for(Map.Entry<UUID,Book> p:s.pending.entrySet())rows.put(p.getValue().id,new Row(p.getValue(),"PENDING",p.getKey(),i++));i=0;
        for(Book b:s.retired.values())rows.put(b.id,new Row(b,"RETIRED",null,i++));return rows;
    }
    private static boolean equal(Row a,Row b)throws IOException{
        if(a==null||!a.phase.equals(b.phase)||!Objects.equals(a.operation,b.operation)||a.position!=b.position)return false;
        return Codec.digestBooks(Collections.singletonMap(a.book.id,a.book)).equals(Codec.digestBooks(Collections.singletonMap(b.book.id,b.book)));
    }
    private static void transition(State old,State next)throws IOException{
        if(next.revision!=old.revision+1)throw new IOException("Revision mismatch");
        if(old.mode==Mode.EMPTY&&next.mode==Mode.SHADOW)return;
        if(old.mode==Mode.SHADOW&&next.mode==Mode.ACTIVE&&Objects.equals(old.exportDigest,next.exportDigest)&&Codec.digestBooks(old.books).equals(Codec.digestBooks(next.books)))return;
        if(old.mode==Mode.ACTIVE&&next.mode==Mode.ACTIVE&&Objects.equals(old.exportDigest,next.exportDigest))return;
        throw new IOException("Denied authority transition");
    }
    private void migration(State before,State next)throws IOException{
        if(before.mode==Mode.EMPTY){ContentValues v=new ContentValues();v.put("singleton",1);v.put("digest",next.exportDigest);v.put("phase","SHADOW");v.put("started_revision",next.revision);db.insertOrThrow("migration_intent",null,v);}
        else if(before.mode==Mode.SHADOW){ContentValues v=new ContentValues();v.put("phase","ACTIVE");v.put("activated_revision",next.revision);if(db.update("migration_intent",v,"singleton=1 AND phase='SHADOW' AND digest=?",new String[]{next.exportDigest})!=1)throw new IOException("Missing shadow receipt");}
    }
    private void immutableMedia(Ref r)throws IOException{
        try(Cursor c=db.rawQuery("SELECT sha256,kind,size FROM media WHERE media_id=?",key(r.id))){
            if(c.moveToFirst()){if(!r.sha.equals(c.getString(0))||!r.kind.equals(c.getString(1))||r.size!=c.getLong(2))throw new IOException("Conflicting media identity");return;}
        }
        ContentValues v=new ContentValues();v.put("media_id",r.id.toString());v.put("sha256",r.sha);v.put("kind",r.kind);v.put("size",r.size);db.insertOrThrow("media",null,v);
    }
    private void replaceStrings(String table,UUID id,List<String> list){
        db.delete(table,"entry_id=?",key(id));int i=0;for(String value:list){ContentValues v=new ContentValues();v.put("entry_id",id.toString());v.put("ordinal",i++);v.put("value",value);db.insertOrThrow(table,null,v);}
    }
    private void replaceIndex(String table,UUID id,JSONArray values)throws IOException{
        db.delete(table,"entry_id=?",key(id));if(values==null)return;if(values.length()>4096)throw new IOException("Reading record index limit");
        for(int i=0;i<values.length();i++){ContentValues v=new ContentValues();v.put("entry_id",id.toString());v.put("ordinal",i);v.put("value_json",new JSONArray().put(values.opt(i)).toString());db.insertOrThrow(table,null,v);}
    }
    private void writeRow(Row r)throws IOException{
        Book b=r.book;ContentValues v=new ContentValues();v.put("entry_id",b.id.toString());v.put("incarnation",b.incarnation.toString());v.put("title",b.title);v.put("format",b.format);v.put("metadata",b.legacyMetadata);v.put("phase",r.phase);v.put("position",r.position);
        if(r.operation==null)v.putNull("operation_id");else v.put("operation_id",r.operation.toString());
        if(db.update("entries",v,"entry_id=?",key(b.id))==0)db.insertOrThrow("entries",null,v);
        replaceStrings("aliases",b.id,b.aliases);replaceStrings("collections",b.id,b.collections);
        db.delete("refs","entry_id=?",key(b.id));
        for(Map.Entry<String,Ref> ref:b.refs.entrySet()){immutableMedia(ref.getValue());ContentValues link=new ContentValues();link.put("entry_id",b.id.toString());link.put("slot",ref.getKey());link.put("media_id",ref.getValue().id.toString());db.insertOrThrow("refs",null,link);}
        ContentValues prog=new ContentValues();prog.put("entry_id",b.id.toString());prog.put("page",b.page);prog.put("reader_record",b.readerRecord);
        if(db.update("progress",prog,"entry_id=?",key(b.id))==0)db.insertOrThrow("progress",null,prog);
        try{
            JSONObject reader=b.readerRecord.isEmpty()?new JSONObject():new JSONObject(b.readerRecord);
            // Keep the original reader string exactly; indices are derived only.
            if(reader.has("text")){
                if(reader.has("notes")||reader.has("marks")||!(reader.opt("text") instanceof JSONObject))throw new IOException("Ambiguous reader indices");
                reader=reader.getJSONObject("text");
            }
            if(reader.has("notes")&&!(reader.opt("notes") instanceof JSONArray)||reader.has("marks")&&!(reader.opt("marks") instanceof JSONArray))throw new IOException("Malformed reader indices");
            replaceIndex("notes",b.id,reader.optJSONArray("notes"));replaceIndex("bookmarks",b.id,reader.optJSONArray("marks"));
        }catch(JSONException malformed){throw new IOException("Malformed reader record",malformed);}
    }
    private Receipt receiptFrom(String table,UUID op)throws IOException{
        if(!table.equals("reader_receipts")&&!table.equals("removal_receipts"))throw new IOException("Receipt table denied");
        try(Cursor c=db.rawQuery("SELECT entry_id,incarnation,before_revision,after_revision,digest,kind FROM "+table+" WHERE op_id=?",key(op))){
            if(!c.moveToFirst())return null;
            Receipt r=new Receipt(op,UUID.fromString(c.getString(0)),UUID.fromString(c.getString(1)),c.getLong(2),c.getString(4),c.getString(5));
            if(r.after!=c.getLong(3))throw new IOException("Receipt corrupt");return r;
        }catch(RuntimeException failure){throw new IOException("Receipt unavailable",failure);}
    }
    @Override public Receipt receipt(UUID op)throws IOException{
        Receipt reader=receiptFrom("reader_receipts",op),removed=removalsEnabled?receiptFrom("removal_receipts",op):null;
        if(reader!=null&&removed!=null)throw new IOException("Conflicting operation receipt");return reader!=null?reader:removed;
    }
    Receipt removalForOwner(UUID owner,UUID incarnation)throws IOException{
        if(!removalsEnabled)throw new IOException("Removal receipts disabled");
        try(Cursor c=db.rawQuery("SELECT op_id FROM removal_receipts WHERE entry_id=? AND incarnation=?",new String[]{owner.toString(),incarnation.toString()})){
            if(!c.moveToFirst())throw new IOException("No owner removal receipt");
            UUID op=UUID.fromString(c.getString(0));if(c.moveToNext())throw new IOException("Ambiguous owner retirement");
            Receipt r=receipt(op);if(r==null||!"remove".equals(r.kind))throw new IOException("Invalid owner retirement");return r;
        }catch(RuntimeException failure){throw new IOException("Retirement receipt unavailable",failure);}
    }
    private void writeReceipt(Receipt receipt,State next)throws IOException{
        boolean remove="remove".equals(receipt.kind);if(remove&&!removalsEnabled)throw new IOException("Removal profile denied");String table=remove?"removal_receipts":"reader_receipts";if(receipt(receipt.op)!=null||restore(receipt.op)!=null||abandonedOperation(receipt.op))throw new IOException("Operation receipt already exists");Book b=remove?next.retired.get(receipt.entry):next.books.get(receipt.entry);
        if(b==null||!b.incarnation.equals(receipt.incarnation)||receipt.after!=next.revision)throw new IOException("Receipt state mismatch");
        try(Cursor c=db.rawQuery("SELECT count(*) FROM "+table,null)){
            if(!c.moveToFirst()||c.getLong(0)>=4096)throw new IOException("Lab receipt limit; retain evidence");
        }
        ContentValues v=new ContentValues();v.put("op_id",receipt.op.toString());v.put("entry_id",receipt.entry.toString());v.put("incarnation",receipt.incarnation.toString());
        v.put("before_revision",receipt.before);v.put("after_revision",receipt.after);v.put("digest",receipt.digest);v.put("kind",receipt.kind);db.insertOrThrow(table,null,v);
    }
    @Override public void compareAndSet(long expected,State next)throws IOException{commit(expected,next,null,null);}
    @Override public void compareAndSetReceipt(long expected,State next,Receipt receipt)throws IOException{commit(expected,next,Objects.requireNonNull(receipt),null);}
    @Override public void compareAndSetRestore(long expected,State next,RestoreRecord record)throws IOException{
        if(ProductDerivedTxtRestore.KIND.equals(record.kind))throw new IOException("Typed derived TXT proof required");commit(expected,next,null,Objects.requireNonNull(record));
    }
    void compareAndSetDerivedTxtRestore(long expected,State next,RestoreRecord record,ProductDerivedTxtRestore.Witness witness)throws IOException{
        if(!ProductDerivedTxtRestore.KIND.equals(record.kind))throw new IOException("Derived TXT intent required");commit(expected,next,null,record,null,Objects.requireNonNull(witness),null,null);
    }
    /** Product-only portable exact proof; non-product historical laboratories retain their independent interfaces. */
    void compareAndSetProductCbr(long expected,State next,Receipt receipt,RestoreRecord restoration,UUID abandon,
                                 ProductCbrRestore.Witness proof,ProductCbrRestore.Purpose purpose)throws IOException{
        if(!productRecoveryEnabled)throw new IOException("Product CBR profile denied");
        commit(expected,next,receipt,restoration,abandon,null,Objects.requireNonNull(proof),Objects.requireNonNull(purpose));
    }
    private void guardProductCbr(State old,State next,Receipt receipt,RestoreRecord restoration)throws IOException{
        if(receipt!=null&&"cbr-import".equals(receipt.kind)||restoration!=null&&"cbr".equals(restoration.kind))throw new IOException("Typed CBR proof required");
        for(Book b:old.pending.values())if(ProductCbrRestore.owner(b))throw new IOException("Typed CBR pending");
        for(Book b:next.pending.values())if(ProductCbrRestore.owner(b))throw new IOException("Typed CBR begin required");
        for(Book b:next.books.values())guardCbrLive(old.books.get(b.id),b);
        if(receipt!=null&&"remove".equals(receipt.kind)&&ProductCbrRestore.owner(old.retired.get(receipt.entry)))throw new IOException("Duplicate CBR removal");
        for(Book b:next.retired.values())if(!old.retired.containsKey(b.id))guardCbrRemoval(old,next,b,receipt);
    }
    private static void guardCbrLive(Book old,Book next)throws IOException{
        if(!ProductCbrRestore.owner(old)&&!ProductCbrRestore.owner(next))return;
        if(!ProductCbrRestore.owner(old)||!ProductCbrRestore.owner(next))throw new IOException("Typed CBR publication required");
        ProductCbrRestore.samePack(old,next);
        if(!old.refs.get("source").equals(next.refs.get("source"))||!old.refs.get("comicPages").equals(next.refs.get("comicPages")))throw new IOException("CBR immutable source/pack");
    }
    private static void guardCbrRemoval(State old,State next,Book row,Receipt receipt)throws IOException{
        Book before=old.books.get(row.id);
        if(!ProductCbrRestore.owner(before)&&!ProductCbrRestore.owner(row))return;
        if(!ProductCbrRestore.same(before,row))throw new IOException("CBR removal changed row");
        verifyDerivedRemovalReceipt(old,next,before,ProductCbrRestore.digest(before),receipt);
        Map<UUID,Book> live=new LinkedHashMap<>(old.books),retired=new LinkedHashMap<>(old.retired);live.remove(row.id);retired.put(row.id,row);
        if(!old.pending.isEmpty()||!next.pending.isEmpty()||!sameBooks(live,next.books)||!sameBooks(retired,next.retired))throw new IOException("CBR removal changed unrelated rows");
    }
    private void verifyProductCbr(State old,State next,Receipt receipt,RestoreRecord restoration,UUID abandon,
                                  ProductCbrRestore.Witness proof,ProductCbrRestore.Purpose purpose)throws IOException{
        if(!productRecoveryEnabled)return;
        if(old.mode!=Mode.ACTIVE){guardCbrMigration(next,receipt,restoration,abandon,proof);return;}
        if(proof==null){guardProductCbr(old,next,receipt,restoration);return;}
        CbrTransition t=typedCbrTransition(old,next,receipt,restoration,abandon,purpose);
        Book ancestor=t.record==null?null:restoreAncestor(old,t.record);
        if(ancestor!=null)verifyRestoreReplacement(ancestor,t.book,t.record);else ProductCbrRestore.fresh(t.book);
        proof.check(purpose,old,t.op,t.book,ancestor);verifyCbrRows(old,next,t);
    }
    private static void guardCbrMigration(State next,Receipt receipt,RestoreRecord restoration,UUID abandon,ProductCbrRestore.Witness proof)throws IOException{
        if(proof!=null||receipt!=null&&"cbr-import".equals(receipt.kind)||restoration!=null&&"cbr".equals(restoration.kind)||abandon!=null)
            throw new IOException("Inactive CBR mutation proof");
        for(Map<UUID,Book> rows:Arrays.asList(next.books,next.pending,next.retired))
            for(Book b:rows.values())if(ProductCbrRestore.owner(b))throw new IOException("Original CBR cannot use legacy migration");
    }
    private static final class CbrTransition{
        final UUID op;final Book book;final RestoreRecord record;final boolean begin,abandon;
        CbrTransition(UUID op,Book book,RestoreRecord record,boolean begin,boolean abandon){this.op=op;this.book=book;this.record=record;this.begin=begin;this.abandon=abandon;}
    }
    private CbrTransition typedCbrTransition(State old,State next,Receipt receipt,RestoreRecord r,UUID abandon,ProductCbrRestore.Purpose purpose)throws IOException{
        switch(purpose){
            case NEW_BEGIN:return newCbrBegin(old,next,receipt,r,abandon);
            case NEW_COMPLETE:return newCbrComplete(old,receipt,r,abandon);
            case NEW_ABANDON:
                if(receipt!=null||r!=null||abandon==null||restore(abandon)!=null)throw new IOException("CBR new abandon");
                return new CbrTransition(abandon,old.pending.get(abandon),null,false,true);
            case BEGIN:case COMPLETE:case ABANDON:return restoredCbrTransition(old,next,receipt,r,abandon,purpose);
            default:throw new IOException("Unknown CBR transition");
        }
    }
    private CbrTransition newCbrBegin(State old,State next,Receipt receipt,RestoreRecord r,UUID abandon)throws IOException{
        if(receipt!=null||r!=null||abandon!=null||next.pending.size()!=1)throw new IOException("CBR new begin");
        UUID op=next.pending.keySet().iterator().next();
        if(receipt(op)!=null||restore(op)!=null||abandonedOperation(op))throw new IOException("CBR operation reserved");
        return new CbrTransition(op,next.pending.get(op),null,true,false);
    }
    private CbrTransition newCbrComplete(State old,Receipt receipt,RestoreRecord r,UUID abandon)throws IOException{
        if(receipt==null||!"cbr-import".equals(receipt.kind)||r!=null||abandon!=null||restore(receipt.op)!=null)throw new IOException("CBR new completion");
        Book b=old.pending.get(receipt.op);
        if(b==null||!b.id.equals(receipt.entry)||!b.incarnation.equals(receipt.incarnation)||old.revision!=receipt.before||!ProductCbrRestore.digest(b).equals(receipt.digest))throw new IOException("CBR completion receipt");
        return new CbrTransition(receipt.op,b,null,false,false);
    }
    private CbrTransition restoredCbrTransition(State old,State next,Receipt receipt,RestoreRecord r,UUID abandon,ProductCbrRestore.Purpose purpose)throws IOException{
        boolean begin=purpose==ProductCbrRestore.Purpose.BEGIN,archive=purpose==ProductCbrRestore.Purpose.ABANDON;
        if(receipt!=null||archive!=(abandon!=null))throw new IOException("CBR restore transition");
        if(archive){if(r!=null)throw new IOException("CBR archive record");r=restore(abandon);}
        verifyCbrIntent(old,r,begin,archive);
        return new CbrTransition(r.op,begin?next.pending.get(r.op):old.pending.get(r.op),r,begin,archive);
    }
    private void verifyCbrIntent(State old,RestoreRecord r,boolean begin,boolean archive)throws IOException{
        if(r==null||!"cbr".equals(r.kind)||r.done!=(!begin&&!archive)||old.revision!=r.before+(begin?0:1))throw new IOException("CBR restore chronology");
        RestoreRecord pending=restore(r.op);
        if(begin?pending!=null:pending==null||pending.done||!pending.same(r))throw new IOException("CBR restore intent");
    }
    private static void verifyCbrRows(State old,State next,CbrTransition t)throws IOException{
        if(t.book==null)throw new IOException("CBR transition owner");
        Map<UUID,Book> live=new LinkedHashMap<>(old.books),retired=new LinkedHashMap<>(old.retired),pending=new LinkedHashMap<>();
        if(t.begin){if(!old.pending.isEmpty())throw new IOException("CBR busy");ProductCbrRestore.freshIds(old,t.book);pending.put(t.op,t.book);}
        else{if(old.pending.size()!=1||!ProductCbrRestore.same(old.pending.get(t.op),t.book))throw new IOException("CBR pending owner");if(t.abandon)retired.put(t.book.id,t.book);else live.put(t.book.id,t.book);}
        if(!sameBooks(live,next.books)||!sameBooks(retired,next.retired)||!sameBooks(pending,next.pending))throw new IOException("CBR transition changed unrelated rows");
    }
    private static void validateRows(Map<UUID,Row> previous,Map<UUID,Row> incoming,UUID abandon)throws IOException{
            if(!incoming.keySet().containsAll(previous.keySet()))throw new IOException("Retired identity cannot disappear");
            for(Map.Entry<UUID,Row> e:previous.entrySet()){
                Row before=e.getValue(),after=incoming.get(e.getKey());
                if(!before.book.incarnation.equals(after.book.incarnation))throw new IOException("Incarnation cannot be replaced");
                boolean allowed=before.phase.equals(after.phase)||before.phase.equals("PENDING")&&after.phase.equals("LIVE")||before.phase.equals("LIVE")&&after.phase.equals("RETIRED");
                if(abandon!=null&&before.phase.equals("PENDING")&&after.phase.equals("RETIRED")&&abandon.equals(before.operation))allowed=true;
                if(!allowed||before.phase.equals("RETIRED")&&!equal(before,after))throw new IOException("Invalid retirement transition");
            }

    }
    private void commit(long expected,State next,Receipt receipt,RestoreRecord restore)throws IOException{commit(expected,next,receipt,restore,null,null,null,null);}
    private void verifyDerivedWitness(State old,State next,Receipt receipt,RestoreRecord restore,UUID abandon,ProductDerivedTxtRestore.Witness witness)throws IOException{
        RestoreRecord r=restore!=null?restore:abandon==null?null:restore(abandon);
        if(r==null||!ProductDerivedTxtRestore.KIND.equals(r.kind)){if(witness!=null)throw new IOException("Unexpected derived TXT proof");guardGenericDerivedTransition(old,next,receipt);return;}
        if(witness==null)throw new IOException("Missing derived TXT proof");
        Book replacement=abandon!=null?old.pending.get(abandon):r.done?next.books.get(r.newEntry):next.pending.get(r.op);
        ProductDerivedTxtRestore.Purpose purpose=abandon!=null?ProductDerivedTxtRestore.Purpose.ABANDON:r.done?ProductDerivedTxtRestore.Purpose.COMPLETE:ProductDerivedTxtRestore.Purpose.BEGIN;
        witness.check(old,r,replacement,purpose);verifyRestoreReplacement(restoreAncestor(old,r),replacement,r);verifyDerivedTransition(old,next,r,replacement,purpose);
    }
    /** No generic ACTIVE insertion or publication may bypass native derived rebind proof.
     * SHADOW migration remains the only other path for creating a derived owner. */
    private void guardGenericDerivedTransition(State old,State next,Receipt receipt)throws IOException{
        if(!productRecoveryEnabled||old.mode!=Mode.ACTIVE)return;
        RestoreRecord pending=pendingRestore();
        if(pending!=null&&ProductDerivedTxtRestore.KIND.equals(pending.kind))throw new IOException("Derived TXT pending requires typed transition");
        for(Book book:old.pending.values())if(book.representation!=Representation.ORIGINAL)throw new IOException("Derived pending lacks typed transition");
        for(Book book:next.pending.values())if(book.representation!=Representation.ORIGINAL)throw new IOException("Derived ACTIVE insertion requires typed begin");
        guardDerivedRemovalReceiptTarget(old,next,receipt);
        for(Book book:next.books.values())guardDerivedLiveSource(old.books.get(book.id),book);
        for(Book book:next.retired.values())if(!old.retired.containsKey(book.id))guardDerivedRemoval(old,next,old.books.get(book.id),book,receipt);
    }
    private static void guardDerivedLiveSource(Book before,Book after)throws IOException{
        if(before==null){if(after.representation!=Representation.ORIGINAL)throw new IOException("Derived ACTIVE insertion requires typed begin");return;}
        if(before.representation==Representation.ORIGINAL&&after.representation==Representation.ORIGINAL)return;
        if(before.representation!=after.representation||!before.refs.get("source").equals(after.refs.get("source")))throw new IOException("Derived ACTIVE source requires typed transition");
    }
    private static boolean derivedOwner(Book b){return b!=null&&b.representation!=Representation.ORIGINAL;}
    private static void guardDerivedRemovalReceiptTarget(State old,State next,Receipt receipt)throws IOException{
        if(receipt==null||!"remove".equals(receipt.kind))return;
        Book before=old.books.get(receipt.entry),already=old.retired.get(receipt.entry),after=next.retired.get(receipt.entry);
        if(!derivedOwner(before)&&!derivedOwner(already)&&!derivedOwner(after))return;
        if(already!=null||before==null||after==null)throw new IOException("Derived removal receipt requires new live retirement");
    }
    private static void guardDerivedRemoval(State old,State next,Book before,Book after,Receipt receipt)throws IOException{
        if(after.representation==Representation.ORIGINAL&&(before==null||before.representation==Representation.ORIGINAL))return;
        if(before==null)throw new IOException("Derived retirement requires prior live owner");
        String digest=Codec.digestBooks(Collections.singletonMap(before.id,before));
        if(!digest.equals(Codec.digestBooks(Collections.singletonMap(after.id,after))))throw new IOException("Derived retirement changed live owner");
        verifyDerivedRemovalReceipt(old,next,before,digest,receipt);
        Map<UUID,Book> live=new LinkedHashMap<>(old.books),retired=new LinkedHashMap<>(old.retired);live.remove(before.id);retired.put(before.id,before);
        if(!old.pending.isEmpty()||!next.pending.isEmpty()||!sameBooks(live,next.books)||!sameBooks(retired,next.retired)||!Objects.equals(old.exportDigest,next.exportDigest)||next.mode!=old.mode)throw new IOException("Derived removal changed unrelated rows");
    }
    private static void verifyDerivedRemovalReceipt(State old,State next,Book before,String digest,Receipt receipt)throws IOException{
        if(receipt==null||!"remove".equals(receipt.kind)||!before.id.equals(receipt.entry)||!before.incarnation.equals(receipt.incarnation)||receipt.before!=old.revision||receipt.after!=next.revision||!digest.equals(receipt.digest))throw new IOException("Derived retirement requires exact removal receipt");
        // writeReceipt atomically checks the operation reservation and inserts this exact receipt.
    }
    private static boolean sameBooks(Map<UUID,Book> a,Map<UUID,Book> b)throws IOException{return Codec.digestBooks(a).equals(Codec.digestBooks(b));}
    private static void verifyDerivedTransition(State old,State next,RestoreRecord r,Book replacement,ProductDerivedTxtRestore.Purpose purpose)throws IOException{
        Map<UUID,Book> live=new LinkedHashMap<>(old.books),retired=new LinkedHashMap<>(old.retired);Map<UUID,Book> pending=new LinkedHashMap<>();
        if(purpose==ProductDerivedTxtRestore.Purpose.BEGIN){
            if(!old.pending.isEmpty())throw new IOException("Derived TXT begin pending");pending.put(r.op,replacement);
        }else{
            if(old.pending.size()!=1||old.pending.get(r.op)==null)throw new IOException("Derived TXT transition pending");
            if(purpose==ProductDerivedTxtRestore.Purpose.COMPLETE)live.put(replacement.id,replacement);else retired.put(replacement.id,replacement);
        }
        if(!sameBooks(live,next.books)||!sameBooks(retired,next.retired)||!sameBooks(pending,next.pending)||!Objects.equals(old.exportDigest,next.exportDigest)||next.mode!=old.mode)throw new IOException("Derived TXT transition changed unrelated rows");
    }
    private void commit(long expected,State next,Receipt receipt,RestoreRecord restore,UUID abandon,ProductDerivedTxtRestore.Witness witness,ProductCbrRestore.Witness cbr,ProductCbrRestore.Purpose purpose)throws IOException{
        commit(expected,next,receipt,restore,abandon,witness,cbr,purpose,null);
    }
    private void commit(long expected,State next,Receipt receipt,RestoreRecord restore,UUID abandon,ProductDerivedTxtRestore.Witness witness,ProductCbrRestore.Witness cbr,ProductCbrRestore.Purpose purpose,ProductPreparedHistory.Witness prepared)throws IOException{
        db.beginTransaction();
        try{
            State old=readLocked();if(old.revision!=expected)throw new IOException("Stale revision");transition(old,next);verifyDerivedWitness(old,next,receipt,restore,abandon,witness);verifyProductCbr(old,next,receipt,restore,abandon,cbr,purpose);guardPrepared(old,next,receipt,prepared);
            Map<UUID,Row> previous=rows(old),incoming=rows(next);
            validateRows(previous,incoming,abandon);
            for(Row r:incoming.values())if(!equal(previous.get(r.book.id),r))writeRow(r);
            fault.phase("rows-before-authority");
            migration(old,next);
            ContentValues h=new ContentValues();h.put("revision",next.revision);h.put("mode",next.mode.name());h.put("export_digest",next.exportDigest);
            if(db.update("authority",h,"singleton=1 AND revision=?",new String[]{Long.toString(expected)})!=1)throw new IOException("CAS failed");
            if(receipt!=null)writeReceipt(receipt,next);if(prepared!=null)writePreparedWitness(prepared);if(restore!=null)writeRestore(restore,next);if(abandon!=null)writeAbandon(old,next,abandon);fault.phase("authority-before-commit");db.setTransactionSuccessful();
        }catch(RuntimeException failure){throw new IOException("Logical transaction failed",failure);}finally{db.endTransaction();}
        fault.phase("after-commit");
    }
    @Override public void close(){db.close();}
}
