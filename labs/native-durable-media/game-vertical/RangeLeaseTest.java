package org.brick.bookhaven.r13;

import java.io.IOException;
import java.io.InputStream;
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
    private static final class Probe extends InputStream {
        int remaining=3,closed;
        public int read()throws IOException{if(closed!=0)throw new IOException("closed");return remaining-->0?7:-1;}
        public int available()throws IOException{if(closed!=0)throw new IOException("closed");return Math.max(0,remaining);}
        public void close(){closed++;}
    }
    static void bounded()throws Exception{
        Probe raw=new Probe();BoundedRangeInput in=new BoundedRangeInput(raw,2,raw::close);
        check(in.available()==2,"Unbounded available");byte[] b=new byte[4];check(in.read(b,0,4)==2,"Exceeded declared range");
        check(raw.closed==1&&in.available()==0&&in.read()==-1&&in.skip(1)==0,"Closed EOF availability");in.close();check(raw.closed==1,"Repeated close");
        Probe revoked=new Probe();BoundedRangeInput other=new BoundedRangeInput(revoked,2,revoked::close);revoked.close();
        try{other.available();throw new AssertionError("Revocation concealed");}catch(IOException expected){}
        try{other.read();throw new AssertionError("Revoked read");}catch(IOException expected){}
    }
    private static void webViewTransport()throws Exception{
        Probe raw=new Probe();
        WebViewRangeInput window=WebViewRangeInput.from("bytes 49-50/200",new BoundedRangeInput(raw,2,raw::close));
        check(window.available()==200&&window.skip(17)==17&&window.skip(32)==32,"Virtual seek");
        check(raw.remaining==3&&window.available()==2,"No unauthorized prefix read");
        byte[] data=new byte[4];check(window.read(data,0,4)==2&&raw.remaining==1&&window.read()==-1&&raw.closed==1,"Exact range body");
        Probe prefix=new Probe();WebViewRangeInput denied=WebViewRangeInput.from("bytes 1-2/3",new BoundedRangeInput(prefix,2,prefix::close));
        try{denied.read();throw new AssertionError("Prefix access");}catch(IOException expected){}
        check(prefix.remaining==3&&prefix.closed==1,"Prefix failure closes");
        Probe skip=new Probe();WebViewRangeInput invalid=WebViewRangeInput.from("bytes 1-2/3",new BoundedRangeInput(skip,2,skip::close));
        try{invalid.skip(2);throw new AssertionError("Excess seek");}catch(IOException expected){}
        check(skip.remaining==3&&skip.closed==1,"Excess seek closes");
        Probe zero=new Probe();WebViewRangeInput start=WebViewRangeInput.from("bytes 0-1/3",new BoundedRangeInput(zero,2,zero::close));
        check(start.read()==7&&start.read()==7&&start.read()==-1&&zero.closed==1,"Zero range");
    }
    public static void main(String[] args)throws Exception{
        RangeLease<Resource> lease=new RangeLease<>();RangeLease<Resource>.Ticket first=lease.begin();unavailable(lease);
        try{first.await(1,TimeUnit.MILLISECONDS);throw new AssertionError("Expected timeout");}catch(TimeoutException expected){}
        first.cancel();unavailable(lease);Resource late=new Resource();Thread worker=new Thread(()->first.publish(late));worker.start();worker.join();check(late.closes==1,"Late result orphaned");
        RangeLease<Resource>.Ticket second=lease.begin();Resource open=new Resource();second.publish(open);check(second.await(1,TimeUnit.SECONDS)==open,"Handoff");unavailable(lease);
        second.cancel();second.cancel();check(open.closes==1,"Double close");
        RangeLease<Resource>.Ticket third=lease.begin();lease.retire();Resource retired=new Resource();third.publish(retired);check(retired.closes==1,"Close during open");unavailable(lease);
        RangeLease<Resource> failed=new RangeLease<>();RangeLease<Resource>.Ticket ticket=failed.begin();ticket.fail(new IOException("open failed"));failed.begin();
        bounded();webViewTransport();
        System.out.println("PASS bounded EOF availability and active revocation; one active lease, timeout before publication, close late resource, idempotent release, retired generation and failed open");
    }
}
