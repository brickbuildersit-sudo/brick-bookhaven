package org.brick.bookhaven.r13;

import java.io.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BooleanSupplier;

/** Process-wide bound for untrusted provider I/O. A timed-out worker retains
 * its unpublished file until it exits; only an acknowledged result transfers ownership. */
final class ProductPickerAcquisition {
    enum Phase { PICK_COPY_TIMEOUT, PICK_COPY_BUSY, PICK_COPY_DENIED }
    static final class Failure extends IOException {
        final Phase phase;
        Failure(Phase p,Throwable cause){super(p.name(),cause);phase=p;}
    }
    private static ExecutorService worker(String name){return Executors.newSingleThreadExecutor(r->{Thread t=new Thread(r,name);t.setDaemon(true);return t;});}
    private static final ExecutorService copies=worker("BookHaven-provider-copy"),cancellations=worker("BookHaven-provider-close");
    private static final AtomicBoolean copying=new AtomicBoolean(),cancelling=new AtomicBoolean();
    interface Copy {long run(BooleanSupplier current)throws IOException;}
    private static final class Ticket {
        final File file;final CompletableFuture<Long> result=new CompletableFuture<>();
        volatile boolean abandoned;private boolean finished;
        Ticket(File f){file=f;}
        synchronized void done(long size,Throwable error){
            finished=true;
            if(abandoned||error!=null)file.delete();
            copying.set(false);
            if(error==null)result.complete(size);else result.completeExceptionally(error);
        }
        synchronized void abandon(){abandoned=true;if(finished)file.delete();}
    }
    static long run(File file,Copy copy,BooleanSupplier current,Runnable cancel,long timeoutNanos)throws IOException{
        if(cancelling.get()||!copying.compareAndSet(false,true)){file.delete();throw new Failure(Phase.PICK_COPY_BUSY,null);}
        Ticket ticket=new Ticket(file);
        try{copies.execute(()->execute(ticket,copy,current));}
        catch(RejectedExecutionException denied){copying.set(false);file.delete();throw new Failure(Phase.PICK_COPY_DENIED,denied);}
        try{return await(ticket,current,timeoutNanos);}
        catch(IOException|RuntimeException denied){ticket.abandon();requestCancel(cancel);throw denied;}
    }
    private static void execute(Ticket ticket,Copy copy,BooleanSupplier current){
        try{if(ticket.abandoned||!current.getAsBoolean())throw new IOException("Selection retired");ticket.done(copy.run(()->!ticket.abandoned&&current.getAsBoolean()),null);}
        catch(Throwable failure){ticket.done(0,failure);}
    }
    private static long await(Ticket ticket,BooleanSupplier current,long timeoutNanos)throws IOException{
        long deadline=System.nanoTime()+timeoutNanos;
        while(current.getAsBoolean()){
            long remain=deadline-System.nanoTime();
            if(remain<=0)throw new Failure(Phase.PICK_COPY_TIMEOUT,null);
            try{
                long size=ticket.result.get(Math.min(remain,TimeUnit.MILLISECONDS.toNanos(100)),TimeUnit.NANOSECONDS);
                if(!current.getAsBoolean())break;
                return size;
            }catch(TimeoutException waiting){/* poll retirement */}
            catch(InterruptedException interrupted){Thread.currentThread().interrupt();throw new Failure(Phase.PICK_COPY_DENIED,interrupted);}
            catch(ExecutionException denied){throw new Failure(Phase.PICK_COPY_DENIED,denied);}
        }
        throw new Failure(Phase.PICK_COPY_DENIED,null);
    }
    static boolean busy(){return copying.get()||cancelling.get();}
    private static void requestCancel(Runnable cancel){
        if(!cancelling.compareAndSet(false,true))return;
        try{cancellations.execute(()->{try{cancel.run();}finally{cancelling.set(false);}});}
        catch(RejectedExecutionException denied){cancelling.set(false);}
    }
}
