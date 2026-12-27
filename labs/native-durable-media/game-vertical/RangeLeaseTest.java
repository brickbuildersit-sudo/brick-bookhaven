package org.brick.bookhaven.r13;

import java.io.IOException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

public final class RangeLeaseTest {
    private static final class Resource implements AutoCloseable {
        int closes;
        public void close(){closes++;}
    }
    static void check(boolean b,String why){if(!b)throw new AssertionError(why);}
    static void unavailable(RangeLease<Resource> lease)throws Exception{
        try{lease.begin();throw new AssertionError("Unexpected range lease");}catch(IOException expected){}
    }
    public static void main(String[] args)throws Exception{
        RangeLease<Resource> lease=new RangeLease<>();RangeLease<Resource>.Ticket first=lease.begin();unavailable(lease);
        try{first.await(1,TimeUnit.MILLISECONDS);throw new AssertionError("Expected timeout");}catch(TimeoutException expected){}
        first.cancel();unavailable(lease);Resource late=new Resource();Thread worker=new Thread(()->first.publish(late));worker.start();worker.join();check(late.closes==1,"Late result orphaned");
        RangeLease<Resource>.Ticket second=lease.begin();Resource open=new Resource();second.publish(open);check(second.await(1,TimeUnit.SECONDS)==open,"Handoff");unavailable(lease);
        second.cancel();second.cancel();check(open.closes==1,"Double close");
        RangeLease<Resource>.Ticket third=lease.begin();lease.retire();Resource retired=new Resource();third.publish(retired);check(retired.closes==1,"Close during open");unavailable(lease);
        RangeLease<Resource> failed=new RangeLease<>();RangeLease<Resource>.Ticket ticket=failed.begin();ticket.fail(new IOException("open failed"));failed.begin();
        System.out.println("PASS one active lease, timeout before publication, close late resource, idempotent release, retired generation and failed open");
    }
}
