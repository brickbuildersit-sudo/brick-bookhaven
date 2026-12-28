package lab.bookhaven.logical;
import java.io.*;
import java.util.*;
import static lab.bookhaven.logical.LogicalRepository.*;
import static lab.bookhaven.logical.LogicalRepositoryTest.*;

/** Actual logical repository with existing CAS model; SQL/Android separate. */
public final class CbrPackAuthorityTest {
    public static void main(String[] args)throws Exception{
        StoreFixture db=new StoreFixture();BlobFixture blobs=new BlobFixture();Broker broker=new Broker();
        LogicalRepository repo=new LogicalRepository(db,blobs,broker);
        LegacyExport export=new LegacyExport(Collections.emptyList());repo.prepareShadow(export);repo.activate(export.digest,true);
        byte[] original=bytes("Synthetic original CBR"),packed=bytes("Synthetic derived pack");
        Ref source=ref("cbr",original),pack=ref(ProfileLimits.CBR_PACK_KIND,packed);Map<String,Ref> refs=new TreeMap<>();refs.put("source",source);refs.put("comicPages",pack);
        Book book=new Book(UUID.randomUUID(),UUID.randomUUID(),"CBR fixture","cbr",Collections.emptyList(),Collections.emptyList(),2,"{}","{\"cbrIndexSha\":\""+"a".repeat(64)+"\"}",refs);
        rejects(()->new Book(book.id,book.incarnation,"PDF","pdf",Collections.emptyList(),Collections.emptyList(),1,"{}","{}",Map.of("source",ref("pdf",original),"comicPages",pack)));
        rejects(()->new Book(book.id,book.incarnation,"CBR","cbr",Collections.emptyList(),Collections.emptyList(),1,"{}","{}",Map.of("source",source,"notes",pack)));
        rejects(()->new Ref(UUID.randomUUID(),pack.sha,pack.kind,ProfileLimits.CBR_PACK_MAX+1));
        UUID op=UUID.randomUUID();long rev=db.read().revision;repo.begin(rev,op,book);long pending=db.read().revision;
        check(db.read().books.isEmpty()&&db.read().pending.size()==1,"No premature publication");
        repo.ingest(pending,op,source.id,broker.issue(op,source.id,original));
        rejects(()->repo.commitCbrPack(pending,op,book,b->{}));
        repo.ingest(pending,op,pack.id,broker.issue(op,pack.id,packed));
        rejects(()->repo.commit(pending,op));rejects(()->repo.commitCbrPack(pending,op,book,b->{throw new IOException("Mismatch");}));
        db.fault=true;rejects(()->repo.commitCbrPack(pending,op,book,b->{}));db.fault=false;
        check(db.read().books.isEmpty()&&db.read().pending.size()==1,"Rollback");
        db.afterCommit=true;rejects(()->repo.commitCbrPack(pending,op,book,b->{}));db.afterCommit=false;
        check(db.read().books.size()==1&&db.read().pending.isEmpty()&&db.receipt(op).kind.equals("cbr-import"),"Lost ACK durable");
        Book replay=repo.commitCbrPack(pending,op,book,b->check(b.refs.equals(refs),"Exact media"));check(replay.refs.equals(refs),"Exact replay");
        rejects(()->repo.commitCbrPack(pending+1,op,book,b->{}));
        rejects(()->repo.commitCbrPack(pending,op,book.progress(3,"{}"),b->{}));
        repo.move(db.read().revision,book.id,book.incarnation,Collections.singletonList("QA"));
        check(repo.commitCbrPack(pending,op,book,b->{}).collections.equals(Collections.singletonList("QA")),"Replay does not overwrite new state");
        long removeRev=db.read().revision;UUID remove=UUID.randomUUID();
        repo.removeReceipt(new Receipt(remove,book.id,book.incarnation,removeRev,sha256(bytes("remove")),"remove"));
        rejects(()->repo.commitCbrPack(pending,op,book,b->{}));
        check(repo.retiredRefForCollection(db.read().revision,remove,book.id,book.incarnation,pack.id).equals(pack),"Pack exact retired witness");
        check(repo.retiredRefForCollection(db.read().revision,remove,book.id,book.incarnation,source.id).equals(source),"Source exact retired witness");
        System.out.println("PASS CBR typed slot, source+pack reservation, missing media, verifier failure, CAS rollback/lost ACK/replay, move and both retired refs");
    }
}
