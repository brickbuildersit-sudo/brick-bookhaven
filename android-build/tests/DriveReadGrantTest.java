package org.brick.bookhaven.r13;

import java.io.*;
import java.nio.file.*;
import java.util.Arrays;
import java.util.concurrent.atomic.*;
import java.util.concurrent.ConcurrentHashMap;

/** Offline JVM synthetic stream contracts, no provider account/network/WebView. */
public final class DriveReadGrantTest {
    interface Action {void run()throws Exception;}
    private static int n;
    static void check(boolean v,String label){if(!v)throw new AssertionError(label);n++;System.out.println("PASS "+label);}
    static void deny(Action fn,String label)throws Exception{
        try{fn.run();throw new AssertionError("Accepted "+label);}catch(IOException expected){check(true,label);}
    }
    public static void main(String[] args)throws Exception{
        byte[] fixture={72,81,1,2,3,4};
        AtomicInteger gen=new AtomicInteger(8);AtomicBoolean destroyed=new AtomicBoolean();AtomicLong clock=new AtomicLong(100);
        Path root=Files.createTempDirectory("bh-stream-fixture");
        try {
            // Exact old temporary-file stream behavior: unlink cannot revoke an existing FD.
            File old=Files.write(root.resolve("old.txt"),fixture).toFile();
            try(InputStream body=new FilterInputStream(new FileInputStream(old)){
                @Override public void close()throws IOException{try{super.close();}finally{old.delete();}}
            }){
                check(body.read()==72,"old first byte");gen.incrementAndGet();
                check(old.delete(),"old temporary name unlinked");
                check(body.read()==81,"REPRO old stream reads after logout and unlink");
            }
            File ready=Files.write(root.resolve("valid.txt"),fixture).toFile();
            DriveReadGrant good=new DriveReadGrant(ready,gen.get(),120000,clock::get);
            ConcurrentHashMap<String,DriveReadGrant> grants=new ConcurrentHashMap<>();grants.put("synthetic",good);
            DriveReadGrant issued=grants.remove("synthetic");check(issued==good&&grants.remove("synthetic")==null,"single-use map consumption");
            try(InputStream body=issued.open(gen::get,destroyed::get)){check(Arrays.equals(body.readAllBytes(),fixture),"all valid bytes");check(body.read()==-1,"EOF idempotent");}
            check(!ready.exists(),"EOF deletes temp file");
            File unlinked=Files.write(root.resolve("unlinked.txt"),fixture).toFile();
            DriveReadGrant pinned=new DriveReadGrant(unlinked,gen.get(),120000,clock::get);
            try(InputStream body=pinned.open(gen::get,destroyed::get)){
                check(unlinked.delete()&&unlinked.length()==0,"path can disappear after open");
                check(pinned.size==fixture.length,"minted content-length remains exact after unlink");
                check(Arrays.equals(body.readAllBytes(),fixture),"open FD valid with same authority");
            }
            File rewritten=Files.write(root.resolve("rewritten.txt"),fixture).toFile();
            DriveReadGrant changed=new DriveReadGrant(rewritten,gen.get(),120000,clock::get);
            try(RandomAccessFile out=new RandomAccessFile(rewritten,"rw")){out.setLength(fixture.length+1);}
            deny(()->changed.open(gen::get,destroyed::get),"size change after mint denied");
            check(!rewritten.exists(),"changed source deleted");
            File stale=Files.write(root.resolve("stale.txt"),fixture).toFile();
            DriveReadGrant staleGrant=new DriveReadGrant(stale,gen.get(),30000,clock::get);gen.incrementAndGet();
            deny(()->staleGrant.open(gen::get,destroyed::get),"stale grant cannot open in new generation");check(!stale.exists(),"stale temp removed");
            File valid=Files.write(root.resolve("active.txt"),fixture).toFile();
            DriveReadGrant active=new DriveReadGrant(valid,gen.get(),120000,clock::get);
            try(InputStream body=active.open(gen::get,destroyed::get)){
                check(body.read()==72,"active first byte");gen.incrementAndGet();byte[] out=new byte[8];Arrays.fill(out,(byte)99);
                deny(()->body.read(out,0,out.length),"generation revoked during body");
                check(Arrays.equals(out,new byte[]{99,99,99,99,99,99,99,99}),"denied body writes no caller bytes");check(!valid.exists(),"revocation deletes temp");
                deny(body::read,"closed body cannot reopen when current returns");
            }
            File expired=Files.write(root.resolve("expired.txt"),fixture).toFile();DriveReadGrant ex=new DriveReadGrant(expired,gen.get(),30000,clock::get);
            try(InputStream body=ex.open(gen::get,destroyed::get)){
                check(body.read()==72,"expiry positive precondition");clock.addAndGet(30000000000L);
                deny(body::read,"exact TTL denies open descriptor");check(!expired.exists(),"expired temporary file removed");
            }
            File big=root.resolve("large.txt").toFile();
            long bigSize=64L*1024*1024+1;
            try(RandomAccessFile out=new RandomAccessFile(big,"rw")){out.setLength(bigSize);}
            DriveReadGrant large=new DriveReadGrant(big,gen.get(),120000,clock::get);
            try(InputStream body=large.open(gen::get,destroyed::get)){
                check(large.size==bigSize,"large source exact size");
                clock.addAndGet(119999999999L);
                check(body.read(new byte[8192])==8192,"120s large positive just before TTL");
                clock.incrementAndGet();
                deny(body::read,"120s large descriptor denies at exact TTL");
                check(!big.exists(),"large expired file removed");
            }
            AtomicBoolean idleAllowed=new AtomicBoolean(true);AtomicInteger idleClosed=new AtomicInteger();
            InputStream idle=RevocableDriveStream.wrap(new ByteArrayInputStream(fixture){
                @Override public void close(){idleClosed.incrementAndGet();}
            },idleAllowed::get,()->{});
            idleAllowed.set(false);
            check(idleClosed.get()==0,"idle descriptor not actively closed on owner generation change");
            deny(idle::read,"idle revoked descriptor denies next observation");
            check(idleClosed.get()==1,"idle descriptor closes on observation");
            idle.close();
            File paused=Files.write(root.resolve("destroyed.txt"),fixture).toFile();DriveReadGrant gone=new DriveReadGrant(paused,gen.get(),120000,clock::get);
            try(InputStream body=gone.open(gen::get,destroyed::get)){destroyed.set(true);deny(()->body.skip(1),"destroyed host denies skip");check(!paused.exists(),"destroyed temporary removed");}
            destroyed.set(false);AtomicBoolean allowed=new AtomicBoolean(true);AtomicInteger closed=new AtomicInteger(),cleanups=new AtomicInteger();
            // Revoke inside underlying read: caller buffer must remain unchanged.
            InputStream inside=new ByteArrayInputStream(fixture){
                @Override public synchronized int read(byte[] b,int off,int len){int got=super.read(b,off,len);allowed.set(false);return got;}
                @Override public void close(){closed.incrementAndGet();}
            };
            InputStream guarded=RevocableDriveStream.wrap(inside,allowed::get,cleanups::incrementAndGet);
            byte[] out=new byte[8];Arrays.fill(out,(byte)88);deny(()->guarded.read(out,2,4),"in-flight I/O revoke");
            check(Arrays.equals(out,new byte[]{88,88,88,88,88,88,88,88}),"in-flight bytes withheld");
            guarded.close();check(closed.get()==1&&cleanups.get()==1,"cleanup idempotent");
            allowed.set(true);deny(guarded::read,"revoked stream cannot resurrect");
            // Exact same byte-buffer path used for partial PDF range response.
            PreviewRange range=new PreviewRange("qa",fixture.length,gen.get(),clock::get);
            AtomicBoolean bound=new AtomicBoolean(true);check(range.current(gen::get,destroyed::get)&&range.reserve(6),"range live budget");
            try(InputStream body=RevocableDriveStream.wrap(new ByteArrayInputStream(fixture),()->bound.get()&&range.current(gen::get,destroyed::get),()->{})){
                check(body.read()==72,"range first byte");bound.set(false);deny(body::read,"range token removed midbody");
            }
            PreviewRange last=new PreviewRange("qa",fixture.length,gen.get(),clock::get);
            clock.addAndGet(120000000000L);check(!last.current(gen::get,destroyed::get)&&!last.reserve(1),"range deadline denies late reserve");
            try(java.util.stream.Stream<Path> paths=Files.list(root)){check(!paths.findAny().isPresent(),"no temporary file residue");}
        } finally {Files.delete(root);}
        System.out.println("G17 DRIVE STREAM PASS checks="+n+" (offline JVM; synthetic files only)");
    }
}
