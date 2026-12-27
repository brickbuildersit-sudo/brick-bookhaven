package lab.bookhaven.logical;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.*;
import java.nio.file.*;
import lab.bookhaven.MediaLab;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Lab SQLite CAS authority. Metadata/ref snapshot is bounded to 512 KiB; no media BLOBs.
 * Production requires normalized tables + paginated SQL rather than whole snapshot writes.
 */
public final class SqliteStateStore implements Store,AutoCloseable {
    private final SQLiteDatabase db;
    private SqliteStateStore(SQLiteDatabase db){this.db=db;}
    public static SqliteStateStore open(Path root)throws IOException{
        return MediaLab.locked(root,()->{
            Path path=root.resolve("logical-lab.sqlite");boolean exists=Files.isRegularFile(path,LinkOption.NOFOLLOW_LINKS);
            if(!exists&&Files.exists(path,LinkOption.NOFOLLOW_LINKS))throw new IOException("Invalid logical authority");
            // Refuse empty logical bootstrap over existing native media. Independent install marker still needed in production.
            if(!exists&&Files.isDirectory(root.resolve("media"),LinkOption.NOFOLLOW_LINKS))try(DirectoryStream<Path> ds=Files.newDirectoryStream(root.resolve("media"))){if(ds.iterator().hasNext())throw new IOException("Missing logical authority");}
            SQLiteDatabase db=SQLiteDatabase.openOrCreateDatabase(path.toFile(),null);
            try{
                db.setForeignKeyConstraintsEnabled(true);
                try(Cursor c=db.rawQuery("PRAGMA journal_mode=DELETE",null)){if(!c.moveToFirst()||!"delete".equalsIgnoreCase(c.getString(0)))throw new IOException("Journal unsupported");}
                db.execSQL("PRAGMA synchronous=FULL");
                try(Cursor c=db.rawQuery("PRAGMA synchronous",null)){if(!c.moveToFirst()||c.getInt(0)!=2)throw new IOException("FULL unsupported");}
                if(!exists){
                    db.beginTransaction();try{
                        db.execSQL("CREATE TABLE logical_state(singleton INTEGER PRIMARY KEY CHECK(singleton=1), revision INTEGER NOT NULL, sha256 TEXT NOT NULL, metadata BLOB NOT NULL CHECK(length(metadata)<=524288))");
                        ContentValues row=values(State.empty());row.put("singleton",1);db.insertOrThrow("logical_state",null,row);db.setVersion(1);db.setTransactionSuccessful();
                    }finally{db.endTransaction();}
                }
                if(db.getVersion()!=1)throw new IOException("Schema mismatch");
                try(Cursor c=db.rawQuery("PRAGMA quick_check",null)){if(!c.moveToFirst()||!"ok".equals(c.getString(0)))throw new IOException("SQLite integrity");}
                SqliteStateStore result=new SqliteStateStore(db);result.read();return result;
            }catch(IOException|RuntimeException failure){db.close();throw new IOException("Logical authority unavailable",failure);}
        });
    }
    private static ContentValues values(State s)throws IOException{
        byte[] bytes=Codec.encode(s);ContentValues row=new ContentValues();row.put("revision",s.revision);row.put("sha256",LogicalRepository.sha256(bytes));row.put("metadata",bytes);return row;
    }
    @Override public State read()throws IOException{
        try(Cursor c=db.rawQuery("SELECT revision,sha256,metadata FROM logical_state WHERE singleton=1",null)){
            if(!c.moveToFirst())throw new IOException("Missing logical authority");
            byte[] bytes=c.getBlob(2);if(!LogicalRepository.sha256(bytes).equals(c.getString(1)))throw new IOException("Metadata digest mismatch");
            State state=Codec.decode(bytes);if(state.revision!=c.getLong(0))throw new IOException("Revision mismatch");return state;
        }catch(RuntimeException failure){throw new IOException("Logical read failed",failure);}
    }
    @Override public void compareAndSet(long expected,State next)throws IOException{
        if(next.revision!=expected+1)throw new IOException("Revision mismatch");
        ContentValues encoded=values(next);
        db.beginTransaction();
        try{
            if(read().revision!=expected||db.update("logical_state",encoded,"singleton=1 AND revision=?",new String[]{Long.toString(expected)})!=1)throw new IOException("Stale revision");
            db.setTransactionSuccessful();
        }catch(RuntimeException failure){throw new IOException("Logical commit failed",failure);}
        finally{db.endTransaction();}
    }
    public void close(){db.close();}
}
