package lab.bookhaven.logical;
import java.io.IOException;
import java.util.UUID;
public final class SourceTicketsTest {
    static void require(boolean b){if(!b)throw new AssertionError();}
    static void expired(SourceTickets<String> t,UUID id)throws Exception{try{t.take(id);throw new AssertionError("Ticket remained valid");}catch(IOException expected){}}
    public static void main(String[] args)throws Exception{
        long[] clock={0};SourceTickets<String> t=new SourceTickets<>(()->clock[0]);
        for(int i=0;i<8;i++){UUID id=t.issue("bad");require(t.take(id).equals("bad"));expired(t,id);}
        UUID valid=t.issue("valid");require(t.take(valid).equals("valid"));
        UUID[] full=new UUID[8];for(int i=0;i<8;i++)full[i]=t.issue("unused");
        try{t.issue("overflow");throw new AssertionError("Cap");}catch(IOException expected){}
        t.release(full[0]);expired(t,full[0]);UUID freed=t.issue("freed");clock[0]+=30_000_000_000L;expired(t,freed);
        UUID next=t.issue("new");require(t.take(next).equals("new"));UUID revoked=t.issue("revoked");t.clear();expired(t,revoked);
        System.out.println("PASS eight consumed invalid tickets then valid, outstanding cap, release, monotonic expiry, document revocation");
    }
}
