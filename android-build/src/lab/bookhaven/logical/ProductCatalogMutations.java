package lab.bookhaven.logical;
import java.io.IOException;
import java.util.*;
import org.json.*;
import lab.bookhaven.MediaLab;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Native-only mutation coordinator. Caller must run on the same serial storage queue as
 * lease opening. Import claims are host-produced one-use receipts, never renderer bytes/path. */
public final class ProductCatalogMutations {
    public interface ClaimedOriginal extends AutoCloseable {
        Book book();UUID operation();MediaLab.Source consume(UUID media)throws IOException;
        @Override void close()throws IOException;
    }
    /** Existing native CBR worker produces a source+pack exact admission, not a renderer assertion. */
    public interface ClaimedCbr extends ClaimedOriginal {
        void verifyPack(Book pending)throws IOException;
    }
    public interface NativeAdmission { ClaimedOriginal claim(String origin,UUID receipt,long generation)throws IOException; }
    public interface ClaimedCover extends AutoCloseable {
        Ref ref();String color();UUID operation();MediaLab.Source consume()throws IOException;
        @Override void close()throws IOException;
    }
    public interface NativeCoverAdmission {ClaimedCover claim(long revision,UUID entry,UUID incarnation,String role,UUID receipt,long generation)throws IOException;}
    private final ProductCatalogAuthority authority;
    private final NormalizedStateStore store;
    private final NativeBlobPort blobs;
    private final NativeAdmission admission;
    private final Runnable invalidateTranscript;
    public ProductCatalogMutations(ProductCatalogAuthority authority,NativeAdmission admission,Runnable invalidateTranscript){
        this.authority=Objects.requireNonNull(authority);this.store=authority.nativeStore();this.blobs=authority.blobPort();this.admission=Objects.requireNonNull(admission);this.invalidateTranscript=Objects.requireNonNull(invalidateTranscript);
    }
    private State checkedWritable(long revision)throws IOException {
        State s=authority.status();
        if(s.mode!=Mode.ACTIVE||s.revision!=revision||!s.pending.isEmpty())throw new IOException("Catalog mutation owner");
        return s;
    }
    private State writable(long revision)throws IOException{
        State s=checkedWritable(revision);authority.invalidateOwnerLeases(invalidateTranscript);return s;
    }
    public static final class ImportResult {
        final Book book;final boolean duplicate;
        ImportResult(Book book,boolean duplicate){this.book=book;this.duplicate=duplicate;}
    }
    public ImportResult importOriginal(long revision,String origin,UUID receipt,long generation)throws IOException{
        State old=checkedWritable(revision);
        if(!"saf".equals(origin)&&!"drive".equals(origin))throw new IOException("Native source origin");
        try(ClaimedOriginal source=admission.claim(origin,receipt,generation)){
            Book admitted=source.book();boolean cbr=validateClaim(source,admitted);
            Book existing=existingOriginal(old,admitted,store::abandonedImportRetry);
            if(existing!=null){verifyDuplicate(source,admitted,existing);return new ImportResult(existing,true);}
            authority.invalidateOwnerLeases(invalidateTranscript);
            ProductLegacyHistory history=authority.journal().inventory(old.exportDigest);
            final Book book=history==null?admitted:history.mergeOnImport(admitted,old,store::abandonedImportRetry);UUID operation=source.operation();
            validateClaim(source,book);
            // Native source/pack claim is operation scoped, one use per exact media ID.
            Map<UUID,UUID> tokens=new HashMap<>();for(Ref ref:book.refs.values())tokens.put(ref.id,UUID.randomUUID());
            LogicalRepository repo=new LogicalRepository(store,blobs,(t,op,m)->{
                if(!operation.equals(op)||!t.equals(tokens.remove(m))||!authority.documentCurrent())throw new IOException("Native receipt denied");return source.consume(m);
            });
            repo.begin(revision,operation,book);
            for(Ref ref:book.refs.values())repo.ingest(revision+1,operation,ref.id,tokens.get(ref.id));
            if(!authority.documentCurrent())throw new IOException("Native import interrupted before commit");
            if(cbr)return new ImportResult(repo.commitCbrPack(revision+1,operation,book,pending->verifyCbrCommit((ClaimedCbr)source,pending)),false);
            return new ImportResult(repo.commit(revision+1,operation),false);
        }
    }
    /** Same admitted bytes, never title or remote alias. A derived legacy ref is
     * not an original; known historical fingerprint collisions require reconciliation. */
    private static boolean exactOriginal(Book existing,Book incoming){
        Ref a=existing.refs.get("source"),b=incoming.refs.get("source");
        return existing.representation==Representation.ORIGINAL&&existing.format.equals(incoming.format)&&a.kind.equals(b.kind)&&a.size==b.size&&a.sha.equals(b.sha);
    }
    private static boolean matchingDerivedHistory(Book existing,Book incoming)throws IOException{
        if(existing.representation==Representation.ORIGINAL||!existing.format.equals(incoming.format))return false;
        try{String hash=new JSONObject(incoming.legacyMetadata).optString("contentHash");
            return !hash.isEmpty()&&hash.equals(new JSONObject(existing.legacyMetadata).optString("contentHash"));
        }catch(JSONException failure){throw new IOException("Historical source metadata",failure);}
    }
    interface AbandonedImportProof {boolean retry(Book retired,long revision)throws IOException;}
    static Book existingOriginal(State state,Book incoming,AbandonedImportProof abandoned)throws IOException{
        Book found=null;
        for(Book live:state.books.values()){
            if(matchingDerivedHistory(live,incoming))throw new IOException("Historical source reconciliation required");
            if(!exactOriginal(live,incoming))continue;
            if(found!=null)throw new IOException("Ambiguous live source");found=live;
        }
        if(found!=null)return found;
        for(Book retired:state.retired.values()){
            if((exactOriginal(retired,incoming)||matchingDerivedHistory(retired,incoming))&&!abandoned.retry(retired,state.revision))throw new IOException("Retired source restoration required");
        }return null;
    }
    private void verifyDuplicate(ClaimedOriginal source,Book admitted,Book existing)throws IOException{
        Ref raw=admitted.refs.get("source");
        try(java.io.InputStream stream=source.consume(raw.id).open()){
            SourceProof proof=SourceProof.read(stream,raw.size,()->!authority.documentCurrent());
            if(proof.size!=raw.size||!raw.sha.equals(proof.rawSha))throw new IOException("Import source changed");
        }
        verifyExistingDuplicate(existing,blobs,this::verifyDurableCbr);
        if(!authority.documentCurrent())throw new IOException("Existing source unverified");
    }
    static void verifyExistingDuplicate(Book existing,Blobs verifier,CbrCommitProof cbrProof)throws IOException{
        if(!verifier.verify(existing.refs.get("source")))throw new IOException("Existing source unverified");
        if("cbr".equals(existing.format)){
            Ref pack=existing.refs.get("comicPages");
            if(pack==null||!ProfileLimits.CBR_PACK_KIND.equals(pack.kind)||!verifier.verify(pack))throw new IOException("Existing CBR pack unverified");
            cbrProof.verify(existing);
        }
    }
    private static boolean validateClaim(ClaimedOriginal source,Book book)throws IOException{
            boolean cbr="cbr".equals(book.format);Ref pack=book.refs.get("comicPages");
            if(book.representation!=Representation.ORIGINAL||!Arrays.asList("pdf","txt","cbz","epub","cbr").contains(book.format)
                ||(cbr?!(source instanceof ClaimedCbr)||book.refs.size()!=2||pack==null||!ProfileLimits.CBR_PACK_KIND.equals(pack.kind):book.refs.size()!=1))throw new IOException("Native import capability unavailable");
        return cbr;
    }
    private void verifyCbrCommit(ClaimedCbr source,Book pending)throws IOException{
        source.verifyPack(pending);
        verifyDurableCbr(pending);
    }
    private void verifyDurableCbr(Book pending)throws IOException{
        Ref raw=pending.refs.get("source"),pack=pending.refs.get("comicPages");
        try{
            JSONObject metadata=new JSONObject(pending.legacyMetadata);
            try(CbrPackLease lease=blobs.openCbrPack(pack,new CbrPack.Source(raw.sha,raw.size),metadata.getString("cbrIndexSha"),authority::documentCurrent)){
                if(lease.index.pages.size()!=metadata.getInt("cbrPageCount"))throw new IOException("CBR durable pack count");
                java.io.OutputStream discard=new java.io.OutputStream(){public void write(int b){}public void write(byte[] b,int off,int count){}};
                for(int i=0;i<lease.index.pages.size();i++)lease.copyPage(i,discard);
            }
        }catch(JSONException failure){throw new IOException("CBR durable index metadata",failure);}
    }
    /** Explicit recovery only. An incomplete/cancelled pending import is never silently committed.
     * If all exact vault refs already completed before interruption, user may recover that operation. */
    public Book recoverComplete(long revision,UUID operation)throws IOException{
        State s=authority.status();
        if(s.mode!=Mode.ACTIVE||s.revision!=revision||s.pending.size()!=1)throw new IOException("Recovery owner");
        Book pending=s.pending.get(operation);if(pending==null)throw new IOException("Recovery operation");
        for(Ref ref:pending.refs.values())if(!blobs.verify(ref))throw new IOException("Recovery source incomplete; preserve pending witness");
        authority.invalidateOwnerLeases(invalidateTranscript);
        if("cbr".equals(pending.format)&&pending.refs.containsKey("comicPages"))return repository().commitCbrPack(revision,operation,pending,this::verifyDurableCbr);
        return repository().commit(revision,operation);
    }
    public void abandonIncomplete(long revision,UUID operation)throws IOException{
        State s=authority.status();
        if(s.mode!=Mode.ACTIVE||s.revision!=revision||s.pending.size()!=1)throw new IOException("Recovery owner");
        Book pending=s.pending.get(operation);if(pending==null||store.restore(operation)!=null)throw new IOException("Recovery operation");
        boolean incomplete=false;for(Ref ref:pending.refs.values())if(!blobs.verify(ref))incomplete=true;
        if(!incomplete)throw new IOException("Verified source must be recovered, not abandoned");
        authority.invalidateOwnerLeases(invalidateTranscript);store.abandonProductPending(revision,operation,pending);
    }
    private LogicalRepository repository(){return new LogicalRepository(store,blobs,(t,o,m)->{throw new IOException("No import receipt");});}
    public Receipt assignCover(long revision,UUID entry,UUID incarnation,String role,UUID receipt,long generation,NativeCoverAdmission coverAdmission)throws IOException,JSONException{
        State s=writable(revision);Book old=s.books.get(entry);
        if(old==null||!old.incarnation.equals(incarnation)||!Arrays.asList("coverFront","coverBack").contains(role))throw new IOException("Cover owner");
        try(ClaimedCover cover=coverAdmission.claim(revision,entry,incarnation,role,receipt,generation)){
            Ref ref=cover.ref();String color=cover.color();
            if(!"image/jpeg".equals(ref.kind)||ref.size>350*1024||!color.matches("#[0-9a-fA-F]{6}"))throw new IOException("Cover profile");
            for(Book b:s.books.values())for(Ref prior:b.refs.values())if(prior.id.equals(ref.id))throw new IOException("Cover identity already reserved");
            blobs.ingest(ref,cover.consume());if(!blobs.verify(ref)||!authority.documentCurrent())throw new IOException("Cover source not confirmed");
            JSONObject metadata=new JSONObject(old.legacyMetadata).put(role,ref.id.toString()).put(role+"Color",color).put(role+"Kind","assigned");
            Map<String,Ref> refs=new TreeMap<>(old.refs);refs.put(role,ref);
            Book next=new Book(old.id,old.incarnation,old.title,old.format,old.aliases,old.collections,old.page,old.readerRecord,metadata.toString(),refs);
            Receipt result=new Receipt(cover.operation(),entry,incarnation,revision,Codec.digestBooks(Collections.singletonMap(entry,next)),"cover");
            Map<UUID,Book> books=new LinkedHashMap<>(s.books);books.put(entry,next);
            store.compareAndSetReceipt(revision,s.next(s.mode,s.exportDigest,books,s.pending),result);
            return result; // old immutable cover retained, no GC/deletion authority
        }
    }
    public void move(long revision,UUID entry,UUID incarnation,List<String> collections)throws IOException{
        writable(revision);repository().move(revision,entry,incarnation,collections);
    }
    public Receipt remove(long revision,UUID op,UUID entry,UUID incarnation)throws IOException{
        State s=writable(revision);Book book=s.books.get(entry);if(book==null||!book.incarnation.equals(incarnation))throw new IOException("Removal owner");
        Receipt request=new Receipt(op,entry,incarnation,revision,Codec.digestBooks(Collections.singletonMap(entry,book)),"remove");
        return repository().removeReceipt(request); // retain native media; no deletion authority
    }
    private String mergeReader(Book book,long revision,int page,String kind,Object delta,int exactPageCount)throws IOException,JSONException{
        if("pdf".equals(book.format)&&"text".equals(kind)){
            Ref ref=book.refs.get("source");CatalogTranscriptStore transcripts=store.transcript2();
            CatalogTranscriptStore.Owner owner=new CatalogTranscriptStore.Owner(revision,book.id,book.incarnation,ref.id,ref.sha,ref.size,exactPageCount);
            CatalogTranscriptStore.Head head=transcripts.metadata(owner);
            if(head==null||page<1||page>head.done)throw new IOException("Prepared PDF source page unavailable");
            transcripts.read(owner,head.epoch,page); // parser+seal+chain, exact current physical source page
            return ReaderDelta.mergePreparedPdf(book.readerRecord,page,exactPageCount,delta);
        }
        if("epub".equals(book.format)&&"graphic".equals(kind))return ReaderDelta.mergeFixedEpub(book.readerRecord,page,exactPageCount,delta);
        return ReaderDelta.merge(book.readerRecord,book.format,page,kind,delta,exactPageCount);
    }
    public Receipt progress(long revision,UUID op,UUID entry,UUID incarnation,int page,String kind,Object delta,int exactPageCount)throws IOException,JSONException{
        State state=writable(revision);Book book=state.books.get(entry);
        if(book==null||!book.incarnation.equals(incarnation)||page<0||page>exactPageCount)throw new IOException("Reader owner/page");
        // exactPageCount must be native source/decoder proof, never renderer-provided.
        String next=mergeReader(book,revision,page,kind,delta,exactPageCount);
        String digest=ReaderDelta.fingerprint(new JSONArray().put(revision).put(entry.toString()).put(incarnation.toString()).put(page).put(kind).put(delta));
        return repository().progressReceipt(new Receipt(op,entry,incarnation,revision,digest,kind),page,next);
    }
}
