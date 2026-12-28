package lab.bookhaven.logical;

import java.io.*;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.atomic.*;

public final class SourceRangeSessionTest {
    private static void require(boolean ok){if(!ok)throw new AssertionError();}
    private interface Action{void run()throws Exception;}
    private static void denied(Action action)throws Exception{try{action.run();throw new AssertionError("Expected denial");}catch(IOException expected){}}
    public static void main(String[] args)throws Exception{
        Path file=Files.createTempFile("bh-range-capability-",".bin");Files.write(file,new byte[]{0});
        AtomicLong clock=new AtomicLong();AtomicBoolean valid=new AtomicBoolean(true),released=new AtomicBoolean(false);
        UUID nav=UUID.randomUUID(),entry=UUID.randomUUID(),inc=UUID.randomUUID(),media=UUID.randomUUID();
        SourceRangeSession.Owner owner=new SourceRangeSession.Owner(nav,entry,inc,media,1);List<SourceRangeSession.ReadMetrics> metrics=new ArrayList<>();
        try(VerifiedRangeReader reader=new VerifiedRangeReader(FileChannel.open(file,StandardOpenOption.READ),()->released.set(true),"6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d",1,()->false);
            SourceRangeSession session=new SourceRangeSession(owner,reader,o->valid.get(),clock::get,metrics::add)){
            SourceRangeSession.Grant grant=session.issue(owner,0,1);
            denied(()->session.issue(owner,0,1));
            denied(()->session.consume(new SourceRangeSession.Owner(nav,entry,UUID.randomUUID(),media,1),grant.token,0,1));
            denied(()->session.consume(new SourceRangeSession.Owner(nav,entry,inc,media,2),grant.token,0,1));
            denied(()->session.consume(owner,grant.token,1,1));denied(()->session.consume(owner,grant.token,0,1));
            SourceRangeSession.Grant exact=session.issue(owner,0,1);try(InputStream body=session.consume(owner,exact.token,0,1)){require(body.read()==0);}
            require(metrics.size()==1&&metrics.get(0).requested==1&&metrics.get(0).bytes==1&&metrics.get(0).calls==1&&metrics.get(0).authorizationNanos>=0&&metrics.get(0).ioNanos>=0);
            denied(()->session.consume(owner,exact.token,0,1));
            SourceRangeSession.Grant timed=session.issue(owner,0,1);clock.addAndGet(SourceRangeSession.TTL);denied(()->session.consume(owner,timed.token,0,1));
            SourceRangeSession.Grant revoked=session.issue(owner,0,1);try(InputStream body=session.consume(owner,revoked.token,0,1)){valid.set(false);denied(()->body.read());}
            require(metrics.size()==2&&metrics.get(1).bytes==0&&metrics.get(1).calls==1);
            denied(()->session.issue(owner,0,1));valid.set(true);
            denied(()->session.issue(owner,0,1));require(released.get());session.close();
        }finally{Files.deleteIfExists(file);}
        System.out.println("PASS one-use exact range owner/navigation/incarnation/revision, expiry and revocation");
    }
}
