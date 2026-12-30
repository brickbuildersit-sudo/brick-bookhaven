package lab.bookhaven.logical;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Typed view of preserved exact old browser metadata. Not original media or alternate
 * authority. Existing removed-progress aliases can restore one unambiguous record on reimport. */
final class ProductLegacyHistory {
    static final int MAX_INVENTORY=4*1024*1024;
    private final JSONObject shelf,text,graphic;
    private final String browserDigest;
    ProductLegacyHistory(byte[] raw)throws IOException{
        if(raw.length<1||raw.length>MAX_INVENTORY)throw new IOException("Legacy inventory size");
        browserDigest=CatalogTranscriptStore.digest(raw);
        try{
            JSONObject envelope=new JSONObject(new String(raw,StandardCharsets.UTF_8));
            if(envelope.length()!=4||!envelope.has("bookhaven-lab-state")||!envelope.has("bookhaven-lab-state-recovery-v1")||!envelope.has("bookhaven.reader.v2")||!envelope.has("bookhaven.comic.reader.v1")||!envelope.isNull("bookhaven-lab-state-recovery-v1"))throw new IOException("Legacy inventory fields");
            shelf=parse(envelope,"bookhaven-lab-state");text=parse(envelope,"bookhaven.reader.v2");graphic=parse(envelope,"bookhaven.comic.reader.v1");
            validateRemoved(removed());demo();roomPreferences();
        }catch(JSONException failure){throw new IOException("Legacy inventory",failure);}
    }
    private static JSONObject parse(JSONObject e,String key)throws JSONException{if(e.isNull(key))return new JSONObject();return new JSONObject(e.getString(key));}
    private JSONObject removed(){JSONObject r=shelf.optJSONObject("removedProgress");return r==null?new JSONObject():r;}
    private static void validateRemoved(JSONObject rows)throws IOException,JSONException{
        if(rows.length()>5000)throw new IOException("Legacy history bound");
        Iterator<String> keys=rows.keys();while(keys.hasNext()){
            String key=keys.next();if(key.isEmpty()||key.getBytes(StandardCharsets.UTF_8).length>512||Arrays.asList("__proto__","prototype","constructor").contains(key))throw new IOException("Legacy alias");
            JSONObject record=rows.getJSONObject(key);
            if(record.optBoolean("ambiguous",false)){JSONArray ids=record.getJSONArray("identities");if(ids.length()<2||ids.length()>5000)throw new IOException("Ambiguous history");}
            else if(record.getString("identity").isEmpty())throw new IOException("Removed identity");
        }
    }
    JSONObject demo()throws IOException,JSONException{
        JSONArray books=shelf.optJSONArray("books");if(books==null)return null;
        JSONObject found=null;
        for(int i=0;i<books.length();i++){JSONObject b=books.getJSONObject(i);if(b.has("format")&&!b.isNull("format"))continue;
            if(found!=null||!"El búho de la luna".equals(b.optString("title"))||!b.has("content")||b.getString("content").length()>900000)throw new IOException("Unknown demonstration record");
            JSONObject positions=shelf.optJSONObject("positions"),bookmarks=shelf.optJSONObject("bookmarks");
            found=new JSONObject().put("book",b).put("index",i).put("page",positions==null?0:positions.optInt(Integer.toString(i),0))
                .put("bookmark",bookmarks==null?JSONObject.NULL:bookmarks.opt(Integer.toString(i))).put("reader",text.optJSONObject("demo:El búho de la luna"));
        }
        return found;
    }
    private String legacyId(JSONObject book,String field,String role,int index)throws IOException,JSONException{
        if(!book.isNull(field)){
            String id=book.getString(field);
            if(!id.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))throw new IOException("Legacy identity");
            return id;
        }
        String hash=CatalogTranscriptStore.digest(("bookhaven-native-migration-id-v1:"+browserDigest+":"+role+":"+index).getBytes(StandardCharsets.UTF_8));
        return hash.substring(0,8)+"-"+hash.substring(8,12)+"-5"+hash.substring(13,16)+"-"+Integer.toHexString((Character.digit(hash.charAt(16),16)&3)|8)+hash.substring(17,20)+"-"+hash.substring(20,32);
    }
    JSONObject roomPreferences()throws IOException,JSONException{
        JSONObject prefs=new JSONObject();
        for(String key:Arrays.asList("motion","fire","window","windowOpen","chair","telescope","decorItems","packSettings","chispas"))
            if(shelf.has(key))prefs.put(key,shelf.get(key));
        JSONArray books=shelf.optJSONArray("books");
        int selected=shelf.optInt("bookIndex",0);
        Object selectedEntry=JSONObject.NULL;
        if(books!=null&&selected>=0&&selected<books.length()){
            JSONObject b=books.getJSONObject(selected);
            if(!b.isNull("format"))selectedEntry=legacyId(b,"entryId","entry",selected);
        }
        JSONObject result=new JSONObject().put("prefs",prefs).put("selectedEntryId",selectedEntry);
        if(result.toString().getBytes(StandardCharsets.UTF_8).length>32768)throw new IOException("Legacy preferences bound");
        return result;
    }
    /** The root must be unique in the immutable browser inventory, not inferred from title or native aliases. */
    UUID[] uniqueDerivedRoot(String format,String rawHash,String legacyKey,boolean graphic)throws IOException{
        if(!ProductDerivedTxtRestore.rebindFormat(format))throw new IOException("Derived reflow format unavailable");
        try{
            JSONArray books=shelf.optJSONArray("books");UUID[] root=null;
            if(books!=null)for(int i=0;i<books.length();i++){
                JSONObject b=books.getJSONObject(i);if(!format.equals(b.optString("format"))||!rawHash.equals(b.optString("contentHash")))continue;
                if(root!=null||!legacyKey.equals(b.optString(graphic?"comicKey":"textKey")))throw new IOException("Ambiguous derived origin");
                if(("epub".equals(format)||"cbr".equals(format))&&!b.isNull(graphic?"textKey":"comicKey"))throw new IOException("Ambiguous EPUB origin profile");
                root=new UUID[]{UUID.fromString(legacyId(b,"entryId","entry",i)),UUID.fromString(legacyId(b,"incarnation","incarnation",i))};
            }
            if(root==null)throw new IOException("Derived TXT origin unavailable");return root;
        }catch(JSONException|IllegalArgumentException e){throw new IOException("Derived TXT origin invalid",e);}
    }
    void verifyLive(State state)throws IOException,JSONException{
        JSONArray books=shelf.optJSONArray("books");Set<UUID> ids=new HashSet<>();
        if(books!=null)for(int i=0;i<books.length();i++){
            JSONObject b=books.getJSONObject(i);if(!b.has("format")||b.isNull("format"))continue;
            UUID id=UUID.fromString(legacyId(b,"entryId","entry",i));Book nativeBook=state.books.get(id);
            if(!ids.add(id)||nativeBook==null||!nativeBook.incarnation.toString().equals(legacyId(b,"incarnation","incarnation",i))||!nativeBook.format.equals(b.getString("format"))||!nativeBook.title.equals(b.getString("title")))throw new IOException("Legacy live projection");
        }
        if(ids.size()!=state.books.size())throw new IOException("Legacy catalog count");
    }
    /** Reuse exact old identity only when a single historical alias record is unambiguous,
     * and that old identity is not already present in native live/pending/retired state. */
    interface AbandonedImportEvidence {boolean retry(Book book,long revision)throws IOException;}
    Book mergeOnImport(Book incoming,State state,AbandonedImportEvidence abandoned)throws IOException{
        try{
            JSONObject prior=uniquePrior(incoming);if(prior==null)return incoming;
            String identity=prior.getString("identity");
            boolean entryIdentity=identity.startsWith("entry:");
            if(!entryIdentity&&!eligibleLegacyIdentity(identity))throw new IOException("Unsupported legacy history identity");
            UUID historicalId=entryIdentity?UUID.fromString(identity.substring(6)):null;
            assertHistoryAvailable(incoming,identity,historicalId,state,abandoned);
            // A previously abandoned attempt reserved its native identity forever.
            // Its old journal history may be retried, using this admission instead.
            UUID id=historicalId!=null&&!state.retired.containsKey(historicalId)?historicalId:incoming.id;
            if(state.books.containsKey(id)||state.retired.containsKey(id)||state.pending.values().stream().anyMatch(b->b.id.equals(id)))throw new IOException("History entry identity unavailable");
            return restored(incoming,id,identity,prior);
        }catch(JSONException|IllegalArgumentException failure){throw new IOException("Legacy history restore",failure);}
    }
    private static boolean eligibleLegacyIdentity(String identity){
        return !identity.isEmpty()&&identity.getBytes(StandardCharsets.UTF_8).length<=512&&!identity.startsWith("demo:")&&!Arrays.asList("__proto__","prototype","constructor").contains(identity);
    }
    private static boolean matchesHistory(Book book,String fingerprint,String identity,UUID historicalId)throws JSONException{
        JSONObject metadata=new JSONObject(book.legacyMetadata),prior=metadata.optJSONObject("legacyShelfProgress");
        return book.id.equals(historicalId)||fingerprint.equals(metadata.optString("contentHash"))||prior!=null&&identity.equals(prior.optString("identity"));
    }
    /** Old history can only be reused after a verified never-committed abandonment. */
    private static void assertHistoryAvailable(Book incoming,String identity,UUID historicalId,State state,AbandonedImportEvidence abandoned)throws IOException,JSONException{
        String fingerprint=new JSONObject(incoming.legacyMetadata).getString("contentHash");
        for(Map<UUID,Book> active:Arrays.asList(state.books,state.pending))for(Book book:active.values()){
            if(matchesHistory(book,fingerprint,identity,historicalId))throw new IOException("Legacy history already bound");
        }
        for(Book book:state.retired.values()){
            if(matchesHistory(book,fingerprint,identity,historicalId)&&!abandoned.retry(book,state.revision))throw new IOException("Legacy history already committed");
        }
    }
    private JSONObject uniquePrior(Book incoming)throws JSONException,IOException{
        JSONObject rows=removed(),prior=null;String fingerprint=new JSONObject(incoming.legacyMetadata).optString("contentHash");
        // Old Drive aliases alone can refer to a newer file revision. Never restore position
        // into different source bytes; preserve history for explicit future reconciliation.
        if(fingerprint.isEmpty()||!rows.has(fingerprint))return null;
        prior=rows.optJSONObject(fingerprint);if(prior==null||prior.optBoolean("ambiguous"))return null;
        for(String alias:incoming.aliases){JSONObject candidate=rows.optJSONObject(alias);if(candidate==null)continue;
            if(candidate.optBoolean("ambiguous"))return null;
            if(prior==null)prior=candidate;else if(!prior.getString("identity").equals(candidate.getString("identity"))||!ReaderDelta.canonical(prior).equals(ReaderDelta.canonical(candidate)))return null;
        }return prior;
    }
    private static JSONObject historicalRecord(JSONObject records,String identity,JSONObject prior)throws JSONException{
        JSONObject record=records.optJSONObject(identity);
        if(record==null&&prior.has("legacyReaderIdentity"))record=records.optJSONObject(prior.getString("legacyReaderIdentity"));
        return record;
    }
    private Book restored(Book incoming,UUID id,String identity,JSONObject prior)throws JSONException,IOException{
        JSONObject reader=new JSONObject();JSONObject oldText=historicalRecord(text,identity,prior),oldGraphic=historicalRecord(graphic,identity,prior);
        if(oldText!=null)reader.put("text",oldText);if(oldGraphic!=null)reader.put("graphic",oldGraphic);
        JSONObject metadata=new JSONObject(incoming.legacyMetadata).put("legacyShelfProgress",prior);
        List<String> collections=incoming.collections;JSONArray path=prior.optJSONArray("collectionPathOverride");
        if(path!=null){collections=new ArrayList<>();for(int i=0;i<path.length();i++){JSONObject item=path.getJSONObject(i);collections.add(new JSONObject().put("id",item.getString("id")).put("title",item.getString("title")).toString());}}
        int page="pdf".equals(incoming.format)?Math.max(1,prior.optInt("pdfPage",1)):Arrays.asList("cbz","cbr").contains(incoming.format)?0:Math.max(0,prior.optInt("page",0));
        return new Book(id,incoming.incarnation,incoming.title,incoming.format,incoming.aliases,collections,page,reader.toString(),metadata.toString(),incoming.refs);
    }
}
