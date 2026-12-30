package lab.bookhaven.logical;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import org.json.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Exact R50.5 removedProgress shape, real migration journal and Android JSON/SQLite. */
public final class ProductLegacyHistoryTest {
    private static final String EXPORT=String.join("",Collections.nCopies(64,"e"));
    private static final String EXPECTATIONS=String.join("",Collections.nCopies(64,"c"));
    private static final String DRIVE="synthetic-drive-alias";
    private static void require(boolean value,String message){if(!value)throw new AssertionError(message);}
    private interface Checked {void run()throws Exception;}
    private static void denied(Checked action)throws Exception{try{action.run();throw new AssertionError("History reattachment accepted");}catch(java.io.IOException expected){}}
    private static Book admitted(String content,String name,String... aliases)throws Exception{
        byte[] bytes=content.getBytes(StandardCharsets.UTF_8);
        SourceProof proof=SourceProof.read(new ByteArrayInputStream(bytes),bytes.length,()->false);
        Ref source=new Ref(UUID.randomUUID(),proof.rawSha,"txt",proof.size);
        return new Book(UUID.randomUUID(),UUID.randomUUID(),name,"txt",Arrays.asList(aliases),
            Collections.emptyList(),0,"{}",new JSONObject().put("contentHash",proof.fingerprint).toString(),Collections.singletonMap("source",source));
    }
    private static State state(Map<UUID,Book> live,Map<UUID,Book> pending,Map<UUID,Book> retired){
        return new State(3,Mode.ACTIVE,EXPORT,live,pending,retired);
    }
    private static State empty(){return state(Collections.emptyMap(),Collections.emptyMap(),Collections.emptyMap());}
    private static JSONObject mark()throws JSONException{return new JSONObject().put("block","p1").put("offset",7);}
    private static JSONObject readerRecord()throws JSONException{
        return new JSONObject().put("anchor",mark()).put("marks",new JSONArray().put(mark())).put("notes",new JSONArray());
    }
    private static JSONObject legacyPrior(String identity)throws JSONException{
        return new JSONObject().put("identity",identity).put("page",3).put("bookmark",2)
            .put("collectionPathOverride",new JSONArray().put(new JSONObject().put("id","qa").put("title","Favoritos QA")));
    }
    private static byte[] envelope(JSONObject removed,String readerIdentity)throws Exception{
        JSONObject demo=new JSONObject().put("title","El b\u00faho de la luna").put("content","Sintetico");
        JSONObject shelf=new JSONObject().put("books",new JSONArray().put(demo)).put("bookIndex",0).put("positions",new JSONObject().put("0",0)).put("removedProgress",removed);
        return new JSONObject().put("bookhaven-lab-state",shelf.toString()).put("bookhaven-lab-state-recovery-v1",JSONObject.NULL)
            .put("bookhaven.reader.v2",new JSONObject().put(readerIdentity,readerRecord()).toString()).put("bookhaven.comic.reader.v1",JSONObject.NULL)
            .toString().getBytes(StandardCharsets.UTF_8);
    }
    private static ProductLegacyHistory activeJournal(SQLiteDatabase db,byte[] payload)throws Exception{
        ProductMigrationJournal journal=new ProductMigrationJournal(db);
        String browser=CatalogTranscriptStore.digest(payload);
        journal.begin(browser,EXPORT,EXPECTATIONS);journal.saveInventory(EXPORT,payload);journal.saveInventory(EXPORT,payload);
        journal.transition(journal.read(),"COPYING","SEALED");journal.reconcile(empty());
        require("ACTIVE".equals(journal.read().phase),"journal phase");
        return journal.inventory(EXPORT);
    }
    private static void exactLegacyHistory()throws Exception{
        Book incoming=admitted("old R50.5 exact source","renamed.txt",DRIVE);
        String fingerprint=incoming.refs.get("source").sha;JSONObject prior=legacyPrior(fingerprint);
        byte[] payload=envelope(new JSONObject().put(fingerprint,prior).put(DRIVE,prior),fingerprint);
        try(SQLiteDatabase db=SQLiteDatabase.create(null)){
            ProductLegacyHistory history=activeJournal(db,payload);
            Book restored=history.mergeOnImport(incoming,empty(),(book,rev)->false);
            require(restored.page==3,"R50.5 removed legacy hash must restore page");
            require(restored.id.equals(incoming.id)&&restored.incarnation.equals(incoming.incarnation)&&restored.refs.equals(incoming.refs),"Native admission identity changed");
            require(ReaderDelta.canonical(new JSONObject(restored.readerRecord).getJSONObject("text")).equals(ReaderDelta.canonical(readerRecord())),"Reader anchor/marks changed");
            require(restored.collections.size()==1&&"Favoritos QA".equals(new JSONObject(restored.collections.get(0)).getString("title")),"Collection lost");
            require(new JSONObject(restored.legacyMetadata).getJSONObject("legacyShelfProgress").getInt("bookmark")==2,"Legacy bookmark lost");
            Book retry=admitted("old R50.5 exact source","retry.txt",DRIVE),different=admitted("different bytes","renamed.txt",DRIVE);
            UUID op=UUID.randomUUID();
            for(State consumed:Arrays.asList(
                state(Collections.singletonMap(restored.id,restored),Collections.emptyMap(),Collections.emptyMap()),
                state(Collections.emptyMap(),Collections.singletonMap(op,restored),Collections.emptyMap()),
                state(Collections.emptyMap(),Collections.emptyMap(),Collections.singletonMap(restored.id,restored)))){
                denied(()->history.mergeOnImport(retry,consumed,(book,rev)->false));
            }
            require(history.mergeOnImport(different,empty(),(book,rev)->false)==different,"Different bytes restored via Drive alias");
            try(Cursor cursor=db.rawQuery("SELECT payload FROM product_legacy_inventory WHERE singleton=1",null)){
                require(cursor.moveToFirst()&&Arrays.equals(payload,cursor.getBlob(0)),"Legacy bytes changed");
            }
        }
    }
    private static void ambiguousAliasDenied()throws Exception{
        Book incoming=admitted("same bytes ambiguous alias","other.txt",DRIVE);
        String fingerprint=incoming.refs.get("source").sha;JSONObject prior=legacyPrior(fingerprint);
        JSONObject ambiguous=new JSONObject().put("ambiguous",true).put("identities",new JSONArray().put(fingerprint).put("different"));
        byte[] payload=envelope(new JSONObject().put(fingerprint,prior).put(DRIVE,ambiguous),fingerprint);
        try(SQLiteDatabase db=SQLiteDatabase.create(null)){
            ProductLegacyHistory history=activeJournal(db,payload);
            require(history.mergeOnImport(incoming,empty(),(book,rev)->false)==incoming,"Ambiguous alias restored");
        }
    }
    private static void verifyRestored(Book expected,Book actual)throws Exception{
        require(actual.page==expected.page&&actual.readerRecord.equals(expected.readerRecord)&&actual.collections.equals(expected.collections),"Abandoned retry lost reader/history/collection");
        require(new JSONObject(actual.legacyMetadata).getJSONObject("legacyShelfProgress").getInt("bookmark")==2,"Abandoned retry lost bookmark");
    }
    private static void actualAbandonedHistory(Path testRoot,boolean entryIdentity)throws Exception{
        Path root=Files.createTempDirectory(testRoot,"history-retry-");
        Book first=admitted("history retry exact bytes","first.txt",DRIVE),retry=admitted("history retry exact bytes","retry.txt",DRIVE);
        String fingerprint=first.refs.get("source").sha,identity=entryIdentity?"entry:"+UUID.randomUUID():fingerprint;
        JSONObject prior=legacyPrior(identity);byte[] payload=envelope(new JSONObject().put(fingerprint,prior).put(DRIVE,prior),identity);
        UUID abandonedOp=UUID.randomUUID();Book pending;
        try(NormalizedStateStore store=NormalizedStateStore.openProduct(root,phase->{})){
            store.enableRemovals();store.enableRestores();ProductMigrationJournal journal=store.productMigrationJournal();
            journal.begin(CatalogTranscriptStore.digest(payload),EXPORT,EXPECTATIONS);journal.saveInventory(EXPORT,payload);
            store.compareAndSet(0,new State(1,Mode.SHADOW,EXPORT,Collections.emptyMap(),Collections.emptyMap()));
            journal.transition(journal.read(),"COPYING","SEALED");
            store.compareAndSet(1,new State(2,Mode.ACTIVE,EXPORT,Collections.emptyMap(),Collections.emptyMap()));journal.reconcile(store.read());
            pending=journal.inventory(EXPORT).mergeOnImport(first,store.read(),store::abandonedImportRetry);
            require(pending.page==3,"Initial removed history missing");
            store.compareAndSet(2,new State(3,Mode.ACTIVE,EXPORT,Collections.emptyMap(),Collections.singletonMap(abandonedOp,pending)));
            store.abandonProductPending(3,abandonedOp,pending);
        }
        try(NormalizedStateStore store=NormalizedStateStore.openProduct(root,phase->{})){
            store.enableRemovals();store.enableRestores();ProductLegacyHistory history=store.productMigrationJournal().inventory(EXPORT);
            State after=store.read();require(after.revision==4,"Abandoned cold revision");
            denied(()->history.mergeOnImport(retry,after,(book,rev)->{throw new java.io.IOException("Unverified retirement receipt");}));
            Book restored=history.mergeOnImport(retry,after,store::abandonedImportRetry);verifyRestored(pending,restored);
            require(restored.id.equals(retry.id)&&restored.incarnation.equals(retry.incarnation)&&!restored.id.equals(pending.id),"Retry reused abandoned identity");
            require(restored.refs.equals(retry.refs),"Retry changed native source proof");
            store.compareAndSet(4,new State(5,Mode.ACTIVE,EXPORT,Collections.emptyMap(),Collections.singletonMap(UUID.randomUUID(),restored),after.retired));
            store.compareAndSet(5,new State(6,Mode.ACTIVE,EXPORT,Collections.singletonMap(restored.id,restored),Collections.emptyMap(),after.retired));
            denied(()->history.mergeOnImport(first,store.read(),store::abandonedImportRetry));
            Receipt removal=new Receipt(UUID.randomUUID(),restored.id,restored.incarnation,6,Codec.digestBooks(Collections.singletonMap(restored.id,restored)),"remove");
            Map<UUID,Book> retired=new LinkedHashMap<>(after.retired);retired.put(restored.id,restored);
            store.compareAndSetReceipt(6,new State(7,Mode.ACTIVE,EXPORT,Collections.emptyMap(),Collections.emptyMap(),retired),removal);
            denied(()->history.mergeOnImport(first,store.read(),store::abandonedImportRetry));
        }
    }
    public static void main(String[] args)throws Exception{
        require(args.length==1&&args[0].startsWith("/data/local/tmp/bh-legacy-history-"),"Disposable test root required");
        exactLegacyHistory();ambiguousAliasDenied();actualAbandonedHistory(Paths.get(args[0]),false);actualAbandonedHistory(Paths.get(args[0]),true);
        System.out.println("PASS ProductLegacyHistory: actual Android journal, R50.5 hash identity, once-only restore, ambiguity denied");
    }
}
