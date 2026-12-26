package org.brick.bookhaven.r13;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import org.json.JSONObject;

/** Native reading positions, including version-1 to version-2 migration. */
final class ReadingPositionStore extends SQLiteOpenHelper {
        ReadingPositionStore(Context context) { super(context, "bookhaven-reading.db", null, 2); }
        @Override public void onCreate(SQLiteDatabase db) {
            db.execSQL("CREATE TABLE position (book TEXT PRIMARY KEY, page INTEGER NOT NULL, block INTEGER NOT NULL, narrating INTEGER NOT NULL, updatedAt INTEGER NOT NULL, structureVersion INTEGER NOT NULL DEFAULT 0)");
        }
        @Override public void onUpgrade(SQLiteDatabase db, int previous, int next) {
            if (previous < 2) db.execSQL("ALTER TABLE position ADD COLUMN structureVersion INTEGER NOT NULL DEFAULT 0");
        }
        boolean save(String id, int page, int block, boolean narrating, long time, int structureVersion) {
            if (id == null || id.isEmpty() || id.length() > 160 || page < 0 || block < 0 || time<0 || time>System.currentTimeMillis()+60000L) return false;
            try {
                ContentValues row = new ContentValues();
                row.put("book", id);
                row.put("page", page);
                row.put("block", block);
                row.put("narrating", narrating ? 1 : 0);
                row.put("updatedAt", time);
                row.put("structureVersion", Math.max(0, structureVersion));
                SQLiteDatabase db=getWritableDatabase();
                db.beginTransaction();
                try {
                    try(Cursor existing=db.query("position",new String[]{"updatedAt"},"book=?",new String[]{id},null,null,null)){
                        if(existing.moveToFirst() && existing.getLong(0)>time){db.setTransactionSuccessful();return true;}
                    }
                    boolean saved=db.insertWithOnConflict("position",null,row,SQLiteDatabase.CONFLICT_REPLACE)!=-1;
                    if(saved)db.setTransactionSuccessful();
                    return saved;
                }finally{db.endTransaction();}
            } catch (Exception e) { return false; }
        }
    String read() {
            JSONObject result = new JSONObject();
            try (Cursor rows = getReadableDatabase().query("position",
                    new String[]{"book", "page", "block", "narrating", "updatedAt", "structureVersion"}, null, null, null, null, null)) {
                while (rows.moveToNext()) {
                    JSONObject row = new JSONObject();
                    row.put("page", rows.getInt(1)); row.put("block", rows.getInt(2));
                    row.put("narrating", rows.getInt(3) != 0); row.put("updatedAt", rows.getLong(4));
                    row.put("structureVersion", rows.getInt(5));
                    result.put(rows.getString(0), row);
                }
            } catch (Exception ignored) { }
            return result.toString();
        }
    void forget(String id) {
            if (id != null) try { getWritableDatabase().delete("position", "book = ?", new String[]{id}); } catch (Exception ignored) { }
        }
}
