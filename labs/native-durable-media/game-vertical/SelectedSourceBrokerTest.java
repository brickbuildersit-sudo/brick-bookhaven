package lab.bookhaven.logical;

import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

public final class SelectedSourceBrokerTest {
    interface Checked {void run()throws IOException;}
    static void verify(boolean value){if(!value)throw new AssertionError();}
    static void rejects(Checked checked)throws IOException{try{checked.run();throw new AssertionError("accepted denied action");}catch(IOException expected){}}
    public static void main(String[] args)throws Exception{
        AtomicLong now=new AtomicLong();AtomicReference<UUID> launch=new AtomicReference<>();SelectedSourceBroker broker=new SelectedSourceBroker(now::get,launch::set);
        UUID a=broker.begin();verify(a.equals(launch.get()));verify("PENDING".equals(broker.claim(a).status));rejects(()->broker.begin());
        rejects(()->broker.claim(UUID.randomUUID()));broker.complete(UUID.randomUUID(),"new.txt");verify("PENDING".equals(broker.claim(a).status));
        broker.complete(a,"../../foreign.txt");verify("CANCELLED".equals(broker.claim(a).status));verify(!broker.consume("new.txt"));
        UUID b=broker.begin();broker.complete(b,"new.txt");verify("new.txt".equals(broker.claim(b).name));rejects(()->broker.claim(b));
        rejects(()->broker.read(b,"new.pdf"));broker.read(b,"new.txt");verify(!broker.consume("new.txt"));broker.checkStream(b,"new.txt");broker.finished(b,"new.txt");verify(!broker.consume("new.pdf"));verify(broker.consume("new.txt"));verify(!broker.consume("new.txt"));
        UUID c=broker.begin();broker.complete(c,"new.pdf");broker.claim(c);broker.read(c,"new.pdf");now.addAndGet(30_000_000_000L);rejects(()->broker.checkStream(c,"new.pdf"));verify(!broker.consume("new.pdf"));
        UUID d=broker.begin();broker.cancel(d);broker.complete(d,"new.txt");verify("CANCELLED".equals(broker.claim(d).status));
        UUID e=broker.begin();now.addAndGet(120_000_000_000L);broker.complete(e,"new.txt");verify("CANCELLED".equals(broker.claim(e).status));
        UUID f=broker.begin();SelectedSourceBroker other=new SelectedSourceBroker(now::get,x->{});other.begin();rejects(()->other.claim(f));broker.close();rejects(()->broker.claim(f));rejects(()->broker.begin());
        SelectedSourceBroker repair=new SelectedSourceBroker(now::get,x->{});UUID g=repair.begin();
        rejects(()->repair.claimNativeRepair(UUID.randomUUID(),"new.pdf"));verify("PENDING".equals(repair.claimNativeRepair(g,"new.pdf").status));
        repair.complete(g,"new.txt");rejects(()->repair.claimNativeRepair(g,"new.pdf"));repair.cancel(g);
        UUID h=repair.begin();repair.complete(h,"new.pdf");verify("READY".equals(repair.claimNativeRepair(h,"new.pdf").status));rejects(()->repair.claimNativeRepair(h,"new.pdf"));verify(!repair.consume("new.pdf"));
        UUID stale=repair.begin();repair.complete(stale,"new.pdf");now.addAndGet(30_000_000_000L);verify("CANCELLED".equals(repair.claimNativeRepair(stale,"new.pdf").status));
        SelectedSourceBroker ordinary=new SelectedSourceBroker(now::get,x->{});UUID ordinaryId=ordinary.begin();ordinary.complete(ordinaryId,"new.cbr");verify("CANCELLED".equals(ordinary.claim(ordinaryId).status));
        SelectedSourceBroker large=new SelectedSourceBroker(now::get,x->{},true);UUID largeId=large.begin();large.complete(largeId,"new.cbr");verify("new.cbr".equals(large.claim(largeId).name));large.startRanges(largeId,"new.cbr");large.checkRangeStream(largeId,"new.cbr");large.finished(largeId,"new.cbr");verify(large.consume("new.cbr"));verify(!large.consume("new.cbr"));
        for(String foreign:new String[]{"NEW.CBR","../new.cbr","other.cbr",null}){UUID denied=large.begin();large.complete(denied,foreign);verify("CANCELLED".equals(large.claim(denied).status));}
        System.out.println("PASS selected-source broker owner, foreign, cancellation, replay, complete stream, expiry and close");
    }
}
