package org.brick.bookhaven.r13;

import android.content.res.AssetManager;
import java.nio.file.Path;
import java.util.Set;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import lab.bookhaven.logical.VerticalStoragePort;
import lab.bookhaven.logical.LogicalRepository.RangeResponse;

/** One document, one owner, one background queue. No arbitrary or legacy bridge. */
final class GameStorageOwner {
    interface Reply {void done(boolean success,Object value);}
    private static final Set<String> OPS=new HashSet<>(Arrays.asList("librarySnapshot","libraryFixture","libraryShadow","libraryActivate","libraryImport","libraryResumeImport","libraryReaderDelta","libraryMove","libraryRead"));
    private final ExecutorService queue=Executors.newSingleThreadExecutor();
    private final Path root;
    private final AssetManager assets;
    private volatile VerticalStoragePort port;
    private volatile boolean closed;
    private boolean rangePending;
    private String nonce;
    GameStorageOwner(Path path,AssetManager manager){root=path;assets=manager;}
    synchronized void bind(String value){if(nonce!=null||closed)throw new IllegalStateException("Bound");nonce=value;}
    synchronized void submit(String op,JSONArray args,Reply reply){
        if(closed||nonce==null||!OPS.contains(op)||!arity(op,args.length())){reply.done(false,"STORAGE_DENIED");return;}
        queue.execute(()->execute(op,args,reply));
    }
    private static boolean arity(String op,int n){
        switch(op){
            case "librarySnapshot":return n==0;
            case "libraryFixture":case "libraryShadow":case "libraryActivate":return n==1;
            case "libraryImport":case "libraryResumeImport":return n==5;
            case "libraryMove":case "libraryRead":return n==4;
            case "libraryReaderDelta":return n==7;
            default:return false;
        }
    }
    private void execute(String op,JSONArray args,Reply reply){
        try{
            if(closed)return;
            if(port==null)port=new VerticalStoragePort(root,assets,nonce,"actual-game");
            if(closed){port.revoke();return;}
            Object value=port.invoke(op,args);
            if(!closed)reply.done(true,value);
        }catch(Exception failure){if(!closed){android.util.Log.i("BH_NATIVE_GAME","STORAGE_FAILURE "+failure.getClass().getSimpleName());reply.done(false,"STORAGE_OPERATION_FAILED");}}
    }
    private synchronized Future<RangeResponse> openRange(String method,String url,boolean frame,String header)throws java.io.IOException{
        if(closed||port==null||rangePending)throw new java.io.IOException("Storage unavailable");
        rangePending=true;
        return queue.submit(()->{if(closed)throw new java.io.IOException("Closed");return port.range(method,url,frame,header);});
    }
    RangeResponse range(String method,String url,boolean frame,String header)throws java.io.IOException{
        Future<RangeResponse> future=openRange(method,url,frame,header);
        try{return future.get(5,TimeUnit.SECONDS);}
        catch(Exception failed){future.cancel(true);throw new java.io.IOException("Range unavailable",failed);}
        finally{synchronized(this){rangePending=false;}}
    }
    synchronized void close(){
        if(closed)return;closed=true;
        if(port!=null)port.revoke();
        queue.execute(()->{if(port!=null)try{port.close();}catch(Exception ignored){}});
        queue.shutdown();
    }
}
