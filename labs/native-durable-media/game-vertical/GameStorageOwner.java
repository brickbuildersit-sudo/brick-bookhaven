package org.brick.bookhaven.r13;

import android.content.res.AssetManager;
import java.nio.file.Path;
import java.util.Set;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.io.FilterInputStream;
import java.io.InputStream;
import java.io.IOException;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import lab.bookhaven.logical.VerticalStoragePort;
import lab.bookhaven.logical.SelectedSourceBroker;
import lab.bookhaven.logical.LogicalRepository.RangeResponse;

/** One document, one owner, one background queue. No arbitrary or legacy bridge. */
final class GameStorageOwner {
    interface Reply {void done(boolean success,Object value);}
    private static final Set<String> OPS=new HashSet<>(Arrays.asList("librarySnapshot","libraryFixture","libraryReleaseFixture","libraryShadow","libraryActivate","libraryImport","libraryResumeImport","libraryPendingImport","libraryStartSelection","libraryPollSelection","libraryCancelSelection","libraryReaderDelta","libraryMove","libraryRead"));
    private final ExecutorService queue=Executors.newSingleThreadExecutor();
    private final Path root;
    private final AssetManager assets;private final VerticalStoragePort.Source source;private final SelectedSourceBroker picker;
    private volatile VerticalStoragePort port;
    private volatile boolean closed;
    private final RangeLease<RangeResponse> ranges=new RangeLease<>();
    private String nonce;
    GameStorageOwner(Path path,AssetManager manager){this(path,manager,null,null);}
    GameStorageOwner(Path path,AssetManager manager,VerticalStoragePort.Source source,SelectedSourceBroker picker){root=path;assets=manager;this.source=source;this.picker=picker;}
    synchronized void bind(String value){if(nonce!=null||closed)throw new IllegalStateException("Bound");nonce=value;}
    synchronized void submit(String op,JSONArray args,Reply reply){
        if(closed||nonce==null||!OPS.contains(op)||!arity(op,args.length())){reply.done(false,"STORAGE_DENIED");return;}
        queue.execute(()->execute(op,args,reply));
    }
    private static boolean arity(String op,int n){
        switch(op){
            case "librarySnapshot":case "libraryStartSelection":return n==0;
            case "libraryFixture":case "libraryReleaseFixture":case "libraryShadow":case "libraryActivate":case "libraryPendingImport":case "libraryPollSelection":case "libraryCancelSelection":return n==1;
            case "libraryImport":case "libraryResumeImport":return n==5;
            case "libraryMove":case "libraryRead":return n==4;
            case "libraryReaderDelta":return n==7;
            default:return false;
        }
    }
    private void execute(String op,JSONArray args,Reply reply){
        try{
            if(closed)return;
            if(port==null)port=source==null?new VerticalStoragePort(root,assets,nonce,"actual-game"):new VerticalStoragePort(root,source,picker==null?null:picker::consume,picker,nonce,"actual-game");
            if(closed){port.revoke();return;}
            Object value=port.invoke(op,args);
            if(!closed)reply.done(true,value);
        }catch(Exception failure){if(!closed){android.util.Log.i("BH_NATIVE_GAME","STORAGE_FAILURE "+failure.getClass().getSimpleName());reply.done(false,"STORAGE_OPERATION_FAILED");}}
    }
    static final class LeasedRange {
        final RangeResponse response;final InputStream body;
        LeasedRange(RangeResponse response,RangeLease<RangeResponse>.Ticket ticket){
            this.response=response;
            body=new FilterInputStream(response.body){
                long remaining=Long.parseLong(response.headers.get("Content-Length"));
                private void consumed(long n){remaining-=n;if(remaining==0)close();}
                @Override public int read()throws IOException{try{if(remaining==0)return -1;int n=super.read();if(n<0)close();else consumed(1);return n;}catch(IOException failure){close();throw failure;}}
                @Override public int read(byte[] b,int off,int len)throws IOException{try{if(len==0)return 0;if(remaining==0)return -1;int n=super.read(b,off,len);if(n<0)close();else consumed(n);return n;}catch(IOException failure){close();throw failure;}}
                @Override public long skip(long n)throws IOException{try{if(remaining==0)return 0;long skipped=super.skip(n);consumed(skipped);return skipped;}catch(IOException failure){close();throw failure;}}
                @Override public void close(){remaining=0;ticket.cancel();}
            };
        }
    }
    private synchronized RangeLease<RangeResponse>.Ticket openRange(String method,String url,boolean frame,String header)throws IOException{
        if(closed||port==null)throw new IOException("Storage unavailable");
        RangeLease<RangeResponse>.Ticket ticket=ranges.begin();
        queue.execute(()->{
            try{if(closed)throw new IOException("Closed");ticket.publish(port.range(method,url,frame,header));}
            catch(Exception failure){ticket.fail(failure);}
        });
        return ticket;
    }
    LeasedRange range(String method,String url,boolean frame,String header)throws IOException{
        RangeLease<RangeResponse>.Ticket ticket=openRange(method,url,frame,header);
        try{RangeResponse response=ticket.await(5,TimeUnit.SECONDS);if(closed)throw new IOException("Closed");return new LeasedRange(response,ticket);}
        catch(Exception failed){ticket.cancel();throw new IOException("Range unavailable",failed);}
    }
    synchronized void close(){
        if(closed)return;closed=true;
        if(picker!=null)picker.close();if(port!=null)port.revoke();
        queue.execute(()->{ranges.retire();if(port!=null)try{port.close();}catch(Exception ignored){}});
        queue.shutdown();
    }
}
