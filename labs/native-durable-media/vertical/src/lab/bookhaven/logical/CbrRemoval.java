package lab.bookhaven.logical;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import lab.bookhaven.LogicalOperationLock;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Explicit lab CBR tombstone and two-ref physical collection; no arbitrary media ID. */
final class CbrRemoval {
    private final Path root;private final NormalizedStateStore store;private final LogicalRepository repo;private final NativeBlobPort blobs;
    CbrRemoval(Path root,NormalizedStateStore store,LogicalRepository repo,NativeBlobPort blobs){this.root=root;this.store=store;this.repo=repo;this.blobs=blobs;}
    private static void check(boolean x,String m)throws IOException{if(!x)throw new IOException(m);}
    private static boolean packBook(Book b,UUID inc){return b!=null&&b.incarnation.equals(inc)&&"cbr".equals(b.format)&&b.representation==Representation.ORIGINAL&&b.refs.get("comicPages")!=null&&CbrPack.KIND.equals(b.refs.get("comicPages").kind);}
    Receipt remove(long rev,UUID entry,UUID inc,UUID op)throws Exception{
        return LogicalOperationLock.run(root,()->{
            Receipt request=new Receipt(op,entry,inc,rev,sha256(("cbr-remove-v1:"+rev+":"+entry+":"+inc+":"+op).getBytes(StandardCharsets.UTF_8)),"remove");
            Receipt prior=repo.priorReceipt(request);if(prior!=null)return prior;
            State s=store.read();check(s.revision==rev&&packBook(s.books.get(entry),inc),"Only exact live packed CBR");
            return repo.removeReceipt(request);
        });
    }
    boolean collect(long rev,UUID entry,UUID inc)throws Exception{
        return LogicalOperationLock.run(root,()->{
            State s=store.read();Book retired=s.retired.get(entry);check(s.revision==rev&&packBook(retired,inc),"Only exact retired packed CBR");
            Receipt removal=store.removalForOwner(entry,inc);List<CollectionWitness> eligible=new ArrayList<>();
            // Both references checked before any unlink, under the same cross-process lock.
            for(Ref ref:retired.refs.values())eligible.add(repo.collectionWitness(rev,removal.op,entry,inc,ref.id));
            for(CollectionWitness witness:eligible)if(!blobs.collectRetired(witness))return false;
            return true;
        });
    }
}
