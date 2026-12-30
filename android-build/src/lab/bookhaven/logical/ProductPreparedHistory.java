package lab.bookhaven.logical;

import java.io.IOException;
import java.util.*;
import org.json.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Restored PDF text may be writable only after fresh exact semantic witnesses.
 * Original graphic progress does not depend on the historical text cache. */
final class ProductPreparedHistory {
    static final String NOT_REQUIRED="NOT_REQUIRED",UNRESOLVED="UNRESOLVED",VERIFIED="VERIFIED";
    static final class Status {
        final String kind;final int anchorPage;
        Status(String kind,int anchorPage){this.kind=kind;this.anchorPage=anchorPage;}
        boolean writable(){return !UNRESOLVED.equals(kind);}
    }
    private final NormalizedStateStore store;
    ProductPreparedHistory(NormalizedStateStore store){this.store=store;}
    private static Status unresolved(){return new Status(UNRESOLVED,0);}
    private static Status ordinary(){return new Status(NOT_REQUIRED,0);}
    private Book ancestor(State state,Book child)throws IOException{
        RestoreRecord link=store.restorationForEntry(child.id);
        if(link==null)return null;
        Book old=state.retired.get(link.oldEntry);
        if(old==null||!"pdf".equals(link.kind)||!child.id.equals(link.newEntry))throw new IOException("Prepared history ancestry");
        ProductCatalogMutations.verifyConsumedRestore(state,old,store.removalForOwner(old.id,old.incarnation),link);
        return old;
    }
    private static JSONObject text(Book book)throws JSONException,IOException{
        JSONObject row=new JSONObject(book.readerRecord);
        if(!row.has("text"))return null;
        JSONObject value=row.getJSONObject("text");
        ReaderDelta.mergePreparedPdf("{}",1,1,value);
        return value;
    }
    static String textDigest(Book book)throws IOException{
        try{
            JSONObject row=new JSONObject(book.readerRecord);
            return row.has("text")?CatalogTranscriptStore.digest(ReaderDelta.canonical(row.get("text")).getBytes(java.nio.charset.StandardCharsets.UTF_8)):null;
        }
        catch(JSONException failure){throw new IOException("Prepared history text",failure);}
    }
    static final class Witness{
        private final Book before,after;final Receipt receipt;final String text,manifest;
        private Witness(Book before,Book after,Receipt receipt,String text,String manifest){
            this.before=before;this.after=after;this.receipt=receipt;this.text=text;this.manifest=manifest;
        }
        void check(State old,State next,Receipt request)throws IOException{
            if(request==null||!receipt.matches(request)||request.before!=old.revision||request.after!=next.revision||
                !ProductCbrRestore.same(before,old.books.get(before.id))||!ProductCbrRestore.same(after,next.books.get(after.id)))
                throw new IOException("Prepared typed witness row");
            Map<UUID,Book> expected=new LinkedHashMap<>(old.books);expected.put(after.id,after);
            if(!Codec.digestBooks(expected).equals(Codec.digestBooks(next.books))||
                !Codec.digestBooks(old.retired).equals(Codec.digestBooks(next.retired))||
                !old.pending.isEmpty()||!next.pending.isEmpty()||old.mode!=next.mode||
                !Objects.equals(old.exportDigest,next.exportDigest))throw new IOException("Prepared typed witness unrelated change");
        }
        Ref source(){return after.refs.get("source");}
    }
    Witness witness(State state,Book book,int page,int pages,String next,Receipt receipt)throws IOException,JSONException{
        if(!VERIFIED.equals(status(state,book,b->pages).kind)||!"text".equals(receipt.kind))throw new IOException("Prepared witness authority");
        validateNext(state,book,page,pages,next);
        Book after=book.progress(page,next);JSONObject value=text(after);
        String manifest=store.transcript2().preparedManifest(owner(state,book,pages),required(value));
        return new Witness(book,after,receipt,textDigest(after),manifest);
    }
    private static boolean sameText(JSONObject value,Book book)throws IOException,JSONException{
        JSONObject previous=text(book);
        return previous!=null&&ReaderDelta.canonical(value).equals(ReaderDelta.canonical(previous));
    }
    private static final class Origin{
        final Book book;final String manifest;
        Origin(Book book,String manifest){this.book=book;this.manifest=manifest;}
    }
    private Origin sealedAncestor(State state,Book old,JSONObject historical)throws IOException,JSONException{
        Set<UUID> seen=new HashSet<>();
        while(old!=null){
            if(!seen.add(old.id)||seen.size()>MAX_BOOKS||!sameText(historical,old))return null;
            // A restored intermediary is trusted only through its typed durable
            // progress witness, never by the presence of a prepared head.
            Book previous=ancestor(state,old);
            if(previous==null)return store.hasTranscriptHistory(old)?new Origin(old,null):null;
            String manifest=store.retiredPreparedWitness(state,old);
            if(manifest!=null)return new Origin(old,manifest);
            old=previous;
        }
        return null;
    }
    private static CatalogTranscriptStore.Owner owner(State state,Book book,int pages)throws IOException{
        Ref ref=book.refs.get("source");
        return new CatalogTranscriptStore.Owner(state.revision,book.id,book.incarnation,ref.id,ref.sha,ref.size,pages);
    }
    private static int sourcePage(String block)throws IOException{
        if(!block.matches("p[1-9][0-9]{0,3}-b(?:0|[1-9][0-9]{0,8})"))throw new IOException("Historical block identity");
        return Integer.parseInt(block.substring(1,block.indexOf('-')));
    }
    private static void add(Map<Integer,Map<String,Integer>> pages,String block,int offset)throws IOException{
        int page=sourcePage(block);
        Map<String,Integer> offsets=pages.computeIfAbsent(page,key->new TreeMap<>());
        offsets.merge(block,offset,Math::max);
    }
    private static void anchor(Map<Integer,Map<String,Integer>> pages,JSONObject anchor)throws IOException,JSONException{
        if(anchor!=null)add(pages,anchor.getString("block"),anchor.getInt("offset"));
    }
    private static void marks(Map<Integer,Map<String,Integer>> pages,JSONArray marks)throws IOException,JSONException{
        if(marks!=null)for(int i=0;i<marks.length();i++)anchor(pages,marks.getJSONObject(i));
    }
    private static void notes(Map<Integer,Map<String,Integer>> pages,JSONArray notes)throws IOException,JSONException{
        if(notes!=null)for(int i=0;i<notes.length();i++){
            JSONObject note=notes.getJSONObject(i);add(pages,note.getString("block"),note.getInt("end"));
        }
    }
    private static Map<Integer,Map<String,Integer>> required(JSONObject historical)throws IOException,JSONException{
        Map<Integer,Map<String,Integer>> pages=new TreeMap<>();
        anchor(pages,historical.optJSONObject("anchor"));anchor(pages,historical.optJSONObject("audio"));
        marks(pages,historical.optJSONArray("marks"));notes(pages,historical.optJSONArray("notes"));
        JSONObject magic=historical.optJSONObject("magic");if(magic!=null)anchor(pages,magic.getJSONObject("page"));
        return pages;
    }
    private Status resolve(State state,Book book,ProductCatalogPort.NativePageProof proof)throws IOException,JSONException{
        Book old=ancestor(state,book);
        if(old==null)return ordinary();
        JSONObject historical=text(old);
        if(historical==null)return ordinary();
        if(historical.optJSONObject("anchor")==null)return unresolved();
        Origin witness=sealedAncestor(state,old,historical);
        if(witness==null||!store.hasTranscriptHistory(book))return unresolved();
        int pages=proof.pageCount(book);
        CatalogTranscriptStore.Owner active=owner(state,book,pages);
        CatalogTranscriptStore transcripts=store.transcript2();
        Map<Integer,Map<String,Integer>> required=required(historical);
        if(!transcripts.matchingHistoricalPages(active,owner(state,witness.book,pages),required))return unresolved();
        if(witness.manifest!=null&&!witness.manifest.equals(transcripts.preparedManifest(active,required)))return unresolved();
        return currentAnchor(book,active,transcripts);
    }
    private static Status currentAnchor(Book book,CatalogTranscriptStore.Owner active,CatalogTranscriptStore transcripts)throws IOException,JSONException{
        JSONObject current=text(book),anchor=current==null?null:current.optJSONObject("anchor");
        if(anchor==null)return unresolved();
        String block=anchor.getString("block");int page=sourcePage(block);
        if(!transcripts.proveCurrentOffsets(active,required(current)))return unresolved();
        return new Status(VERIFIED,page);
    }
    void validateNext(State state,Book book,int page,int pages,String next)throws IOException,JSONException{
        JSONObject value=new JSONObject(next).getJSONObject("text"),anchor=value.optJSONObject("anchor");
        if(anchor==null||sourcePage(anchor.getString("block"))!=page)throw new IOException("Prepared anchor/source page mismatch");
        if(!store.transcript2().proveCurrentOffsets(owner(state,book,pages),required(value)))throw new IOException("Prepared text offset proof");
    }
    Status status(State state,Book book,ProductCatalogPort.NativePageProof proof){
        if(!"pdf".equals(book.format))return ordinary();
        try{return resolve(state,book,proof);}catch(IOException|JSONException|RuntimeException failure){return unresolved();}
    }
}
