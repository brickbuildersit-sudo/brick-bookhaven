package org.brick.bookhaven.r13;

import android.content.res.AssetManager;
import java.nio.file.Path;
import java.util.Set;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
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
    private static final Set<String> OPS=new HashSet<>(Arrays.asList("librarySnapshot","libraryFixture","libraryReleaseFixture","libraryShadow","libraryActivate","libraryImport","libraryResumeImport","libraryPendingImport","libraryStartSelection","libraryPollSelection","libraryCancelSelection","libraryReaderDeltaProjection","libraryReaderDelta","libraryMove","libraryRead","libraryTranscriptRead","libraryTranscriptCommit","libraryLegacyBegin","libraryLegacyChunk","libraryLegacyFinish"));
    private final ExecutorService queue=Executors.newSingleThreadExecutor();
    private final Path root;private final lab.bookhaven.logical.CbrPackPreparer cbrPreparer;
    private final AssetManager assets;private final VerticalStoragePort.Source source;private final SelectedSourceBroker picker;
    private volatile VerticalStoragePort port;
    private volatile boolean closed;
    private final RangeLease<RangeResponse> ranges=new RangeLease<>();
    private String nonce;
    GameStorageOwner(Path path,AssetManager manager){this(path,manager,null,null);}
    GameStorageOwner(Path path,AssetManager manager,VerticalStoragePort.Source source,SelectedSourceBroker picker){this(path,manager,source,picker,null);}
    GameStorageOwner(Path path,AssetManager manager,VerticalStoragePort.Source source,SelectedSourceBroker picker,lab.bookhaven.logical.CbrPackPreparer preparer){root=path;assets=manager;this.source=source;this.picker=picker;cbrPreparer=preparer;}
    synchronized void bind(String value){if(nonce!=null||closed)throw new IllegalStateException("Bound");nonce=value;}
    synchronized void submit(String op,JSONArray args,Reply reply){
        if(closed||nonce==null||!OPS.contains(op)||!arity(op,args.length())){reply.done(false,"STORAGE_DENIED");return;}
        queue.execute(()->execute(op,args,reply));
    }
    private static boolean arity(String op,int n){
        switch(op){
            case "librarySnapshot":case "libraryStartSelection":return n==0;
            case "libraryLegacyBegin":case "libraryLegacyChunk":return n==3;
            case "libraryLegacyFinish":return n==1;
            case "libraryFixture":case "libraryReleaseFixture":case "libraryShadow":case "libraryActivate":case "libraryPendingImport":case "libraryPollSelection":case "libraryCancelSelection":return n==1;
            case "libraryImport":case "libraryResumeImport":return n==5;
            case "libraryMove":case "libraryRead":return n==4;
            case "libraryReaderDeltaProjection":return n==7;
            case "libraryReaderDelta":return n==7;
            case "libraryTranscriptRead":return n==6;
            case "libraryTranscriptCommit":return n==8;
            default:return false;
        }
    }
    private void execute(String op,JSONArray args,Reply reply){
        try{
            if(closed)return;
            if(port==null)port=source==null?new VerticalStoragePort(root,assets,nonce,"actual-game"):new VerticalStoragePort(root,source,picker==null?null:picker::consume,picker,nonce,"actual-game",cbrPreparer);
            if(closed){port.revoke();return;}
            Object value=port.invoke(op,args);
            if(!closed)reply.done(true,value);
        }catch(Exception failure){if(!closed){android.util.Log.i("BH_NATIVE_GAME","STORAGE_FAILURE "+failure.getClass().getSimpleName());reply.done(false,storageFailure(failure));}}
    }
    private static String storageFailure(Throwable failure){
        for(int n=0;failure!=null&&n<8;failure=failure.getCause(),n++){
            if(failure instanceof android.database.sqlite.SQLiteFullException)return "STORAGE_QUOTA";
            if(failure instanceof android.system.ErrnoException&&((android.system.ErrnoException)failure).errno==android.system.OsConstants.ENOSPC)return "STORAGE_QUOTA";
        }
        return "STORAGE_OPERATION_FAILED";
    }
    static final class LeasedRange {
        final RangeResponse response;final InputStream body;
        LeasedRange(RangeResponse response,RangeLease<RangeResponse>.Ticket ticket){
            this.response=response;
            body=new BoundedRangeInput(response.body,Long.parseLong(response.headers.get("Content-Length")),ticket::cancel);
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
