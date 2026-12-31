package org.brick.bookhaven.r13;

import java.util.concurrent.*;

public final class ProductPickerMetadataTest {
    private static void need(boolean condition){if(!condition)throw new AssertionError("Picker metadata");}
    private static long deadline(long ms){return System.nanoTime()+TimeUnit.MILLISECONDS.toNanos(ms);}
    public static void main(String[] args)throws Exception{
        try(ProductPickerMetadata metadata=new ProductPickerMetadata()){
            CountDownLatch release=new CountDownLatch(1),cancelled=new CountDownLatch(1),exited=new CountDownLatch(1);
            try{
                try{metadata.read(()->{try{release.await();return "late";}finally{exited.countDown();}},cancelled::countDown,deadline(200));throw new AssertionError("hung provider succeeded");}
                catch(ProductPickerMetadata.Failure f){need(f.phase==ProductPickerMetadata.Phase.PICK_METADATA_TIMEOUT);}
                need(cancelled.await(2,TimeUnit.SECONDS));
                try{metadata.read(()->"unsafe overlap",()->{},deadline(1000));throw new AssertionError("parallel provider admitted");}
                catch(ProductPickerMetadata.Failure f){need(f.phase==ProductPickerMetadata.Phase.PICK_METADATA_BUSY);}
            }finally{release.countDown();}
            need(exited.await(2,TimeUnit.SECONDS));
            String recovered=null;for(int i=0;i<100&&recovered==null;i++){
                try{recovered=metadata.read(()->"fresh",()->{},deadline(1000));}
                catch(ProductPickerMetadata.Failure f){need(f.phase==ProductPickerMetadata.Phase.PICK_METADATA_BUSY);Thread.sleep(10);}
            }
            need("fresh".equals(recovered));
            try{metadata.read(()->{throw new java.io.IOException("private");},()->{},deadline(1000));throw new AssertionError("failed query succeeded");}
            catch(ProductPickerMetadata.Failure f){need(f.phase==ProductPickerMetadata.Phase.PICK_METADATA_DENIED);}
            try{metadata.read(()->"after deadline",()->{},System.nanoTime()-1);throw new AssertionError("expired generation query");}
            catch(ProductPickerMetadata.Failure f){need(f.phase==ProductPickerMetadata.Phase.PICK_METADATA_TIMEOUT);}
        }
        ProductPickerMetadata retiring=new ProductPickerMetadata();
        CountDownLatch entered=new CountDownLatch(1),closeCancelled=new CountDownLatch(1),unblock=new CountDownLatch(1);
        ExecutorService caller=Executors.newSingleThreadExecutor();
        Future<String> pending=caller.submit(()->retiring.read(()->{
            entered.countDown();while(unblock.getCount()>0)try{unblock.await();}catch(InterruptedException ignored){}
            return "discarded";
        },closeCancelled::countDown,deadline(2000)));
        try{
            need(entered.await(1,TimeUnit.SECONDS));retiring.close();need(closeCancelled.await(1,TimeUnit.SECONDS));
            try{retiring.read(()->"retired",()->{},deadline(100));throw new AssertionError("retired query admitted");}
            catch(ProductPickerMetadata.Failure f){need(f.phase==ProductPickerMetadata.Phase.PICK_METADATA_BUSY);}
            unblock.countDown();try{pending.get(1,TimeUnit.SECONDS);throw new AssertionError("retired late result accepted");}catch(ExecutionException denied){need(denied.getCause() instanceof ProductPickerMetadata.Failure);}
        }finally{unblock.countDown();caller.shutdownNow();retiring.close();}
        System.out.println("PASS ProductPickerMetadata: hung provider deadline, cancellation, no overlap, safe retry and denied error");
    }
}
