package lab.bookhaven.logical;

import android.content.Context;
import android.database.sqlite.SQLiteFullException;
import java.io.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import lab.bookhaven.AndroidCatalog;
import lab.bookhaven.LogicalOperationLock;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Real bounded SQLite-full rollback using the exact mixed QA27 store. */
public final class CombinedQuota {
    private static void require(boolean ok,String why)throws IOException{if(!ok)throw new IOException(why);}
    public static String run(Context context)throws Exception{
        require("org.brick.bookhaven.nativegamelab27".equals(context.getPackageName()),"Wrong package");
        Path root=context.getNoBackupFilesDir().getCanonicalFile().toPath().resolve("native-game-v1");
        require(Files.isRegularFile(root.resolve("logical-normalized-lab.sqlite")),"Existing mixed store required");
        return LogicalOperationLock.run(root,()->{
            try(AndroidCatalog vault=AndroidCatalog.open(root,true,true);NormalizedStateStore store=NormalizedStateStore.open(root,p->{},true)){
                vault.enableGc();store.enableRemovals();store.enableRestores();NativeBlobPort blobs=new NativeBlobPort(root,vault,new LegacyDerivedPolicy(),p->{},()->false,true);
                LogicalRepository repo=new LogicalRepository(store,blobs,(t,o,m)->{throw new IOException("No source admission");});
                State state=store.read();UUID entry=UUID.fromString("1dacc3ac-800e-4d83-b8f0-632cffbf7de2");Book book=state.books.get(entry);
                require(state.revision==16&&state.books.size()==8&&state.retired.size()==2&&state.pending.isEmpty()&&book!=null&&book.page==2&&blobs.verify(book.refs.get("source")),"Wrong fixture or revision");
                Receipt receipt=new Receipt(UUID.nameUUIDFromBytes("qa27-quota-v1".getBytes(StandardCharsets.UTF_8)),entry,book.incarnation,state.revision,LogicalRepository.sha256("qa27-quota".getBytes(StandardCharsets.UTF_8)),"page");
                require(store.receipt(receipt.op)==null,"Prior receipt exists");
                boolean denied=false;NormalizedStateStore.QA_QUOTA.set(true);
                try{repo.progressReceipt(receipt,book.page,book.readerRecord);}catch(IOException failure){denied=failure.getCause() instanceof SQLiteFullException;}finally{NormalizedStateStore.QA_QUOTA.set(false);}
                require(denied&&store.read().revision==16&&store.receipt(receipt.op)==null&&blobs.verify(book.refs.get("source")),"Quota rollback incomplete");
                require(repo.progressReceipt(receipt,book.page,book.readerRecord).matches(receipt)&&store.read().revision==17,"Exact retry failed");
                require(repo.progressReceipt(receipt,book.page,book.readerRecord).matches(receipt)&&store.read().revision==17,"Replay duplicated");
                return "PASS SQLiteFull rollback and exact retry rev17";
            }
        });
    }
}
