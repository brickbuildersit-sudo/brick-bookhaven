package lab.bookhaven.logical;
import java.io.IOException;
import java.util.UUID;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Typed lab service. Actual G17 WebKit admission must supply callback evidence.
 * No JSON decoder, addJavascriptInterface, legacy fallback or UI-thread IO here.
 */
public final class CommandFacade {
    public static final class Admission {
        final boolean feature,owned,mainFrame;final String origin,nativeNav,requestNav,id;final int bytes;
        public Admission(boolean feature,boolean owned,boolean mainFrame,String origin,String nativeNav,String requestNav,String id,int bytes){
            this.feature=feature;this.owned=owned;this.mainFrame=mainFrame;this.origin=origin;this.nativeNav=nativeNav;this.requestNav=requestNav;this.id=id;this.bytes=bytes;
        }
    }
    /** Produced only by native parser/source picker. JS supplies opaque one-use token. */
    public interface Drafts { Book consume(UUID operation,UUID token)throws IOException; }
    public static final class CommitReceipt {
        public final long revision;public final UUID entry,incarnation;
        CommitReceipt(long revision,Book b){this.revision=revision;entry=b.id;incarnation=b.incarnation;}
    }
    private final LogicalRepository repo;private final Session session;private final Drafts drafts;
    public CommandFacade(LogicalRepository repo,Session session,Drafts drafts){this.repo=repo;this.session=session;this.drafts=drafts;}
    private void admit(Admission a)throws IOException{
        if(a.nativeNav==null||!a.nativeNav.equals(a.requestNav))throw new IOException("Stale navigation");
        session.admit(a.feature,a.owned,a.mainFrame,a.origin,a.nativeNav,a.id,a.bytes);
    }
    public Listing list(Admission a,long revision,int offset)throws IOException{admit(a);return repo.list(revision,offset);}
    public void begin(Admission a,long rev,UUID operation,UUID draftToken)throws IOException{admit(a);repo.begin(rev,operation,drafts.consume(operation,draftToken));}
    public void ingest(Admission a,long rev,UUID operation,UUID media,UUID token)throws IOException{admit(a);repo.ingest(rev,operation,media,token);}
    public CommitReceipt commit(Admission a,long rev,UUID operation)throws IOException{admit(a);return new CommitReceipt(rev+1,repo.commit(rev,operation));}
    public void remove(Admission a,long rev,UUID book,UUID incarnation)throws IOException{admit(a);repo.remove(rev,book,incarnation);}
    public void progress(Admission a,long rev,UUID book,UUID incarnation,int page,String reader)throws IOException{
        admit(a);if(reader==null||reader.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>4096)throw new IOException("Progress command limit");repo.progress(rev,book,incarnation,page,reader);
    }
    public void repair(Admission a,long rev,UUID book,UUID media,UUID token)throws IOException{admit(a);repo.repair(rev,book,media,token);}
    public UUID readCapability(Admission a,long rev,UUID book,UUID media)throws IOException{admit(a);return repo.readCapability(rev,book,media,session);}
}
