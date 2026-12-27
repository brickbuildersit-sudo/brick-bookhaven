// Dedicated synthetic fault profile; never included in default stage or retail.
function sub(s,a,b){if(s.split(a).length!==2)throw Error('Import fault preimage '+a.slice(0,70));return s.replace(a,b);}
export function stageImportFault(source){
 source=source.replaceAll('\r\n','\n');
 let s=sub(source,'private UUID authorizedOperation,authorizedMedia,authorizedToken;', 'private boolean labIoArmed;private UUID authorizedOperation,authorizedMedia,authorizedToken;');
 s=sub(s,'new StrictDerivedPolicy(),p->{},()->revoked','new StrictDerivedPolicy(),this::labMediaFault,()->revoked');
 s=sub(s,'private InputStream open(Fixture f)throws IOException{return source.open(f.name);}',`private InputStream open(Fixture f)throws IOException{
        InputStream original=source.open(f.name);if(!labIoArmed)return original;
        return new FilterInputStream(original){@Override public int read(byte[] b,int off,int n)throws IOException{return super.read(b,off,Math.min(n,4096));}};
    }
    private void labMediaFault(String phase)throws IOException{
        if(labIoArmed&&"chunk".equals(phase)){labIoArmed=false;android.util.Log.i("BH_IMPORT_FAULT","PARTIAL_IO_TXT");throw new IOException("Synthetic partial-write I/O fault");}
    }`);
 s=sub(s,'try{if(!blobs.verify(ref))repo.ingest(rev+1,op,ref.id,token);ingestDerived(rev+1,op,b,f,token);repo.commit(rev+1,op);}',`try{
            labIoArmed=!resume&&"new.txt".equals(f.name);
            if(!blobs.verify(ref))repo.ingest(rev+1,op,ref.id,token);
            ingestDerived(rev+1,op,b,f,token);
            if(!resume&&"new.pdf".equals(f.name))NormalizedStateStore.LAB_QUOTA.set(true);
            repo.commit(rev+1,op);
        }`);
 return sub(s,'finally{authorizedFixture=null;authorizedCover=null;authorizedOperation=authorizedMedia=authorizedToken=null;}','finally{labIoArmed=false;NormalizedStateStore.LAB_QUOTA.set(false);authorizedFixture=null;authorizedCover=null;authorizedOperation=authorizedMedia=authorizedToken=null;}');
}
export function stageQuotaStore(source){
 source=source.replaceAll('\r\n','\n');
 let s=sub(source,'private final SQLiteDatabase db;',`public static final java.util.concurrent.atomic.AtomicBoolean LAB_QUOTA=new java.util.concurrent.atomic.AtomicBoolean();
    private final SQLiteDatabase db;`);
 s=sub(s,`private void commit(long expected,State next,Receipt receipt)throws IOException{
        db.beginTransaction();`,`private void commit(long expected,State next,Receipt receipt)throws IOException{
        boolean quota=LAB_QUOTA.getAndSet(false);long previousMax=quota?db.getMaximumSize():0;
        if(quota){long pages;try(Cursor c=db.rawQuery("PRAGMA page_count",null)){if(!c.moveToFirst())throw new IOException("Quota probe");pages=c.getLong(0);}
            long currentBytes=pages*db.getPageSize();if(currentBytes<=0)throw new IOException("Quota size");db.setMaximumSize(currentBytes);}
        db.beginTransaction();`);
 s=sub(s,'fault.phase("rows-before-authority");',`fault.phase("rows-before-authority");
            if(quota){db.execSQL("CREATE TABLE lab_quota_probe(bytes BLOB)");db.execSQL("INSERT INTO lab_quota_probe VALUES(zeroblob(1048576))");throw new IOException("SQLite quota probe unexpectedly fit");}`);
 return sub(s,'}catch(RuntimeException failure){throw new IOException("Logical transaction failed",failure);}finally{db.endTransaction();}',`}catch(RuntimeException failure){if(quota&&failure instanceof android.database.sqlite.SQLiteFullException)android.util.Log.i("BH_IMPORT_FAULT","SQLITE_FULL_PDF");throw new IOException("Logical transaction failed",failure);}finally{try{db.endTransaction();}finally{if(quota)db.setMaximumSize(previousMax);}}`);
}
