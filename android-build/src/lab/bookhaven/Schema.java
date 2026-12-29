package lab.bookhaven;
/** Authoritative DB schema: immutable generations, refs and durable intent. */
public final class Schema {
    private Schema() {}
    public static final String[] DDL = {
      "CREATE TABLE generations(generation TEXT PRIMARY KEY NOT NULL, sha256 TEXT NOT NULL CHECK(length(sha256)=64), format TEXT NOT NULL CHECK(format IN ('pdf','epub','cbz','cbr','txt')), size INTEGER NOT NULL CHECK(size>0))",
      "CREATE TABLE entries(entry_id TEXT PRIMARY KEY NOT NULL, generation TEXT NOT NULL REFERENCES generations(generation) ON DELETE RESTRICT, page INTEGER NOT NULL DEFAULT 0 CHECK(page>=0))",
      "CREATE TABLE intents(generation TEXT PRIMARY KEY NOT NULL, entry_id TEXT NOT NULL, prior_generation TEXT REFERENCES generations(generation) ON DELETE RESTRICT, sha256 TEXT NOT NULL CHECK(length(sha256)=64), format TEXT NOT NULL, size INTEGER NOT NULL CHECK(size>0), phase TEXT NOT NULL CHECK(phase IN ('prepared','done','abandoned')))",
      "CREATE INDEX entries_by_generation ON entries(generation)",
      "CREATE INDEX intents_by_phase ON intents(phase)"
    };
    public static final String ENTRY_SELECT =
      "SELECT e.entry_id,e.generation,g.sha256,g.format,g.size,e.page FROM entries e JOIN generations g ON e.generation=g.generation";
}
