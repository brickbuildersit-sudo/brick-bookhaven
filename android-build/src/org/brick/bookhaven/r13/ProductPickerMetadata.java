package org.brick.bookhaven.r13;

import java.io.IOException;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/** Foreground picker metadata is untrusted provider I/O, not catalog authority. */
final class ProductPickerMetadata implements AutoCloseable {
    enum Phase { PICK_METADATA_TIMEOUT, PICK_METADATA_BUSY, PICK_METADATA_DENIED }
    static final class Failure extends IOException {
        final Phase phase;
        Failure(Phase phase,Throwable cause){super(phase.name(),cause);this.phase=phase;}
    }
    private static ExecutorService worker(String name){return Executors.newSingleThreadExecutor(r->{Thread t=new Thread(r,name);t.setDaemon(true);return t;});}
    private final ExecutorService queries=worker("BookHaven-picker-query"),cancellations=worker("BookHaven-picker-cancel");
    private final AtomicBoolean querying=new AtomicBoolean(),cancelling=new AtomicBoolean();
    private final AtomicReference<Runnable> activeCancel=new AtomicReference<>();
    private volatile boolean closed;
    <T> T read(Callable<T> query,Runnable cancel,long deadlineNanos)throws Failure {
        long remaining=deadlineNanos-System.nanoTime();
        if(remaining<=0)throw new Failure(Phase.PICK_METADATA_TIMEOUT,null);
        if(closed||!querying.compareAndSet(false,true))throw new Failure(Phase.PICK_METADATA_BUSY,null);
        activeCancel.set(cancel);
        if(closed){finished(cancel);throw new Failure(Phase.PICK_METADATA_DENIED,null);}
        Future<T> future;
        try{future=queries.submit(()->{try{if(closed)throw new IOException("Picker retired");return query.call();}finally{finished(cancel);}});}
        catch(RejectedExecutionException denied){finished(cancel);throw new Failure(Phase.PICK_METADATA_DENIED,denied);}
        try{T result=future.get(Math.max(1,deadlineNanos-System.nanoTime()),TimeUnit.NANOSECONDS);if(closed)throw new Failure(Phase.PICK_METADATA_DENIED,null);return result;}
        catch(TimeoutException expired){requestCancel(cancel);throw new Failure(Phase.PICK_METADATA_TIMEOUT,expired);}
        catch(InterruptedException interrupted){Thread.currentThread().interrupt();requestCancel(cancel);throw new Failure(Phase.PICK_METADATA_DENIED,interrupted);}
        catch(ExecutionException denied){throw new Failure(Phase.PICK_METADATA_DENIED,denied);}
    }
    private void finished(Runnable cancel){activeCancel.compareAndSet(cancel,null);querying.set(false);}
    private void requestCancel(Runnable cancel){
        if(cancel==null||!cancelling.compareAndSet(false,true))return;
        try{cancellations.execute(()->{try{cancel.run();}finally{cancelling.set(false);}});}
        catch(RejectedExecutionException denied){cancelling.set(false);}
    }
    public void close(){closed=true;requestCancel(activeCancel.get());queries.shutdownNow();cancellations.shutdown();}
}
