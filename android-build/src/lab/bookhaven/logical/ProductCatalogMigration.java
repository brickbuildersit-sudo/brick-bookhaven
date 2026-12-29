package lab.bookhaven.logical;

import java.io.IOException;
import java.util.UUID;
import java.util.Objects;
import lab.bookhaven.MediaLab;
import static lab.bookhaven.logical.LogicalRepository.*;

/** One-way authority cutover; legacy browser remains sole authority until durable native activation. */
public final class ProductCatalogMigration {
    public interface NativeCutoverGuard {
        /** Must be obtained from actual host: all legacy writers frozen, exact source inventory rechecked. */
        boolean browserFrozenAndCurrent(String browserDigest)throws IOException;
        /** Verify all expected transcript/cover/metadata parity in the same store, not a renderer boolean. */
        boolean completeDerivedProof(String exportDigest,String expectationDigest)throws IOException;
        /** Explicit native authorization; never renderer supplied. */
        boolean authorized();
    }
    private final NormalizedStateStore store;
    private final NativeBlobPort blobs;
    private final LogicalRepository repository;
    private final ProductMigrationJournal journal;
    public ProductCatalogMigration(NormalizedStateStore store,NativeBlobPort blobs,LogicalRepository repository,ProductMigrationJournal journal){
        this.store=Objects.requireNonNull(store);this.blobs=Objects.requireNonNull(blobs);this.repository=Objects.requireNonNull(repository);this.journal=Objects.requireNonNull(journal);
    }
    public void begin(String browserDigest,String expectations,LegacyExport export)throws IOException{
        State state=store.read();journal.reconcile(state);
        if(state.mode==Mode.ACTIVE)throw new IOException("Native authority already active");
        // Persist the binding first. Recovery can retry that exact manifest from EMPTY.
        journal.begin(browserDigest,export.digest,expectations);repository.prepareShadow(export);
    }
    private ProductMigrationJournal.Witness copying(String digest)throws IOException{
        State s=store.read();journal.reconcile(s);ProductMigrationJournal.Witness w=journal.read();
        if(s.mode!=Mode.SHADOW||w==null||!"COPYING".equals(w.phase)||!w.export.equals(digest)||!digest.equals(s.exportDigest))throw new IOException("Shadow copy denied");return w;
    }
    public Ref listed(String digest,UUID media)throws IOException{
        copying(digest);Ref found=null;
        for(Book book:store.read().books.values())for(Ref ref:book.refs.values())if(ref.id.equals(media)){if(found!=null&&!found.equals(ref))throw new IOException("Ambiguous media");found=ref;}
        if(found==null)throw new IOException("Unlisted media");return found;
    }
    public void stage(String digest,UUID media,MediaLab.Source source)throws IOException{
        listed(digest,media);repository.copyShadow(digest,media,source);
    }
    private void verifyMedia(State state)throws IOException{
        for(Book b:state.books.values()){
            for(Ref ref:b.refs.values())if(!blobs.verify(ref))throw new IOException("Source migration incomplete");
            if(b.representation==Representation.LEGACY_DERIVED_V2)blobs.verifyProductDerived(b);
        }
    }
    public void cutover(String digest,NativeCutoverGuard guard)throws IOException{
        Objects.requireNonNull(guard);State state=store.read();journal.reconcile(state);ProductMigrationJournal.Witness w=journal.read();
        if(state.mode!=Mode.SHADOW||w==null||!w.export.equals(digest)||!state.exportDigest.equals(digest)||!guard.authorized()||!guard.browserFrozenAndCurrent(w.browser))throw new IOException("Native cutover denied");
        if(!guard.completeDerivedProof(digest,w.expectations))throw new IOException("Derived migration incomplete");
        verifyMedia(state);
        if(!guard.browserFrozenAndCurrent(w.browser)||!guard.authorized())throw new IOException("Browser snapshot changed");
        if("COPYING".equals(w.phase))journal.transition(w,"COPYING","SEALED");
        else if(!"SEALED".equals(w.phase))throw new IOException("Migration phase");
        // Existing native repository atomically checks canonical manifest + media + SQLite authority CAS.
        repository.activate(digest,true);journal.reconcile(store.read());
    }
}
