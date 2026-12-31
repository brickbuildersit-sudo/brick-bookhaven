package org.brick.bookhaven.r13;

import java.util.concurrent.CompletableFuture;

/** No Android dependencies; verifies only the Activity result/resume ordering. */
public final class ProductPickerResultGateTest {
    private static void need(boolean condition){if(!condition)throw new AssertionError("Picker gate");}
    public static void main(String[] args)throws Exception{
        ProductPickerResultGate<String> gate=new ProductPickerResultGate<>();
        gate.resume();
        CompletableFuture<String> first=new CompletableFuture<>();gate.begin(first);
        gate.pause();gate.offer(first,"file",null);need(!first.isDone());
        gate.offer(first,"duplicate",null);gate.resume();need("file".equals(first.get()));gate.finish(first);
        CompletableFuture<String> second=new CompletableFuture<>();gate.begin(second);
        gate.offer(first,"stale",null);need(!second.isDone());gate.offer(second,"empty",null);need("empty".equals(second.get()));gate.finish(second);
        CompletableFuture<String> error=new CompletableFuture<>();gate.begin(error);gate.pause();
        gate.offer(error,null,new java.io.IOException("invalid"));need(!error.isDone());gate.resume();need(error.isCompletedExceptionally());gate.finish(error);
        CompletableFuture<String> timed=new CompletableFuture<>();gate.begin(timed);gate.pause();gate.offer(timed,"must retire",null);
        gate.retire("cancelled");gate.resume();need("cancelled".equals(timed.get()));
        try{gate.begin(new CompletableFuture<>());throw new AssertionError("retired gate reused");}catch(IllegalStateException expected){}
        System.out.println("PASS ProductPickerResultGate: before/after resume, exact prompt, duplicate, error, retire");
    }
}
