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
        default CbrPack.Index proveDerivedPack(Book admitted)throws IOException{throw new IOException("Derived CBR pack proof unavailable");}
        default ClaimedEmbeddedCover extractOriginalCbrCover(long revision,Book owner,UUID operation)throws IOException{return null;}
    }
    public interface NativeAdmission { ClaimedOriginal claim(String origin,UUID receipt,long generation)throws IOException; }
    /** Native-only secondary media from the same consumed raw EPUB receipt. */
    public interface ClaimedEpub extends ClaimedOriginal {
        ClaimedEmbeddedCover extractEmbeddedCover(long revision,Book owner,UUID restoration,String rawSha,long rawSize)throws IOException;
    }
    public interface ClaimedEmbeddedCover extends ClaimedCover {
        void verifyBinding(long revision,Book owner,UUID restoration,String rawSha,long rawSize)throws IOException;
        String imageSha();
    }
    public interface ClaimedCover extends AutoCloseable {
        Ref ref();String color();UUID operation();MediaLab.Source consume()throws IOException;
        @Override void close()throws IOException;
    }
    public interface NativeCoverAdmission {ClaimedCover claim(long revision,UUID entry,UUID incarnation,String role,UUID receipt,long generation)throws IOException;}
    private final ProductCatalogAuthority authority;
    private final NormalizedStateStore store;
    private final NativeBlobPort blobs;
    private final NativeAdmission admission;
    private final ProductDerivedTxtRestore derivedTxt;
    private final ProductCbrRestore cbrRestore;
    private final Runnable invalidateTranscript;
    public ProductCatalogMutations(ProductCatalogAuthority authority,NativeAdmission admission,Runnable invalidateTranscript){
        this.authority=Objects.requireNonNull(authority);this.store=authority.nativeStore();this.blobs=authority.blobPort();this.admission=Objects.requireNonNull(admission);this.derivedTxt=new ProductDerivedTxtRestore(store,blobs,authority.journal());this.invalidateTranscript=Objects.requireNonNull(invalidateTranscript);this.cbrRestore=new ProductCbrRestore(blobs,authority::documentCurrent);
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
        final Book book;final boolean duplicate;final ProductDerivedTxtRestore.Prepared derived;final ProductDerivedTxtRestore.Duplicate derivedDuplicate;final EmbeddedResult embedded;final OriginalCbrCover originalCbrCover;
        ImportResult(Book book,boolean duplicate){this(book,duplicate,null,null);}
        ImportResult(Book book,boolean duplicate,ProductDerivedTxtRestore.Prepared derived){this(book,duplicate,derived,null);}
        ImportResult(Book book,boolean duplicate,ProductDerivedTxtRestore.Prepared derived,ProductDerivedTxtRestore.Duplicate derivedDuplicate){this(book,duplicate,derived,derivedDuplicate,null);}
        ImportResult(Book book,boolean duplicate,ProductDerivedTxtRestore.Prepared derived,ProductDerivedTxtRestore.Duplicate derivedDuplicate,EmbeddedResult embedded){this(book,duplicate,derived,derivedDuplicate,embedded,null);}
        ImportResult(Book book,boolean duplicate,ProductDerivedTxtRestore.Prepared derived,ProductDerivedTxtRestore.Duplicate derivedDuplicate,EmbeddedResult embedded,OriginalCbrCover cbrCover){this.book=book;this.duplicate=duplicate;this.derived=derived;this.derivedDuplicate=derivedDuplicate;this.embedded=embedded;this.originalCbrCover=cbrCover;}
    }
    public ImportResult importOriginal(long revision,String origin,UUID receipt,long generation)throws IOException{
        State old=checkedWritable(revision);
        if(!"saf".equals(origin)&&!"drive".equals(origin))throw new IOException("Native source origin");
        try(ClaimedOriginal source=admission.claim(origin,receipt,generation)){
            Book admitted=source.book();boolean cbr=validateClaim(source,admitted);verifyHistoricalAdmissionIdentity(admitted);
            ImportMatch match=matchOriginal(old,admitted,this::abandonedRetry);
            if(match.live!=null)return duplicateImport(old,match,source,admitted);
            if(!match.retired.isEmpty())return restoreOriginal(revision,old,admitted,source,match.retired);
            return importNew(revision,old,admitted,source,cbr);
        }
    }
    private ImportResult duplicateImport(State state,ImportMatch match,ClaimedOriginal source,Book admitted)throws IOException{
        if(match.live.representation==Representation.ORIGINAL){verifyDuplicate(source,admitted,match.live);return new ImportResult(match.live,true);}
        authority.requireIdleDerivedProof();
        ProductDerivedTxtRestore.Duplicate proof=derivedTxt.duplicate(state,match.live,admitted,source,match.retired,this::abandonedRetry,()->!authority.documentCurrent());
        State current=checkedWritable(state.revision);authority.requireIdleDerivedProof();
        Book live=current.books.get(match.live.id);
        if(live==null||!Codec.digestBooks(Collections.singletonMap(live.id,live)).equals(Codec.digestBooks(Collections.singletonMap(match.live.id,match.live))))throw new IOException("Derived duplicate owner changed");
        return new ImportResult(live,true,null,proof);
    }
    private static void verifyHistoricalAdmissionIdentity(Book b)throws IOException{
        if(!ProductDerivedTxtRestore.textFormat(b.format)&&!("cbz".equals(b.format)&&b.refs.get("source").size<=SourceProof.LEGACY_LIMIT))return;
        try{if(!b.refs.get("source").sha.equals(new JSONObject(b.legacyMetadata).getString("contentHash")))throw new IOException("TXT admission fingerprint mismatch");}
        catch(JSONException e){throw new IOException("TXT admission metadata",e);}
    }
    private ImportResult importNew(long revision,State old,Book admitted,ClaimedOriginal source,boolean cbr)throws IOException{
        authority.invalidateOwnerLeases(invalidateTranscript);
        ProductLegacyHistory history=authority.journal().inventory(old.exportDigest);
        Book book=history==null?admitted:history.mergeOnImport(admitted,old,this::abandonedRetry);
        validateClaim(source,book);if(cbr)return importCbr(old,book,(ClaimedCbr)source,null,null);UUID operation=source.operation();
        Map<UUID,UUID> tokens=receiptTokens(book);LogicalRepository repo=receiptRepository(source,operation,tokens);
        repo.begin(revision,operation,book);ingestPending(repo,revision,operation,book,tokens);
        return new ImportResult(repo.commit(revision+1,operation),false);
    }
    private ImportResult restoreCbr(State state,Book old,Book admitted,ClaimedCbr claim,Receipt removal)throws IOException{
        ProductCbrRestore.samePack(old,admitted);
        Book next=new Book(admitted.id,admitted.incarnation,old.title,old.format,old.aliases,old.collections,old.page,old.readerRecord,retiredCoverMetadata(old),admitted.refs);
        return importCbr(state,next,claim,old,removal);
    }
    private ImportResult importCbr(State state,Book next,ClaimedCbr claim,Book old,Receipt removal)throws IOException{
        verifyLiveSources(state);UUID op=claim.operation();
        RestoreRecord intent=old==null?null:ProductCbrRestore.record(state,op,removal,old,next);
        ProductCbrRestore.Witness proof=cbrRestore.begin(state,op,next,old,claim);
        if(old!=null)authority.invalidateOwnerLeases(invalidateTranscript);
        if(!authority.documentCurrent())throw new IOException("CBR import revoked");
        Map<UUID,Book> pending=new LinkedHashMap<>(state.pending);pending.put(op,next);
        store.compareAndSetProductCbr(state.revision,state.next(state.mode,state.exportDigest,state.books,pending),null,intent,null,proof,
            old==null?ProductCbrRestore.Purpose.NEW_BEGIN:ProductCbrRestore.Purpose.BEGIN);
        Map<UUID,UUID> tokens=receiptTokens(next);LogicalRepository repo=receiptRepository(claim,op,tokens);
        ingestPending(repo,state.revision,op,next,tokens);claim.verifyPack(next);
        Book live=completeCbr(authority.status(),op,next,intent);return finishOriginalCbrCover(live,claim,op,state.revision+2);
    }
    static final class OriginalCbrCover{
        final UUID sourceOp;final long sourceRevision;final EmbeddedResult cover;
        OriginalCbrCover(UUID operation,long revision,EmbeddedResult cover){sourceOp=operation;sourceRevision=revision;this.cover=cover;}
    }
    private void verifyCbrSourceCommit(State state,Book live,UUID op)throws IOException{
        if(state.pending.size()!=0||!sameRow(live,state.books.get(live.id))||live.refs.size()!=2)throw new IOException("Original CBR source commit owner");
        Receipt imported=store.receipt(op);RestoreRecord restored=store.restore(op);
        if(imported!=null){verifyCbrImportReceipt(state,live,imported,restored);return;}
        verifyCbrRestorationReceipt(state,live,restored);
    }
    private static void verifyCbrImportReceipt(State state,Book live,Receipt imported,RestoreRecord restored)throws IOException{
        if(restored!=null||!"cbr-import".equals(imported.kind)||!imported.entry.equals(live.id)||!imported.incarnation.equals(live.incarnation)
            ||imported.after!=state.revision||!imported.digest.equals(ProductCbrRestore.digest(live)))throw new IOException("Original CBR source receipt");
    }
    private void verifyCbrRestorationReceipt(State state,Book live,RestoreRecord restored)throws IOException{
        if(restored==null||!restored.done||!"cbr".equals(restored.kind)||restored.before+2!=state.revision||!restored.newEntry.equals(live.id))throw new IOException("Original CBR restore receipt");
        Book retired=state.retired.get(restored.oldEntry);if(retired==null)throw new IOException("Original CBR restore ancestor");
        verifyConsumedRestore(state,retired,store.removalForOwner(retired.id,retired.incarnation),restored);
    }
    private ImportResult originalCbrResult(Book live,UUID sourceOp,long revision,EmbeddedResult cover){
        return new ImportResult(live,false,null,null,null,new OriginalCbrCover(sourceOp,revision,cover));
    }
    private ImportResult finishOriginalCbrCover(Book live,ClaimedCbr claim,UUID op,long revision)throws IOException{
        State current=checkedWritable(revision);verifyCbrSourceCommit(current,live,op);
        PreparedCover attempt=null;Ref raw=live.refs.get("source");
        try(ClaimedEmbeddedCover cover=claim.extractOriginalCbrCover(revision,live,op)){
            if(cover==null){verifyCbrSourceCommit(checkedWritable(revision),live,op);return originalCbrResult(live,op,revision,coverStatus("UNAVAILABLE"));}
            cover.verifyBinding(revision,live,op,raw.sha,raw.size);
            attempt=prepareCover(current,live,"coverFront",cover,"embedded");
            String imageSha=cover.imageSha();if(imageSha==null||!imageSha.matches("[a-f0-9]{64}"))throw new IOException("Original CBR first-page SHA");
            attempt.imageSha=imageSha;cover.verifyBinding(revision,live,op,raw.sha,raw.size);if(!authority.documentCurrent())throw new IOException("Original CBR cover revoked");
            commitCover(current,attempt);return confirmedCbrCover(op,revision,attempt);
        }catch(IOException|JSONException|RuntimeException failure){
            if(attempt!=null&&store.receipt(attempt.receipt.op)!=null)return confirmedCbrCover(op,revision,attempt);
            verifyCbrSourceCommit(checkedWritable(revision),live,op);
            return originalCbrResult(live,op,revision,coverStatus("UNAVAILABLE"));
        }
    }
    private ImportResult confirmedCbrCover(UUID op,long revision,PreparedCover attempt)throws IOException{
        State state=authority.status();Receipt actual=store.receipt(attempt.receipt.op);
        if(actual==null||!actual.matches(attempt.receipt)||state.revision!=revision+1||actual.before!=revision||!sameRow(attempt.next,state.books.get(attempt.next.id)))
            throw new IOException("Original CBR embedded cover receipt not confirmed");
        return originalCbrResult(attempt.next,op,revision,new EmbeddedResult("COMMITTED",attempt.imageSha,actual,attempt.next.refs.get("coverFront")));
    }
    private Book cbrAncestor(State state,RestoreRecord intent)throws IOException{
        if(intent==null)return null;
        Book old=state.retired.get(intent.oldEntry);
        Receipt removal=store.removalForOwner(intent.oldEntry,intent.oldIncarnation);
        if(old==null||intent.done||!"cbr".equals(intent.kind)||!intent.removal.equals(removal.op)||removal.after>intent.before
            ||!removal.digest.equals(ProductCbrRestore.digest(old)))throw new IOException("CBR restoration ancestor");
        return old;
    }
    private Book completeCbr(State state,UUID op,Book pending,RestoreRecord intent)throws IOException{
        verifyLiveSources(state);Book old=cbrAncestor(state,intent);
        ProductCbrRestore.Witness proof=cbrRestore.complete(state,op,pending,old);
        Map<UUID,Book> books=new LinkedHashMap<>(state.books),remaining=new LinkedHashMap<>(state.pending);
        books.put(pending.id,pending);remaining.remove(op);
        Receipt receipt=intent==null?new Receipt(op,pending.id,pending.incarnation,state.revision,ProductCbrRestore.digest(pending),"cbr-import"):null;
        if(!authority.documentCurrent())throw new IOException("CBR recovery revoked");
        store.compareAndSetProductCbr(state.revision,state.next(state.mode,state.exportDigest,books,remaining),receipt,intent==null?null:intent.completed(),null,proof,
            intent==null?ProductCbrRestore.Purpose.NEW_COMPLETE:ProductCbrRestore.Purpose.COMPLETE);
        return pending;
    }
    private void abandonCbr(State state,UUID op,Book pending,RestoreRecord intent)throws IOException{
        Book old=cbrAncestor(state,intent);ProductCbrRestore.Witness proof=cbrRestore.abandon(state,op,pending,old);
        Map<UUID,Book> remaining=new LinkedHashMap<>(state.pending),retired=new LinkedHashMap<>(state.retired);remaining.remove(op);retired.put(pending.id,pending);
        if(!authority.documentCurrent())throw new IOException("CBR archive revoked");
        store.compareAndSetProductCbr(state.revision,new State(state.revision+1,state.mode,state.exportDigest,state.books,remaining,retired),null,null,op,proof,
            intent==null?ProductCbrRestore.Purpose.NEW_ABANDON:ProductCbrRestore.Purpose.ABANDON);
    }
    private static Map<UUID,UUID> receiptTokens(Book book){
        Map<UUID,UUID> tokens=new HashMap<>();for(Ref ref:book.refs.values())tokens.put(ref.id,UUID.randomUUID());return tokens;
    }
    private LogicalRepository receiptRepository(ClaimedOriginal source,UUID operation,Map<UUID,UUID> tokens){
        return new LogicalRepository(store,blobs,(t,op,m)->{
            if(!operation.equals(op)||!t.equals(tokens.remove(m))||!authority.documentCurrent())throw new IOException("Native receipt denied");return source.consume(m);
        });
    }
    private void ingestPending(LogicalRepository repo,long revision,UUID operation,Book book,Map<UUID,UUID> tokens)throws IOException{
        for(Ref ref:book.refs.values())repo.ingest(revision+1,operation,ref.id,tokens.get(ref.id));
        if(!authority.documentCurrent())throw new IOException("Native import interrupted before commit");
    }
    private static final class RestoreChoice{
        final Book book;final Receipt removal;
        RestoreChoice(Book book,Receipt removal){this.book=book;this.removal=removal;}
    }
    static void verifyConsumedRestore(State state,Book old,Receipt removal,RestoreRecord record)throws IOException{
        if(!record.done||!record.oldEntry.equals(old.id)||!record.oldIncarnation.equals(old.incarnation))throw new IOException("Restore ancestry disputed");
        verifyConsumedRemoval(state,old,removal,record);
        Book child=state.books.get(record.newEntry);if(child==null)child=state.retired.get(record.newEntry);
        Ref ref=child==null?null:child.refs.get("source");
        if(ref==null||!child.incarnation.equals(record.newIncarnation)||!ref.id.equals(record.media)||!ref.sha.equals(record.sha)||!ref.kind.equals(record.kind)||ref.size!=record.size)throw new IOException("Restore descendant missing");
        if("cbr".equals(record.kind)){ProductCbrRestore.consumed(old,child,record);return;}
        if(!exactOriginal(old,child))throw new IOException("Restore ancestry source changed");
    }
    private static void verifyConsumedRemoval(State state,Book old,Receipt removal,RestoreRecord record)throws IOException{
        if(removal==null||!"remove".equals(removal.kind)||!removal.op.equals(record.removal)||!removal.entry.equals(old.id)||!removal.incarnation.equals(old.incarnation))throw new IOException("Restore ancestry receipt");
        if(record.before<0||removal.after>record.before||state.revision<2||record.before>state.revision-2)throw new IOException("Restore ancestry chronology");
        if(!removal.digest.equals(Codec.digestBooks(Collections.singletonMap(old.id,old))))throw new IOException("Restore ancestry digest");
    }
    private RestoreChoice chooseRestore(State state,List<Book> candidates)throws IOException{
        RestoreChoice choice=null;
        for(Book retired:candidates){
            Receipt removal=store.removalForOwner(retired.id,retired.incarnation);RestoreRecord used=store.restorationForRemoval(removal.op);
            if(used!=null){
                if(ProductDerivedTxtRestore.KIND.equals(used.kind))verifyConsumedDerived(state,retired,removal,used);else verifyConsumedRestore(state,retired,removal,used);
                continue;
            }
            if(choice!=null)throw new IOException("Ambiguous retired source");choice=new RestoreChoice(retired,removal);
        }
        if(choice==null)throw new IOException("No unused removal receipt");return choice;
    }
    private void verifyRestoreProfile(Book old,Book admitted)throws IOException{
        if(!exactOriginal(old,admitted)||admitted.refs.size()!=1||!LogicalRepository.restorableOriginal(old))throw new IOException("Retired source restoration profile unavailable");
        // Prepared cache history alone is not a reading record; the new owner never inherits its transcript.
    }
    private ImportResult restoreOriginal(long revision,State state,Book admitted,ClaimedOriginal source,List<Book> candidates)throws IOException{
        RestoreChoice choice=chooseRestore(state,candidates);Book old=choice.book;
        if(old.representation!=Representation.ORIGINAL)return restoreDerivedTxt(state,old,admitted,source);
        if("cbr".equals(old.format))return restoreCbr(state,old,admitted,(ClaimedCbr)source,choice.removal);
        verifyRestoreProfile(old,admitted);
        Book next=new Book(admitted.id,admitted.incarnation,old.title,old.format,old.aliases,old.collections,old.page,old.readerRecord,LogicalRepository.restoredMetadata(old),admitted.refs);
        authority.invalidateOwnerLeases(invalidateTranscript);UUID operation=source.operation();
        Map<UUID,UUID> tokens=receiptTokens(next);LogicalRepository repo=receiptRepository(source,operation,tokens);
        RestoreRecord intent=repo.beginRestore(revision,operation,choice.removal,next);
        ingestPending(repo,revision,operation,next,tokens);
        return new ImportResult(commitTypedRestore(repo,intent),false);
    }
    private boolean abandonedRetry(Book retired,long revision)throws IOException{
        return store.abandonedImportRetry(retired,revision,(r,b,rev)->{
            State state=authority.status();if(state.revision!=rev)throw new IOException("Derived TXT retry revision");derivedTxt.recheck(state,r,b,false,()->!authority.documentCurrent());
        });
    }
    private void verifyConsumedDerived(State s,Book old,Receipt removed,RestoreRecord record)throws IOException{
        verifyConsumedRemoval(s,old,removed,record);Book child=s.books.get(record.newEntry);if(child==null)child=s.retired.get(record.newEntry);
        if(child==null)throw new IOException("Derived TXT descendant missing");derivedTxt.verifyConsumed(s,old,child,record);
    }
    private void verifyLiveSources(State s)throws IOException{
        for(Book book:s.books.values())for(Ref ref:book.refs.values())if(!blobs.verify(ref))throw new IOException("Live source unverified");
    }
    private ImportResult restoreDerivedTxt(State state,Book old,Book admitted,ClaimedOriginal raw)throws IOException{
        verifyLiveSources(state);ProductDerivedTxtRestore.Prepared p=derivedTxt.prepare(state,old,admitted,raw,()->!authority.documentCurrent());
        authority.invalidateOwnerLeases(invalidateTranscript);if(!authority.documentCurrent())throw new IOException("Derived TXT admission revoked");
        Map<UUID,Book> pending=new LinkedHashMap<>(state.pending);pending.put(p.record.op,p.book);
        store.compareAndSetDerivedTxtRestore(state.revision,state.next(state.mode,state.exportDigest,state.books,pending),p.record,p.witness);
        ingestRebound(p);
        if(!authority.documentCurrent())throw new IOException("Derived TXT restore interrupted");
        Book live=commitDerivedTxt(p.record);
        if(!"epub".equals(live.format)||p.graphic)return new ImportResult(live,false,p);
        return finishEmbeddedEpub(live,p,raw);
    }
    static final class EmbeddedResult{
        final String status,imageSha;final Receipt receipt;final Ref ref;
        EmbeddedResult(String status,String imageSha,Receipt receipt,Ref ref){this.status=status;this.imageSha=imageSha;this.receipt=receipt;this.ref=ref;}
    }
    private static EmbeddedResult coverStatus(String status){return new EmbeddedResult(status,null,null,null);}
    private ImportResult finishEmbeddedEpub(Book live,ProductDerivedTxtRestore.Prepared p,ClaimedOriginal raw)throws IOException{
        if(!(raw instanceof ClaimedEpub))return new ImportResult(live,false,p,null,coverStatus("UNAVAILABLE"));
        long revision=p.record.before+2;PreparedCover attempt=null;
        try(ClaimedEmbeddedCover cover=((ClaimedEpub)raw).extractEmbeddedCover(revision,live,p.record.op,p.rawSha,p.rawSize)){
            if(cover==null)return new ImportResult(live,false,p,null,coverStatus("NONE"));
            cover.verifyBinding(revision,live,p.record.op,p.rawSha,p.rawSize);
            State state=checkedWritable(revision);
            if(!sameRow(live,state.books.get(live.id))||live.refs.size()!=1)throw new IOException("Embedded EPUB owner changed");
            attempt=prepareCover(state,live,"coverFront",cover,"embedded");
            String imageSha=cover.imageSha();if(imageSha==null||!imageSha.matches("[a-f0-9]{64}"))throw new IOException("Embedded EPUB image proof");
            attempt.imageSha=imageSha;cover.verifyBinding(revision,live,p.record.op,p.rawSha,p.rawSize);
            commitCover(state,attempt);
            return confirmedEmbedded(p,attempt);
        }catch(IOException|JSONException|RuntimeException failure){
            return reconcileEmbeddedFailure(live,p,attempt,revision);
        }
    }
    private ImportResult confirmedEmbedded(ProductDerivedTxtRestore.Prepared p,PreparedCover attempt)throws IOException{
        State state=authority.status();Receipt actual=store.receipt(attempt.receipt.op);
        if(actual==null||!actual.matches(attempt.receipt)||state.revision!=attempt.receipt.after||!sameRow(attempt.next,state.books.get(attempt.next.id)))throw new IOException("Embedded cover receipt not confirmed");
        return new ImportResult(attempt.next,false,p,null,new EmbeddedResult("COMMITTED",attempt.imageSha,actual,attempt.next.refs.get("coverFront")));
    }
    private ImportResult reconcileEmbeddedFailure(Book live,ProductDerivedTxtRestore.Prepared p,PreparedCover attempt,long revision)throws IOException{
        if(attempt!=null&&store.receipt(attempt.receipt.op)!=null)return confirmedEmbedded(p,attempt);
        State current=checkedWritable(revision);if(!sameRow(live,current.books.get(live.id)))throw new IOException("Embedded cover outcome uncertain");
        return new ImportResult(live,false,p,null,coverStatus("UNAVAILABLE"));
    }
    private static boolean sameRow(Book expected,Book actual)throws IOException{
        return actual!=null&&Codec.digestBooks(Collections.singletonMap(expected.id,expected)).equals(Codec.digestBooks(Collections.singletonMap(actual.id,actual)));
    }
    private void ingestRebound(ProductDerivedTxtRestore.Prepared p)throws IOException{
        // MediaLab holds its root lock while it calls Source.open; acquire the old generation lease first.
        if(!authority.documentCurrent())throw new IOException("Derived import revoked");
        try(java.io.InputStream stream=p.envelope.source.open()){
            if(!authority.documentCurrent())throw new IOException("Derived import revoked");java.util.concurrent.atomic.AtomicBoolean opened=new java.util.concurrent.atomic.AtomicBoolean();
            blobs.ingest(p.book.refs.get("source"),()->{if(!opened.compareAndSet(false,true))throw new IOException("Derived stream replay");return stream;});
        }
    }
    private Book commitDerivedTxt(RestoreRecord r)throws IOException{
        State s=authority.status();Book next=s.pending.get(r.op);RestoreRecord actual=store.restore(r.op);
        if(r.done||actual==null||actual.done||!actual.same(r)||s.revision!=r.before+1||s.pending.size()!=1||next==null)throw new IOException("Derived TXT restore intent");
        verifyLiveSources(s);ProductDerivedTxtRestore.Witness proof=derivedTxt.recheck(s,r,next,true,()->!authority.documentCurrent());
        Map<UUID,Book> books=new LinkedHashMap<>(s.books),pending=new LinkedHashMap<>(s.pending);books.put(next.id,next);pending.remove(r.op);
        if(!authority.documentCurrent())throw new IOException("Derived TXT restore revoked");store.compareAndSetDerivedTxtRestore(s.revision,s.next(s.mode,s.exportDigest,books,pending),r.completed(),proof);return next;
    }
    private Book commitTypedRestore(LogicalRepository repo,RestoreRecord intent)throws IOException{
        if(ProductDerivedTxtRestore.KIND.equals(intent.kind))return commitDerivedTxt(intent);
        if(intent.done||"cbr".equals(intent.kind))throw new IOException("Typed restore intent unsupported");
        RestoreRecord committed=repo.commitRestore(intent);State state=authority.status();Book live=state.books.get(committed.newEntry);
        if(!committed.done||live==null||!live.incarnation.equals(committed.newIncarnation)||!live.refs.get("source").id.equals(committed.media))throw new IOException("Restore commit unavailable");
        return live;
    }
    /** Same admitted bytes, never title or remote alias. A derived legacy ref is
     * not an original; known historical fingerprint collisions require reconciliation. */
    private static boolean exactOriginal(Book existing,Book incoming){
        Ref a=existing.refs.get("source"),b=incoming.refs.get("source");
        return existing.representation==Representation.ORIGINAL&&existing.format.equals(incoming.format)&&a.kind.equals(b.kind)&&a.size==b.size&&a.sha.equals(b.sha);
    }
    private static boolean matchingDerivedHistory(Book existing,Book incoming)throws IOException{
        if(existing.representation==Representation.ORIGINAL||!existing.format.equals(incoming.format))return false;
        try{String hash=new JSONObject(incoming.legacyMetadata).optString("contentHash"),raw=incoming.refs.get("source").sha;
            return matchesHistoricalHash(existing,hash)||matchesHistoricalHash(existing,raw);
        }catch(JSONException failure){throw new IOException("Historical source metadata",failure);}
    }
    private static boolean matchesHistoricalHash(Book existing,String hash)throws JSONException{
        return !hash.isEmpty()&&(hash.equals(new JSONObject(existing.legacyMetadata).optString("contentHash"))||(ProductDerivedTxtRestore.rebindFormat(existing.format)&&existing.aliases.contains(hash)));
    }
    interface AbandonedImportProof {boolean retry(Book retired,long revision)throws IOException;}
    static final class ImportMatch{
        final Book live;final List<Book> retired;
        ImportMatch(Book live,List<Book> retired){this.live=live;this.retired=Collections.unmodifiableList(retired);}
    }
    static ImportMatch matchOriginal(State state,Book incoming,AbandonedImportProof abandoned)throws IOException{
        Book found=null;
        for(Book live:state.books.values()){
            if(!matchingDerivedHistory(live,incoming)&&!exactOriginal(live,incoming))continue;
            if(found!=null)throw new IOException("Ambiguous live source");found=live;
        }
        List<Book> retired=new ArrayList<>();
        if(found==null||found.representation!=Representation.ORIGINAL)for(Book row:state.retired.values()){
            if((exactOriginal(row,incoming)||matchingDerivedHistory(row,incoming))&&(found!=null||!abandoned.retry(row,state.revision)))retired.add(row);
        }return new ImportMatch(found,retired);
    }
    private void verifyDuplicate(ClaimedOriginal source,Book admitted,Book existing)throws IOException{
        Ref raw=admitted.refs.get("source");
        try(java.io.InputStream stream=source.consume(raw.id).open()){
            SourceProof proof=SourceProof.read(stream,raw.size,()->!authority.documentCurrent());
            if(proof.size!=raw.size||!raw.sha.equals(proof.rawSha))throw new IOException("Import source changed");
        }
        if(ProductCbrRestore.owner(existing)){ProductCbrRestore.samePack(existing,admitted);((ClaimedCbr)source).verifyPack(admitted);}
        verifyExistingDuplicate(existing,blobs,cbrRestore::verifyDurable);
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
    /** Explicit recovery only. An incomplete/cancelled pending import is never silently committed.
     * If all exact vault refs already completed before interruption, user may recover that operation. */
    public Book recoverComplete(long revision,UUID operation)throws IOException{
        State s=authority.status();
        if(s.mode!=Mode.ACTIVE||s.revision!=revision||s.pending.size()!=1)throw new IOException("Recovery owner");
        Book pending=s.pending.get(operation);if(pending==null)throw new IOException("Recovery operation");
        for(Ref ref:pending.refs.values())if(!blobs.verify(ref))throw new IOException("Recovery source incomplete; preserve pending witness");
        authority.invalidateOwnerLeases(invalidateTranscript);
        RestoreRecord intent=store.restore(operation);if(ProductCbrRestore.owner(pending))return completeCbr(s,operation,pending,intent);
        if(intent!=null)return commitTypedRestore(repository(),intent);
        return repository().commit(revision,operation);
    }
    public void abandonIncomplete(long revision,UUID operation)throws IOException{
        State s=authority.status();
        if(s.mode!=Mode.ACTIVE||s.revision!=revision||s.pending.size()!=1)throw new IOException("Recovery owner");
        Book pending=s.pending.get(operation);if(pending==null)throw new IOException("Recovery operation");
        boolean incomplete=false;for(Ref ref:pending.refs.values())if(!blobs.verify(ref))incomplete=true;
        if(!incomplete)throw new IOException("Verified source must be recovered, not abandoned");
        authority.invalidateOwnerLeases(invalidateTranscript);
        RestoreRecord intent=store.restore(operation);
        if(ProductCbrRestore.owner(pending)){abandonCbr(s,operation,pending,intent);return;}
        if(intent!=null&&ProductDerivedTxtRestore.KIND.equals(intent.kind))store.abandonDerivedTxtRestore(revision,operation,pending,derivedTxt.recheck(s,intent,pending,false,()->!authority.documentCurrent()));
        else if(intent!=null)store.abandonProductRestore(revision,operation,pending);else store.abandonProductPending(revision,operation,pending);
    }
    private LogicalRepository repository(){return new LogicalRepository(store,blobs,(t,o,m)->{throw new IOException("No import receipt");});}
    public Receipt assignCover(long revision,UUID entry,UUID incarnation,String role,UUID receipt,long generation,NativeCoverAdmission coverAdmission)throws IOException,JSONException{
        State s=writable(revision);Book old=s.books.get(entry);
        if(old==null||!old.incarnation.equals(incarnation)||!Arrays.asList("coverFront","coverBack").contains(role))throw new IOException("Cover owner");
        try(ClaimedCover cover=coverAdmission.claim(revision,entry,incarnation,role,receipt,generation)){
            PreparedCover prepared=prepareCover(s,old,role,cover,"assigned");commitCover(s,prepared);return prepared.receipt; // old immutable cover retained
        }
    }
    private static final class PreparedCover {
        final Book next;final Receipt receipt;String imageSha;
        PreparedCover(Book next,Receipt receipt){this.next=next;this.receipt=receipt;}
    }
    private void checkCoverIdentity(State state,Ref ref)throws IOException{
        List<Book> rows=new ArrayList<>(state.books.values());rows.addAll(state.retired.values());rows.addAll(state.pending.values());
        for(Book b:rows){
            if(b.id.equals(ref.id)||b.incarnation.equals(ref.id))throw new IOException("Cover identity already reserved");
            for(Ref prior:b.refs.values())if(prior.id.equals(ref.id))throw new IOException("Cover identity already reserved");
        }
    }
    private PreparedCover prepareCover(State state,Book old,String role,ClaimedCover cover,String kind)throws IOException,JSONException{
        Ref ref=cover.ref();String color=cover.color();
        if(!"image/jpeg".equals(ref.kind)||ref.size>350*1024||!color.matches("#[0-9a-fA-F]{6}"))throw new IOException("Cover profile");
        checkCoverIdentity(state,ref);
        if(store.receipt(cover.operation())!=null||store.restore(cover.operation())!=null||store.abandonedOperation(cover.operation()))throw new IOException("Cover operation already reserved");
        blobs.ingest(ref,cover.consume());if(!blobs.verify(ref)||!authority.documentCurrent())throw new IOException("Cover source not confirmed");
        JSONObject metadata=new JSONObject(old.legacyMetadata).put(role,ref.id.toString()).put(role+"Color",color).put(role+"Kind",kind);
        Map<String,Ref> refs=new TreeMap<>(old.refs);refs.put(role,ref);
        Book next=new Book(old.id,old.incarnation,old.title,old.format,old.aliases,old.collections,old.page,old.readerRecord,metadata.toString(),refs);
        return new PreparedCover(next,new Receipt(cover.operation(),old.id,old.incarnation,state.revision,Codec.digestBooks(Collections.singletonMap(old.id,next)),"cover"));
    }
    private void commitCover(State state,PreparedCover prepared)throws IOException{
        Map<UUID,Book> books=new LinkedHashMap<>(state.books);books.put(prepared.next.id,prepared.next);
        store.compareAndSetReceipt(state.revision,state.next(state.mode,state.exportDigest,books,state.pending),prepared.receipt);
    }
    public void move(long revision,UUID entry,UUID incarnation,List<String> collections)throws IOException{
        writable(revision);repository().move(revision,entry,incarnation,collections);
    }
    public Receipt remove(long revision,UUID op,UUID entry,UUID incarnation)throws IOException{
        State s=writable(revision);Book book=s.books.get(entry);if(book==null||!book.incarnation.equals(incarnation))throw new IOException("Removal owner");
        Receipt request=new Receipt(op,entry,incarnation,revision,Codec.digestBooks(Collections.singletonMap(entry,book)),"remove");
        return repository().removeReceipt(request); // retain native media; no deletion authority
    }
    ProductPreparedHistory.Status preparedHistory(Book book,ProductCatalogPort.NativePageProof proof)throws IOException{
        return new ProductPreparedHistory(store).status(authority.status(),book,proof);
    }
    private String mergeReader(Book book,long revision,int page,String kind,Object delta,int exactPageCount)throws IOException,JSONException{
        if("pdf".equals(book.format)&&"text".equals(kind)){
            ProductPreparedHistory.Status historical=preparedHistory(book,b->exactPageCount);
            if(!historical.writable())throw new IOException("Historical prepared position unresolved");
            Ref ref=book.refs.get("source");CatalogTranscriptStore transcripts=store.transcript2();
            CatalogTranscriptStore.Owner owner=new CatalogTranscriptStore.Owner(revision,book.id,book.incarnation,ref.id,ref.sha,ref.size,exactPageCount);
            CatalogTranscriptStore.Head head=transcripts.metadata(owner);
            if(head==null||page<1||page>head.done)throw new IOException("Prepared PDF source page unavailable");
            transcripts.read(owner,head.epoch,page); // parser+seal+chain, exact current physical source page
            String next=ReaderDelta.mergePreparedPdf(book.readerRecord,page,exactPageCount,delta);
            if(ProductPreparedHistory.VERIFIED.equals(historical.kind))new ProductPreparedHistory(store).validateNext(authority.status(),book,page,exactPageCount,next);
            return next;
        }
        if("epub".equals(book.format)&&book.representation==Representation.LEGACY_DERIVED_V2)verifyDerivedEpubReaderKind(book,page,kind);
        if("epub".equals(book.format)&&"graphic".equals(kind))return ReaderDelta.mergeFixedEpub(book.readerRecord,page,exactPageCount,delta);
        return ReaderDelta.merge(book.readerRecord,book.format,page,kind,delta,exactPageCount);
    }
    private void verifyDerivedEpubReaderKind(Book book,int page,String kind)throws IOException{
        boolean graphic=ProductDerivedTxtRestore.verifiedEpubGraphic(book,blobs.verifyProductDerived(book).descriptor);
        if(graphic&&(page!=0||"text".equals(kind))||!graphic&&"graphic".equals(kind))throw new IOException("Derived EPUB reader profile mismatch");
    }
    public Receipt progress(long revision,UUID op,UUID entry,UUID incarnation,int page,String kind,Object delta,int exactPageCount)throws IOException,JSONException{
        State state=writable(revision);Book book=state.books.get(entry);
        if(book==null||!book.incarnation.equals(incarnation)||page<0||page>exactPageCount)throw new IOException("Reader owner/page");
        // exactPageCount must be native source/decoder proof, never renderer-provided.
        String next=mergeReader(book,revision,page,kind,delta,exactPageCount);
        String digest=ReaderDelta.fingerprint(new JSONArray().put(revision).put(entry.toString()).put(incarnation.toString()).put(page).put(kind).put(delta));
        Receipt request=new Receipt(op,entry,incarnation,revision,digest,kind);
        if("pdf".equals(book.format)&&"text".equals(kind)){
            ProductPreparedHistory history=new ProductPreparedHistory(store);
            if(ProductPreparedHistory.VERIFIED.equals(history.status(state,book,b->exactPageCount).kind)){
                ProductPreparedHistory.Witness witness=history.witness(state,book,page,exactPageCount,next,request);
                Map<UUID,Book> books=new LinkedHashMap<>(state.books);books.put(entry,book.progress(page,next));
                store.compareAndSetPrepared(revision,state.next(state.mode,state.exportDigest,books,state.pending),request,witness);
                return request;
            }
        }
        return repository().progressReceipt(request,page,next);
    }
}
