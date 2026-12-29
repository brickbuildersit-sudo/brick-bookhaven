package lab.bookhaven.logical;
import android.util.Base64;
import org.json.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Typed transcript-only bridge adapter. No general local path, generic route,
 * media upload or caller-chosen physical page count. Long proof is native async.
 */
final class TranscriptPort implements AutoCloseable {
    interface Authority {
        Book admit(SourceRangeSession.Owner owner)throws IOException;
        boolean current(SourceRangeSession.Owner owner,Book book,Ref ref)throws IOException;
        String fingerprint(Book book)throws IOException,JSONException;
        default Book admitShadow(String export,SourceRangeSession.Owner owner)throws IOException{throw new IOException("Shadow transcript disabled");}
        default boolean currentShadow(String export,SourceRangeSession.Owner owner,Book book,Ref ref)throws IOException{return false;}
    }
    private final UUID navigation;private final NativeBlobPort blobs;private final CatalogTranscriptStore store;private final Authority authority;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile boolean closed;private volatile Task active;
    private enum Status {pending,ready,failed,cancelled}
    private static final class Task {
        final UUID id;final SourceRangeSession.Owner owner;final Book book;final Ref ref;final String fingerprint,shadow;
        volatile Status status=Status.pending;volatile CatalogPdfLease pdf;volatile SourceRangeSession ranges;volatile CatalogTranscriptStore.Owner transcriptOwner;
        ReadSession read;final AtomicReference<ProductCatalogWindow> pendingWindow=new AtomicReference<>();
        Task(UUID id,SourceRangeSession.Owner owner,Book book,Ref ref,String fingerprint,String shadow){this.id=id;this.owner=owner;this.book=book;this.ref=ref;this.fingerprint=fingerprint;this.shadow=shadow;}
    }
    private static final class ReadSession{
        final UUID token=UUID.randomUUID();final int epoch,page;final long total;final String receipt;int next;
        ReadSession(int epoch,CatalogTranscriptStore.Seal s){this.epoch=epoch;page=s.page;total=s.total;receipt=s.receipt;}
    }
    TranscriptPort(UUID navigation,NativeBlobPort blobs,CatalogTranscriptStore store,Authority authority){this.navigation=navigation;this.blobs=blobs;this.store=store;this.authority=authority;}
    private static void require(boolean ok,String msg)throws IOException{if(!ok)throw new IOException(msg);}
    private static void arity(JSONArray a,int n)throws IOException{require(a.length()==n,"Transcript arity");}
    private static UUID uuid(Object v)throws IOException{try{require(v instanceof String,"UUID");UUID id=UUID.fromString((String)v);require(id.toString().equals(v),"Canonical UUID");return id;}catch(IllegalArgumentException e){throw new IOException("UUID",e);}}
    private static long whole(Object v,long max)throws IOException{require(v instanceof Number,"Integer");long n=((Number)v).longValue();require(((Number)v).doubleValue()==n&&n>=0&&n<=max,"Integer bound");return n;}
    private static String text(Object v,int max)throws IOException{require(v instanceof String&&((String)v).length()<=max,"String bound");return (String)v;}
    private SourceRangeSession.Owner owner(JSONArray a)throws IOException,JSONException{
        return new SourceRangeSession.Owner(navigation,uuid(a.get(2)),uuid(a.get(3)),uuid(a.get(4)),whole(a.get(1),9007199254740989L));
    }
    private synchronized JSONObject open(JSONArray a,boolean migration)throws IOException,JSONException{
        arity(a,migration?6:5);UUID id=uuid(a.get(0));SourceRangeSession.Owner owner=owner(a);
        String shadow=migration?text(a.get(5),64):null;
        if(migration)require(CatalogTranscriptStore.isSha(shadow),"Shadow export digest");
        require(!closed,"Closed transcript");
        if(active!=null){require(active.id.equals(id)&&active.owner.same(owner)&&Objects.equals(active.shadow,shadow),"Transcript proof busy");return status(active);}
        Task task=admitTask(id,owner,shadow);active=task;
        worker.execute(()->prove(task));return status(task);
    }
    private Task admitTask(UUID id,SourceRangeSession.Owner owner,String shadow)throws IOException,JSONException{
        Book book=shadow==null?authority.admit(owner):authority.admitShadow(shadow,owner);Ref ref=book.refs.get("source");
        require("pdf".equals(book.format)&&book.representation==Representation.ORIGINAL&&ref!=null&&"pdf".equals(ref.kind)&&ref.size<=67108864,"Exact original PDF");
        return new Task(id,owner,book,ref,authority.fingerprint(book),shadow);
    }
    private synchronized void publishProof(Task t,CatalogPdfLease lease,SourceRangeSession ranges)throws IOException{
        require(!closed&&active==t&&t.status==Status.pending,"Proof retired");
        t.pdf=lease;t.ranges=ranges;t.transcriptOwner=t.shadow==null?lease.owner:lease.owner.shadow(t.shadow,false);t.status=Status.ready;
    }
    private synchronized void failProof(Task t){if(active==t&&t.status==Status.pending)t.status=Status.failed;}
    private void prove(Task t){
        CatalogPdfLease lease=null;SourceRangeSession ranges=null;
        try{
            lease=blobs.openTranscriptPdf(t.ref,t.owner,t.fingerprint,()->closed||t.status==Status.cancelled);
            require(current(t),"Transcript owner changed");
            ranges=new SourceRangeSession(t.owner,lease,caller->caller.same(t.owner)&&current(t),System::nanoTime,null);
            publishProof(t,lease,ranges);lease=null;ranges=null;
        }catch(Exception failure){failProof(t);}
        finally{closeUnpublished(lease,ranges);}
    }
    private static void closeUnpublished(CatalogPdfLease lease,SourceRangeSession ranges){
        if(ranges!=null)try{ranges.close();}catch(IOException ignored){}
        else if(lease!=null)try{lease.close();}catch(IOException ignored){}
    }
    private JSONObject status(Task t)throws JSONException{
        JSONObject out=new JSONObject().put("request",t.id.toString()).put("status",t.status.name());
        if(t.status==Status.ready){
            CatalogTranscriptStore.Owner o=t.transcriptOwner;
            out.put("handle",t.id.toString()).put("owner",new JSONObject().put("entry",o.entry.toString()).put("incarnation",o.incarnation.toString()).put("media",o.source.toString()).put("sha",o.sha).put("size",o.size).put("pages",o.pages).put("revision",o.revision));
        }else if(t.status==Status.failed)out.put("error","PDF_PROOF_FAILED");
        return out;
    }
    private synchronized JSONObject poll(JSONArray a)throws IOException,JSONException{
        arity(a,5);require(active!=null&&active.id.equals(uuid(a.get(0)))&&active.owner.same(owner(a)),"Unknown transcript proof");
        require(current(active),"Transcript owner changed");return status(active);
    }
    private synchronized boolean closeTask(JSONArray a)throws IOException,JSONException{
        arity(a,5);if(active==null)return true;
        require(active.id.equals(uuid(a.get(0)))&&active.owner.same(owner(a)),"Close owner mismatch");retire();return true;
    }
    private void retire()throws IOException{
        Task t=active;active=null;if(t==null)return;t.status=Status.cancelled;t.read=null;t.pendingWindow.set(null);
        if(t.ranges!=null)t.ranges.close();else if(t.pdf!=null)t.pdf.close();
    }
    private boolean current(Task t)throws IOException{
        return t.shadow==null?authority.current(t.owner,t.book,t.ref):authority.currentShadow(t.shadow,t.owner,t.book,t.ref);
    }
    private synchronized Task binding(Object token)throws IOException{
        Task t=active;require(!closed&&t!=null&&t.status==Status.ready&&t.id.equals(uuid(token)),"Unknown transcript lease");
        require(current(t),"Transcript owner retired");t.pdf.admit();return t;
    }
    private JSONObject meta(Task t)throws IOException,JSONException{
        CatalogTranscriptStore.Owner o=t.transcriptOwner;CatalogTranscriptStore.Head h=store.metadata(o);
        if(h==null)return new JSONObject().put("status",store.hasLegacy(o)?"legacy":"absent").put("total",o.pages).put("size",o.size);
        return new JSONObject().put("schema",2).put("epoch",h.epoch).put("total",o.pages).put("size",o.size).put("done",h.done).put("textCount",h.text).put("emptyPages",h.done-h.text).put("charCount",h.chars).put("language",h.language).put("detectedLanguage",h.detected).put("status",h.done<o.pages?"paused":h.text>0?"ready":"no-text").put("ocrCount",h.ocr).put("ocrAttemptedPages",h.attempted).put("ocrLowConfidencePages",h.low).put("ocrUnknown",h.unknown).put("receipt",h.receipt).put("incomplete",store.hasIncomplete(o,h.epoch));
    }
    synchronized Object invoke(String op,JSONArray a)throws IOException,JSONException{
        switch(op){
            case "libraryTranscript2Open":return open(a,false);
            case "libraryTranscriptMigrationOpen":return open(a,true);
            case "libraryTranscript2Status":return poll(a);
            case "libraryTranscript2Close":return closeTask(a);
            default:break;
        }
        require(a.length()>0,"Transcript handle");
        Task t=binding(a.get(0));
        return invokeBound(op,a,t);
    }
    private Object invokeBound(String op,JSONArray a,Task t)throws IOException,JSONException{
        switch(op){
            case "libraryTranscript2Meta":arity(a,1);return meta(t);
            case "libraryTranscript2Start":arity(a,2);store.open(t.transcriptOwner,text(a.get(1),35));return meta(t);
            case "libraryTranscript2Migrate":arity(a,1);store.migrateLegacy(t.transcriptOwner);return meta(t);
            case "libraryTranscript2Begin":return begin(a,t);
            case "libraryTranscript2Push":return push(a,t);
            case "libraryTranscript2Seal":return seal(a,t);
            case "libraryTranscript2Read":return read(a,t);
            case "libraryTranscript2ReadChunk":return readChunk(a,t);
            case "libraryTranscript2Index":return index(a,t);
            case "libraryTranscript2Cancel":arity(a,3);store.cancel(t.transcriptOwner,epoch(a),uuid(a.get(2)).toString());return true;
            case "libraryTranscript2Reset":arity(a,2);return store.resetIncomplete(t.transcriptOwner,epoch(a));
            default:throw new IOException("Transcript operation denied");
        }
    }
    private static int epoch(JSONArray a)throws IOException,JSONException{return(int)whole(a.get(1),Integer.MAX_VALUE);}
    private JSONObject begin(JSONArray a,Task t)throws IOException,JSONException{
        arity(a,5);CatalogTranscriptStore.Owner o=t.transcriptOwner;
        CatalogTranscriptStore.Begin b=store.begin(o,epoch(a),(int)whole(a.get(2),o.pages),whole(a.get(3),9007199254740989L),text(a.get(4),64));
        return new JSONObject().put("token",b.token==null?JSONObject.NULL:b.token).put("receipt",b.receipt==null?JSONObject.NULL:b.receipt).put("next",b.next);
    }
    private int push(JSONArray a,Task t)throws IOException,JSONException{
        arity(a,6);String encoded=text(a.get(4),14668);byte[] data=Base64.decode(encoded,Base64.NO_WRAP);
        require(Base64.encodeToString(data,Base64.NO_WRAP).equals(encoded),"Canonical base64");
        return store.push(t.transcriptOwner,epoch(a),uuid(a.get(2)).toString(),(int)whole(a.get(3),Integer.MAX_VALUE),data,text(a.get(5),64));
    }
    private JSONObject seal(JSONArray a,Task t)throws IOException,JSONException{
        arity(a,4);CatalogTranscriptStore.Seal s=store.seal(t.transcriptOwner,epoch(a),uuid(a.get(2)).toString(),text(a.get(3),35));
        return new JSONObject().put("page",s.page).put("bytes",s.total).put("digest",s.digest).put("receipt",s.receipt).put("meta",meta(t));
    }
    private JSONObject read(JSONArray a,Task t)throws IOException,JSONException{
        arity(a,3);CatalogTranscriptStore.Owner o=t.transcriptOwner;int epoch=epoch(a);
        CatalogTranscriptStore.Seal s=store.read(o,epoch,(int)whole(a.get(2),o.pages));t.read=new ReadSession(epoch,s);
        return new JSONObject().put("token",t.read.token.toString()).put("page",s.page).put("bytes",s.total).put("digest",s.digest).put("receipt",s.receipt);
    }
    private String readChunk(JSONArray a,Task t)throws IOException,JSONException{
        arity(a,3);ReadSession r=t.read;int index=(int)whole(a.get(2),Integer.MAX_VALUE);
        require(r!=null&&r.token.equals(uuid(a.get(1)))&&(index==r.next||index==r.next-1),"Read session order");
        byte[] data=store.readChunk(t.transcriptOwner,r.epoch,r.page,index,r.receipt);if(index==r.next)r.next++;
        return Base64.encodeToString(data,Base64.NO_WRAP);
    }
    private JSONArray index(JSONArray a,Task t)throws IOException,JSONException{
        arity(a,5);require(a.get(2) instanceof Boolean,"Index kind");
        return new JSONArray(store.index(t.transcriptOwner,epoch(a),(Boolean)a.get(2),(int)whole(a.get(3),t.transcriptOwner.pages),(int)whole(a.get(4),128)));
    }
    synchronized int physicalPages(Book book)throws IOException{
        Task t=active;Ref ref=book.refs.get("source");
        require(t!=null&&t.status==Status.ready&&!closed&&t.owner.entry.equals(book.id)&&t.owner.incarnation.equals(book.incarnation)&&ref!=null&&ref.id.equals(t.ref.id)&&ref.sha.equals(t.ref.sha)&&ref.size==t.ref.size,"PDF physical proof unavailable");
        t.pdf.admit();return t.transcriptOwner.pages;
    }
    /** Main-frame authenticated binary route only. No HTTP or URL capability. */
    synchronized ProductCatalogWindow readWindow(UUID handle,long revision,long offset,int count)throws IOException{
        Task t=binding(handle.toString());
        require(t.shadow==null&&revision==t.owner.revision&&count>0&&count<=ProductCatalogWindow.MAX_WINDOW&&offset>=0&&offset<=t.ref.size-count,"Transcript binary bounds");
        require(t.pendingWindow.get()==null,"Transcript binary reply pending");
        SourceRangeSession.Grant grant=t.ranges.issue(t.owner,offset,count);
        byte[] data=new byte[count];
        try(InputStream in=t.ranges.consume(t.owner,grant.token,offset,count)){
            int at=0;while(at<count){int n=in.read(data,at,count-at);if(n<=0)throw new EOFException("Transcript binary incomplete");at+=n;}
            require(in.read()==-1,"Transcript binary overflow");
        }
        binding(handle.toString());
        ProductCatalogWindow window=new ProductCatalogWindow("transcript",handle,revision,offset,data);
        require(t.pendingWindow.compareAndSet(null,window),"Transcript binary reply pending");return window;
    }
    /** Delivery uses the exact worker-proved one-shot window, not SQLite on UI.
     * All identity/revision mutations must call invalidateOwnerLeases under the
     * same ProductCatalogAuthority delivery monitor before changing authority.
     */
    void deliverWindow(ProductCatalogWindow window,Runnable post)throws IOException{
        Task t=active;
        require(!closed&&t!=null&&t.status==Status.ready&&window!=null&&t.pendingWindow.compareAndSet(window,null),"Transcript binary reply retired");
        post.run();
    }
    synchronized void invalidateOwnerLeases()throws IOException{retire();}
    @Override public void close()throws IOException{
        synchronized(this){if(closed)return;closed=true;try{retire();}finally{worker.shutdownNow();}}
        try{if(!worker.awaitTermination(10,TimeUnit.SECONDS))throw new IOException("Transcript proof still closing");}catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException("Transcript close interrupted",e);}
    }
}
