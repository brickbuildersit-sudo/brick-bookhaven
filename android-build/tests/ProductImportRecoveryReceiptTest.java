package lab.bookhaven.logical;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Real Android normalized SQLite receipt distinction, independent of media I/O. */
public final class ProductImportRecoveryReceiptTest {
    private static final String EXPORT=String.join("",Collections.nCopies(64,"e"));
    private static void require(boolean value,String label){if(!value)throw new AssertionError(label);}
    private static Book record(String name)throws Exception{
        byte[] bytes="same synthetic original bytes".getBytes(StandardCharsets.UTF_8);
        SourceProof proof=SourceProof.read(new ByteArrayInputStream(bytes),bytes.length,()->false);
        Ref source=new Ref(UUID.randomUUID(),proof.rawSha,"txt",proof.size);
        return new Book(UUID.randomUUID(),UUID.randomUUID(),name,"txt",Collections.emptyList(),Collections.emptyList(),0,"{}","{}",Collections.singletonMap("source",source));
    }
    private static State state(long revision,Mode mode,Map<UUID,Book> live,Map<UUID,Book> pending,Map<UUID,Book> retired){
        return new State(revision,mode,EXPORT,live,pending,retired);
    }
    private static Map<UUID,Book> book(Book b){return Collections.singletonMap(b.id,b);}
    private static Map<UUID,Book> none(){return Collections.emptyMap();}
    private interface Checked {void run()throws Exception;}
    private static void denied(Checked action)throws Exception{
        try{action.run();throw new AssertionError("Unverified receipt accepted");}catch(IOException expected){}
    }
    private static void enable(NormalizedStateStore store)throws Exception{store.enableRemovals();store.enableRestores();}
    public static void main(String[] args)throws Exception{
        require(args.length==1&&args[0].startsWith("/data/local/tmp/bh-legacy-history-"),"Disposable test root required");
        Path root=Files.createTempDirectory(Paths.get(args[0]),"receipt-");
        Book abandoned=record("abandoned.txt"),removed=record("removed.txt"),retry=record("retry.txt");UUID abandonedOp=UUID.randomUUID(),removeOp=UUID.randomUUID();
        try(NormalizedStateStore store=NormalizedStateStore.openProduct(root,phase->{})){
            enable(store);store.compareAndSet(0,state(1,Mode.SHADOW,none(),none(),none()));
            store.compareAndSet(1,state(2,Mode.ACTIVE,none(),none(),none()));
            store.compareAndSet(2,state(3,Mode.ACTIVE,none(),Collections.singletonMap(abandonedOp,abandoned),none()));
            store.abandonProductPending(3,abandonedOp,abandoned);
            require(store.abandonedImportRetry(store.read().retired.get(abandoned.id),4),"Actual abandoned receipt did not allow retry");
            require(ProductCatalogMutations.matchOriginal(store.read(),retry,store::abandonedImportRetry).retired.isEmpty(),"Abandoned import blocked exact source");
            denied(()->store.abandonedImportRetry(abandoned,3));
            denied(()->store.abandonedImportRetry(abandoned.progress(1,"{}"),4));
            store.compareAndSet(4,state(5,Mode.ACTIVE,none(),Collections.singletonMap(UUID.randomUUID(),removed),book(abandoned)));
            store.compareAndSet(5,state(6,Mode.ACTIVE,book(removed),none(),book(abandoned)));
            Receipt receipt=new Receipt(removeOp,removed.id,removed.incarnation,6,Codec.digestBooks(book(removed)),"remove");
            Map<UUID,Book> retired=new LinkedHashMap<>();retired.put(abandoned.id,abandoned);retired.put(removed.id,removed);
            store.compareAndSetReceipt(6,state(7,Mode.ACTIVE,none(),none(),retired),receipt);
            require(!store.abandonedImportRetry(removed,7),"Actual user removal conflated with abandoned import");
            require(ProductCatalogMutations.matchOriginal(store.read(),retry,store::abandonedImportRetry).retired.size()==1,"True removal must remain typed restore candidate");
            denied(()->store.abandonedImportRetry(retry,7));
        }
        try(NormalizedStateStore store=NormalizedStateStore.openProduct(root,phase->{})){
            enable(store);require(store.read().revision==7,"Cold revision mismatch");
            require(store.abandonedImportRetry(store.read().retired.get(abandoned.id),7),"Abandoned receipt lost at cold open");
            require(!store.abandonedImportRetry(store.read().retired.get(removed.id),7),"Removal receipt lost at cold open");
            require(ProductCatalogMutations.matchOriginal(store.read(),retry,store::abandonedImportRetry).retired.size()==1,"True removal must remain typed restore candidate");
        }
        System.out.println("PASS ProductImportRecoveryReceipt: actual Android SQLite, exact abandon and removal receipts, cold reopen");
    }
}
