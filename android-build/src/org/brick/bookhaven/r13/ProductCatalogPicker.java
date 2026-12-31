package org.brick.bookhaven.r13;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.CancellationSignal;
import android.provider.OpenableColumns;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.BooleanSupplier;
import org.json.*;

/** Native SAF selection: the renderer receives only selection IDs and labels. A file is
 * acquired on the serial catalog worker, bounded and copied only on demand. */
final class ProductCatalogPicker {
    static final int REQUEST=6003;
    private final Activity activity;private final ProductNativeAdmission admission;private final ProductCoverAdmission covers;private final BooleanSupplier current;
    private volatile boolean closed;private volatile CompletableFuture<List<Uri>> prompt;
    private final ProductPickerResultGate<List<Uri>> resultGate=new ProductPickerResultGate<>();
    private final ProductPickerMetadata metadata=new ProductPickerMetadata();
    private final Map<UUID,Selected> selected=new LinkedHashMap<>();private long generation,coverGeneration;
    private static final class Selected {final Uri uri;final String name,format;Selected(Uri u,String n,String f){uri=u;name=n;format=f;}}
    ProductCatalogPicker(Activity a,ProductNativeAdmission admission,ProductCoverAdmission covers,BooleanSupplier current){activity=a;this.admission=admission;this.covers=covers;this.current=current;}
    private boolean live(){return !closed&&current.getAsBoolean();}
    private void require()throws IOException{if(!live())throw new IOException("Local selection retired");}
    private String filename(Uri uri,long deadline)throws IOException{
        CancellationSignal signal=new CancellationSignal();
        return metadata.read(()->queryFilename(uri,signal),signal::cancel,deadline);
    }
    private String queryFilename(Uri uri,CancellationSignal signal)throws IOException{
        try(Cursor c=activity.getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null,signal)){
            if(c==null||!c.moveToFirst())throw new IOException("File name unavailable");String n=c.getString(0);
            if(n==null||n.trim().isEmpty()||n.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>200||n.matches(".*[\\p{Cc}\\p{Cf}].*"))throw new IOException("File label invalid");return n;
        }
    }
    private static String format(String n)throws IOException{int dot=n.lastIndexOf('.');String f=dot<0?"":n.substring(dot+1).toLowerCase(Locale.ROOT);if(OriginalDriveClient.capFor(f)<1)throw new IOException("File format unsupported");return f;}
    private List<Uri> choose(Intent intent)throws Exception{
        require();CompletableFuture<List<Uri>> waiting=new CompletableFuture<>();resultGate.begin(waiting);prompt=waiting;
        activity.runOnUiThread(()->{if(!live()||prompt!=waiting){waiting.complete(Collections.emptyList());return;}try{activity.startActivityForResult(intent,REQUEST);}catch(RuntimeException failure){resultGate.offer(waiting,null,failure);}});
        try{return waiting.get(120,TimeUnit.SECONDS);}catch(TimeoutException expired){revoke();throw expired;}finally{if(prompt==waiting)prompt=null;resultGate.finish(waiting);}
    }
    Object pick()throws Exception{
        require();selected.clear();admission.discardOrigin("saf");long next=++generation;List<Uri> uris=choose(BookDocumentPicker.create(true));
        require();long deadline=System.nanoTime()+TimeUnit.SECONDS.toNanos(20);
        JSONArray result=new JSONArray();Map<UUID,Selected> verified=new LinkedHashMap<>();
        for(Uri uri:uris){String name=filename(uri,deadline),kind=format(name);require();UUID id=UUID.randomUUID();verified.put(id,new Selected(uri,name,kind));result.put(new JSONObject().put("selection",id.toString()).put("name",name));}
        require();selected.putAll(verified);
        return new JSONObject().put("generation",next).put("files",result);
    }
    void result(int result,Intent data){CompletableFuture<List<Uri>> waiting=prompt;if(waiting==null)return;List<Uri> list=new ArrayList<>();
        if(live()&&result==Activity.RESULT_OK&&data!=null){if(data.getClipData()!=null){int n=data.getClipData().getItemCount();if(n>16){resultGate.offer(waiting,null,new IOException("Selection limit"));return;}for(int i=0;i<n;i++)list.add(data.getClipData().getItemAt(i).getUri());}else if(data.getData()!=null)list.add(data.getData());}
        if(list.stream().anyMatch(u->u==null||!"content".equals(u.getScheme())))resultGate.offer(waiting,null,new IOException("Invalid picker source"));else resultGate.offer(waiting,Collections.unmodifiableList(list),null);
    }
    Object stage(UUID id,long owner)throws Exception{
        require();if(owner!=generation)throw new IOException("Selection generation");Selected item=selected.remove(id);if(item==null)throw new IOException("Selection receipt denied");
        Acquired acquired=copy(item,owner);File file=acquired.file;boolean issued=false;
        try{
            long size=acquired.size;String metadata=new JSONObject().put("sourceName",item.name).toString();
            UUID receipt=admission.issue("saf",owner,file,item.name,item.format,size,Collections.emptyList(),Collections.emptyList(),metadata,()->live()&&generation==owner);issued=true;
            return new JSONObject().put("receipt",receipt.toString()).put("generation",owner);
        }finally{if(!issued)file.delete();}
    }
    Object pickCover(long revision,UUID entry,UUID incarnation,String role)throws Exception{
        require();if(!ProductCoverAdmission.validRole(role))throw new IOException("Cover role");long owner=++coverGeneration;
        Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/jpeg","image/png","image/webp"});
        List<Uri> uris=choose(intent);require();if(uris.isEmpty())return new JSONObject().put("cancelled",true);if(uris.size()!=1)throw new IOException("Cover selection");
        File raw=acquire(uris.get(0),"bookhaven-cover-",".input",5*1024*1024L,()->live()&&coverGeneration==owner).file,normalized=null;boolean issued=false;
        try{normalized=File.createTempFile("bookhaven-cover-",".jpg",activity.getCacheDir());String color=ProductCoverNormalizer.normalize(raw,normalized);require();UUID receipt=covers.issue(revision,entry,incarnation,role,owner,normalized,color);issued=true;return new JSONObject().put("receipt",receipt.toString()).put("generation",owner);}finally{raw.delete();if(!issued&&normalized!=null)normalized.delete();}
    }
    private static final class Acquired {final File file;final long size;Acquired(File f,long n){file=f;size=n;}}
    private Acquired copy(Selected item,long owner)throws IOException{
        return acquire(item.uri,"bookhaven-catalog-saf-","."+item.format,Math.min(OriginalDriveClient.capFor(item.format),activity.getCacheDir().getUsableSpace()/2),()->live()&&generation==owner);
    }
    private Acquired acquire(Uri uri,String prefix,String suffix,long cap,BooleanSupplier guard)throws IOException{
        File file=File.createTempFile(prefix,suffix,activity.getCacheDir());CancellationSignal signal=new CancellationSignal();
        java.util.concurrent.atomic.AtomicReference<InputStream> active=new java.util.concurrent.atomic.AtomicReference<>();
        long size=ProductPickerAcquisition.run(file,current->copyBounded(uri,file,cap,current,signal,active),guard,()->cancelCopy(signal,active),TimeUnit.SECONDS.toNanos(40));
        return new Acquired(file,size);
    }
    private static void cancelCopy(CancellationSignal signal,java.util.concurrent.atomic.AtomicReference<InputStream> active){
        try{signal.cancel();}finally{InputStream in=active.get();if(in!=null)try{in.close();}catch(IOException ignored){}}
    }
    private long copyBounded(Uri uri,File file,long cap,BooleanSupplier guard,CancellationSignal signal,java.util.concurrent.atomic.AtomicReference<InputStream> active)throws IOException{
        long total=0;byte[] buf=new byte[65536];
        if(!guard.getAsBoolean())throw new IOException("Selection retired");
        try(android.content.res.AssetFileDescriptor afd=activity.getContentResolver().openAssetFileDescriptor(uri,"r",signal)){
            if(afd==null)throw new IOException("Picker source inaccessible");
            if(!guard.getAsBoolean())throw new IOException("Selection retired");
            try(InputStream in=afd.createInputStream();FileOutputStream out=new FileOutputStream(file)){
                active.set(in);
                for(;;){if(!guard.getAsBoolean())throw new IOException("Selection retired");int k=in.read(buf);if(!guard.getAsBoolean())throw new IOException("Selection retired");if(k<0)break;if(k==0||k>cap-total)throw new IOException("Source size or space limit");out.write(buf,0,k);total+=k;}out.getFD().sync();
            }finally{active.set(null);}
        }if(total<1)throw new IOException("Empty source");return total;
    }
    void pause(){resultGate.pause();}
    void resume(){resultGate.resume();}
    void revoke(){closed=true;resultGate.retire(Collections.emptyList());metadata.close();}
}
