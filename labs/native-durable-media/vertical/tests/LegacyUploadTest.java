package lab.bookhaven.logical;
import java.util.*;
import java.util.concurrent.atomic.AtomicLong;
import java.io.IOException;
public final class LegacyUploadTest {
    interface Op {void run()throws Exception;}
    static void reject(Op op)throws Exception{try{op.run();throw new AssertionError("Expected rejection");}catch(IOException expected){}}
    static void check(boolean ok){if(!ok)throw new AssertionError();}
    public static void main(String[] args)throws Exception{
        byte[] raw="hello".getBytes(java.nio.charset.StandardCharsets.UTF_8);String hash="2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";
        UUID entry=UUID.randomUUID(),inc=UUID.randomUUID(),media=UUID.randomUUID();LegacyUpload.Descriptor d=new LegacyUpload.Descriptor(entry,inc,media,"epub","a".repeat(64),hash,raw.length);
        AtomicLong time=new AtomicLong();LegacyUpload u=new LegacyUpload(time::get);UUID first=u.begin(d);reject(()->u.begin(d));reject(()->u.append(UUID.randomUUID(),0,"aGVs"));check(u.append(first,0,"aGVs")==3);reject(()->u.append(first,0,"bG8="));reject(()->u.finish(first,(a,b)->{}));
        UUID second=u.begin(d);check(u.append(second,0,"aGVs")==3);check(u.append(second,3,"bG8=")==5);u.finish(second,(a,b)->check(a.matches(d)&&Arrays.equals(raw,b)));reject(()->u.finish(second,(a,b)->{}));reject(()->u.begin(d));check(Arrays.equals(raw,u.verified(d)));
        reject(()->u.verified(new LegacyUpload.Descriptor(entry,UUID.randomUUID(),media,"epub","a".repeat(64),hash,raw.length)));
        u.clear();UUID expired=u.begin(d);time.set(120_000_000_000L);reject(()->u.append(expired,0,"aGVs"));UUID fresh=u.begin(d);u.append(fresh,0,"aGVsbG8=");u.close();reject(()->u.finish(fresh,(a,b)->{}));reject(()->u.begin(d));
        System.out.println("PASS bounded chunk sequence, one-use ticket, owner, exact SHA/size, expiry, duplicate and close");
    }
}
