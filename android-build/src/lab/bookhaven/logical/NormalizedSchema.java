package lab.bookhaven.logical;
final class NormalizedSchema {
    private NormalizedSchema(){}
    static String legacyDerived(String sql){return sql.startsWith("CREATE TABLE media(")?sql.replace("'application/json'))","'application/json','application/x-bh-legacy'))").replace("WHEN 'application/json' THEN 4194304 ELSE","WHEN 'application/json' THEN 4194304 WHEN 'application/x-bh-legacy' THEN 524288 ELSE"):sql;}
    static String cbrPack(String sql){
        return sql.startsWith("CREATE TABLE media(")?sql.replace("'application/json'))","'application/json','application/x-bh-cbr-pages-v1'))").replace("WHEN 'application/json' THEN 4194304 ELSE","WHEN 'application/json' THEN 4194304 WHEN 'application/x-bh-cbr-pages-v1' THEN 420479076 ELSE"):sql;
    }
    static String product(String sql){if(!sql.startsWith("CREATE TABLE media("))return sql;return cbrPack(sql).replace("'application/x-bh-cbr-pages-v1'))","'application/x-bh-cbr-pages-v1','application/x-bh-legacy-v2'))").replace("WHEN 'application/x-bh-cbr-pages-v1' THEN 420479076 ELSE","WHEN 'application/x-bh-cbr-pages-v1' THEN 420479076 WHEN 'application/x-bh-legacy-v2' THEN 420478976 ELSE");}
    static final String RECEIPTS="CREATE TABLE reader_receipts(op_id TEXT PRIMARY KEY NOT NULL,entry_id TEXT NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,incarnation TEXT NOT NULL,before_revision INTEGER NOT NULL CHECK(before_revision>=0),after_revision INTEGER NOT NULL CHECK(after_revision=before_revision+1),digest TEXT NOT NULL CHECK(length(digest)=64),kind TEXT NOT NULL CHECK(kind IN ('page','text','graphic')))";
    static String productReceipts(){return cbrReceipts().replace("'cbr-import'","'cbr-import','cover'");}
    static String cbrReceipts(){return RECEIPTS.replace("'page','text','graphic'","'page','text','graphic','cbr-import'");}
    static final String[] DDL={
      "CREATE TABLE authority(singleton INTEGER PRIMARY KEY CHECK(singleton=1),revision INTEGER NOT NULL CHECK(revision>=0),mode TEXT NOT NULL CHECK(mode IN ('EMPTY','SHADOW','ACTIVE')),export_digest TEXT CHECK(export_digest IS NULL OR length(export_digest)=64))",
      "CREATE TABLE migration_intent(singleton INTEGER PRIMARY KEY CHECK(singleton=1),digest TEXT NOT NULL CHECK(length(digest)=64),phase TEXT NOT NULL CHECK(phase IN ('SHADOW','ACTIVE')),started_revision INTEGER NOT NULL,activated_revision INTEGER)",
      "CREATE TABLE entries(entry_id TEXT PRIMARY KEY NOT NULL,incarnation TEXT NOT NULL,title TEXT NOT NULL CHECK(length(CAST(title AS BLOB))<=200),format TEXT NOT NULL CHECK(format IN ('pdf','epub','cbz','cbr','txt')),metadata TEXT NOT NULL CHECK(length(CAST(metadata AS BLOB))<=32768),phase TEXT NOT NULL CHECK(phase IN ('LIVE','PENDING','RETIRED')),operation_id TEXT UNIQUE,position INTEGER NOT NULL CHECK(position>=0),CHECK((phase='PENDING')=(operation_id IS NOT NULL)))",
      "CREATE INDEX entries_phase_order ON entries(phase,position)",
      "CREATE TABLE media(media_id TEXT PRIMARY KEY NOT NULL,sha256 TEXT NOT NULL CHECK(length(sha256)=64),kind TEXT NOT NULL CHECK(kind IN ('pdf','epub','cbz','cbr','txt','image/png','image/jpeg','application/json')),size INTEGER NOT NULL CHECK(size>0 AND size<=CASE kind WHEN 'pdf' THEN 67108864 WHEN 'epub' THEN 26214400 WHEN 'cbz' THEN 125829120 WHEN 'cbr' THEN 125829120 WHEN 'txt' THEN 1000000 WHEN 'image/png' THEN 8388608 WHEN 'image/jpeg' THEN 8388608 WHEN 'application/json' THEN 4194304 ELSE 0 END))",
      "CREATE TABLE refs(entry_id TEXT NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,slot TEXT NOT NULL CHECK(slot IN ('source','coverFront','coverBack','text','transcript','comicPages','notes')),media_id TEXT NOT NULL REFERENCES media(media_id) ON DELETE RESTRICT,PRIMARY KEY(entry_id,slot))",
      "CREATE INDEX refs_by_media ON refs(media_id)",
      "CREATE TABLE aliases(entry_id TEXT NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,ordinal INTEGER NOT NULL CHECK(ordinal>=0),value TEXT NOT NULL CHECK(length(CAST(value AS BLOB))<=512),PRIMARY KEY(entry_id,ordinal))",
      "CREATE TABLE collections(entry_id TEXT NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,ordinal INTEGER NOT NULL CHECK(ordinal>=0),value TEXT NOT NULL CHECK(length(CAST(value AS BLOB))<=512),PRIMARY KEY(entry_id,ordinal))",
      "CREATE TABLE progress(entry_id TEXT PRIMARY KEY NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,page INTEGER NOT NULL CHECK(page>=0),reader_record TEXT NOT NULL CHECK(length(CAST(reader_record AS BLOB))<=32768))",
      "CREATE TABLE notes(entry_id TEXT NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,ordinal INTEGER NOT NULL CHECK(ordinal>=0),value_json TEXT NOT NULL,PRIMARY KEY(entry_id,ordinal))",
      "CREATE TABLE bookmarks(entry_id TEXT NOT NULL REFERENCES entries(entry_id) ON DELETE RESTRICT,ordinal INTEGER NOT NULL CHECK(ordinal>=0),value_json TEXT NOT NULL,PRIMARY KEY(entry_id,ordinal))"
    };
}
