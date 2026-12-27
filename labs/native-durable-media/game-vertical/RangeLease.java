package org.brick.bookhaven.r13;

import java.io.IOException;
import java.util.concurrent.*;

/** Single bounded request/stream ownership. A late result is closed, never orphaned. */
final class RangeLease<T extends AutoCloseable> {
    final class Ticket {
        final CompletableFuture<T> result=new CompletableFuture<>();
        T resource;boolean cancelled,settled;
        T await(long timeout,TimeUnit unit)throws InterruptedException,ExecutionException,TimeoutException{return result.get(timeout,unit);}
        void publish(T value){RangeLease.this.publish(this,value);}
        void fail(Throwable failure){RangeLease.this.fail(this,failure);}
        void cancel(){RangeLease.this.cancel(this);}
    }
    private Ticket active;
    private boolean retired;
    synchronized Ticket begin()throws IOException{
        if(retired||active!=null)throw new IOException("Range lease unavailable");
        active=new Ticket();return active;
    }
    private void publish(Ticket ticket,T resource){
        boolean discard;
        synchronized(this){
            discard=ticket!=active||retired||ticket.cancelled;
            if(!discard){ticket.resource=resource;ticket.settled=true;ticket.result.complete(resource);return;}
        }
        closeQuietly(resource);
        synchronized(this){ticket.settled=true;if(active==ticket)active=null;ticket.result.completeExceptionally(new IOException("Range retired"));}
    }
    private synchronized void fail(Ticket ticket,Throwable error){
        ticket.settled=true;if(active==ticket)active=null;ticket.result.completeExceptionally(error);
    }
    private void cancel(Ticket ticket){
        T resource;
        synchronized(this){
            if(ticket!=active||ticket.cancelled)return;
            ticket.cancelled=true;resource=ticket.resource;
            ticket.result.completeExceptionally(new IOException("Range retired"));
            // Hold the reservation until an unpublished worker settles.
        }
        if(resource!=null)closeQuietly(resource);
        synchronized(this){if(ticket.settled&&active==ticket)active=null;}
    }
    void retire(){Ticket ticket;synchronized(this){retired=true;ticket=active;}if(ticket!=null)cancel(ticket);}
    private static void closeQuietly(AutoCloseable value){if(value!=null)try{value.close();}catch(Exception ignored){}}
}
