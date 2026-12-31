package org.brick.bookhaven.r13;
import java.io.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
public final class ProductPickerAcquisitionTest {
    private static File temp()throws IOException{return File.createTempFile("bookhaven-test-copy-", ".input");}
    private static void check(boolean value){if(!value)throw new AssertionError("provider acquisition");}
    private static void waitUntil(java.util.function.BooleanSupplier condition)throws Exception{long until=System.nanoTime()+TimeUnit.SECONDS.toNanos(3);while(!condition.getAsBoolean()&&System.nanoTime()<until)Thread.sleep(5);check(condition.getAsBoolean());}
    public static void main(String[] args)throws Exception{
        File late=temp();CountDownLatch release=new CountDownLatch(1),started=new CountDownLatch(1);AtomicBoolean cancelled=new AtomicBoolean();
        try{
            ProductPickerAcquisition.run(late,guard->{started.countDown();try{release.await();}catch(InterruptedException ignored){}try(FileOutputStream out=new FileOutputStream(late)){out.write(1);}return 1;},()->true,()->cancelled.set(true),TimeUnit.MILLISECONDS.toNanos(500));
            throw new AssertionError("expected timeout");
        }catch(ProductPickerAcquisition.Failure expected){check(expected.phase==ProductPickerAcquisition.Phase.PICK_COPY_TIMEOUT);}
        check(started.await(1,TimeUnit.SECONDS));waitUntil(cancelled::get);check(late.exists());
        File overlap=temp();try{ProductPickerAcquisition.run(overlap,guard->1,()->true,()->{},TimeUnit.SECONDS.toNanos(1));throw new AssertionError("busy");}catch(ProductPickerAcquisition.Failure expected){check(expected.phase==ProductPickerAcquisition.Phase.PICK_COPY_BUSY);}
        check(!overlap.exists());release.countDown();waitUntil(()->!late.exists()&&!ProductPickerAcquisition.busy());
        File accepted=temp();long count=ProductPickerAcquisition.run(accepted,guard->{check(guard.getAsBoolean());return 1;},()->true,()->{},TimeUnit.SECONDS.toNanos(2));check(count==1&&accepted.exists());accepted.delete();
        testRevocation();
        System.out.println("PASS ProductPickerAcquisition: timeout, revocation, no overlap, late cleanup, safe next acquisition");
    }
    private static void testRevocation()throws Exception{
        waitUntil(()->!ProductPickerAcquisition.busy());
        File retired=temp();CountDownLatch started=new CountDownLatch(1),release=new CountDownLatch(1);
        AtomicBoolean current=new AtomicBoolean(true),cancelled=new AtomicBoolean();
        FutureTask<Long> request=new FutureTask<>(()->ProductPickerAcquisition.run(retired,guard->{
            started.countDown();try{release.await();}catch(InterruptedException ignored){}
            check(!guard.getAsBoolean());return 1;
        },current::get,()->cancelled.set(true),TimeUnit.SECONDS.toNanos(5)));
        Thread thread=new Thread(request,"revocation-test");thread.setDaemon(true);thread.start();
        try{
            check(started.await(2,TimeUnit.SECONDS));current.set(false);
            try{request.get(2,TimeUnit.SECONDS);throw new AssertionError("expected retirement");}
            catch(ExecutionException e){check(e.getCause() instanceof ProductPickerAcquisition.Failure);check(((ProductPickerAcquisition.Failure)e.getCause()).phase==ProductPickerAcquisition.Phase.PICK_COPY_DENIED);}
            waitUntil(cancelled::get);check(retired.exists());
            File overlap=temp();
            try{ProductPickerAcquisition.run(overlap,guard->1,()->true,()->{},TimeUnit.SECONDS.toNanos(1));throw new AssertionError("expected busy");}
            catch(ProductPickerAcquisition.Failure e){check(e.phase==ProductPickerAcquisition.Phase.PICK_COPY_BUSY);}
            check(!overlap.exists());
        }finally{release.countDown();}
        waitUntil(()->!retired.exists()&&!ProductPickerAcquisition.busy());
        File next=temp();check(ProductPickerAcquisition.run(next,guard->1,()->true,()->{},TimeUnit.SECONDS.toNanos(1))==1);next.delete();
    }
}
