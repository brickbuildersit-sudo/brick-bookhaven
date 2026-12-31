package org.brick.bookhaven.r13;

import java.util.concurrent.CompletableFuture;

/** A result belongs to one prompt; only release it after the WebView resumes. */
final class ProductPickerResultGate<T> {
    private CompletableFuture<T> current;
    private boolean resumed,retired,offered;
    private T value;
    private Exception failure;
    synchronized void begin(CompletableFuture<T> prompt){
        if(retired||current!=null)throw new IllegalStateException("Picker unavailable");
        current=prompt;
    }
    synchronized void offer(CompletableFuture<T> prompt,T result,Exception error){
        if(retired||current!=prompt||offered||prompt.isDone())return;
        offered=true;value=result;failure=error;release();
    }
    synchronized void pause(){resumed=false;}
    synchronized void resume(){resumed=true;release();}
    private void release(){
        if(!resumed||retired||!offered||current==null)return;
        if(failure!=null)current.completeExceptionally(failure);else current.complete(value);
        value=null;failure=null;
    }
    synchronized void finish(CompletableFuture<T> prompt){
        if(current==prompt){current=null;value=null;failure=null;offered=false;}
    }
    synchronized void retire(T cancelled){
        retired=true;if(current!=null)current.complete(cancelled);
        current=null;value=null;failure=null;offered=false;
    }
}
