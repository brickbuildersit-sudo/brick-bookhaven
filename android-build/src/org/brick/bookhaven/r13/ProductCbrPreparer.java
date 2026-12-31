package org.brick.bookhaven.r13;
import android.content.*;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.*;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.BooleanSupplier;
import lab.bookhaven.logical.CbrPack;
import lab.bookhaven.logical.CbrPackPreparer;
import lab.bookhaven.logical.ProductOriginalPolicy;
import lab.bookhaven.cbr.CbrPipeReader;
import lab.bookhaven.cbr.CbrService;

/** Actual selected descriptor → isolated parser → verified private stage+pack. */
final class ProductCbrPreparer implements CbrPackPreparer {
    enum Phase { CBR_WORKER, CBR_DECODE, CBR_PACK, CBR_CAPACITY }
    static final class Failure extends IOException {
        final Phase phase;
        Failure(Phase phase,Throwable cause){super(phase.name(),cause);this.phase=phase;}
    }
    private final Context context;
    ProductCbrPreparer(Context context){this.context=context.getApplicationContext();}
    @Override public Prepared prepare(FileInputStream selected,CbrPack.Source source,BooleanSupplier cancelled)throws IOException{
        Path root=context.getNoBackupFilesDir().getCanonicalFile().toPath().resolve("product-cbr-preparation");Files.createDirectories(root);
        Path stage=Files.createTempDirectory(root,"unpublished-");List<CbrPack.StagedPage> pages=new ArrayList<>();Map<String,String> comicInfo=new LinkedHashMap<>();boolean published=false;
        CountDownLatch ready=new CountDownLatch(1);java.util.concurrent.atomic.AtomicReference<IBinder> binder=new java.util.concurrent.atomic.AtomicReference<>();
        ServiceConnection connection=new ServiceConnection(){
            public void onServiceConnected(ComponentName name,IBinder service){binder.set(service);ready.countDown();}
            public void onServiceDisconnected(ComponentName name){}
            public void onNullBinding(ComponentName name){ready.countDown();}
        };
        boolean bound=context.bindService(new Intent(context,CbrService.class),connection,Context.BIND_AUTO_CREATE);
        if(!bound){deleteStage(stage,null);throw new Failure(Phase.CBR_WORKER,null);}
        ScheduledExecutorService timer=Executors.newSingleThreadScheduledExecutor();
        Phase phase=Phase.CBR_WORKER;
        try{
            if(!ready.await(10,TimeUnit.SECONDS)||binder.get()==null||cancelled.getAsBoolean())throw new IOException("CBR worker timeout");
            phase=Phase.CBR_DECODE;receivePages(selected,stage,pages,comicInfo,binder.get(),timer,cancelled);
            phase=Phase.CBR_PACK;Prepared result=buildPack(stage,root,source,pages,comicInfo,cancelled);published=true;return result;
        }catch(InterruptedException interrupted){Thread.currentThread().interrupt();throw new Failure(phase,interrupted);}
        catch(Failure failure){throw failure;}
        catch(Exception failure){throw new Failure(phase,failure);}
        finally{timer.shutdownNow();context.unbindService(connection);if(!published)deleteStage(stage,null);}
    }
    private static void receivePages(FileInputStream selected,Path stage,List<CbrPack.StagedPage> pages,Map<String,String> comicInfo,IBinder worker,ScheduledExecutorService timer,BooleanSupplier retired)throws Exception{
        ParcelFileDescriptor[] pipe=ParcelFileDescriptor.createPipe();ParcelFileDescriptor reader=pipe[0];
        try(ParcelFileDescriptor src=ParcelFileDescriptor.dup(selected.getFD());ParcelFileDescriptor sink=pipe[1]){start(worker,src,sink);}
        catch(Exception failure){reader.close();throw failure;}
        long stop=System.nanoTime()+TimeUnit.SECONDS.toNanos(120);BooleanSupplier cancelled=()->retired.getAsBoolean()||System.nanoTime()>stop;
        timer.scheduleWithFixedDelay(()->{if(cancelled.getAsBoolean()){try{reader.close();}catch(IOException ignored){}cancel(worker);}},100,100,TimeUnit.MILLISECONDS);
        try(InputStream in=new ParcelFileDescriptor.AutoCloseInputStream(reader)){
            CbrPipeReader.receive(in,stage.toFile(),(file,name,sha,role)->{
                if(role==1)pages.add(page(file,name,sha));else if(role==2)comicInfo.putAll(readComicInfo(file,sha));else throw new IOException("Unknown CBR record role");
            },count->{if(cancelled.getAsBoolean())throw new IOException("CBR preparation cancelled");});
        }
        if(cancelled.getAsBoolean())throw new IOException("CBR preparation retired");
    }
    static Map<String,String> readComicInfo(File file,String sha)throws IOException{
        Path path=file.toPath();long size=Files.size(path);
        if(!Files.isRegularFile(path,LinkOption.NOFOLLOW_LINKS)||size<1||size>65536)throw new IOException("ComicInfo stage bound");
        byte[] bytes=new byte[(int)size];
        try{
            try(DataInputStream in=new DataInputStream(Files.newInputStream(path,LinkOption.NOFOLLOW_LINKS))){in.readFully(bytes);if(in.read()!=-1)throw new IOException("ComicInfo stage changed");}
            return ProductOriginalPolicy.comicInfo(bytes,sha);
        }finally{Files.delete(path);}
    }
    private static Prepared buildPack(Path stage,Path root,CbrPack.Source source,List<CbrPack.StagedPage> pages,Map<String,String> comicInfo,BooleanSupplier cancelled)throws IOException{
        if(cancelled.getAsBoolean())throw new IOException("CBR preparation retired");sortPages(pages);long bytes=0;for(CbrPack.StagedPage page:pages)bytes+=page.page.size;
        requirePackSpace(stage,bytes);
        Path pack=stage.resolve("pages.bhp");CbrPack.Built proof=CbrPack.build(pack,source,pages);
        if(cancelled.getAsBoolean())throw new IOException("CBR preparation retired");lab.bookhaven.AndroidCatalog.forceDirectory(stage);lab.bookhaven.AndroidCatalog.forceDirectory(root);deleteStage(stage,pack);return new Prepared(pack,proof,comicInfo);
    }
    /** Android's Files.getFileStore can require inaccessible mount-table reads.
     * Use the same checked available-byte probe as the native catalog vault. */
    static void requirePackSpace(Path stage,long bytes)throws IOException{
        try{
            long available=lab.bookhaven.AndroidCatalog.availableSpace(stage);
            if(bytes<1||available<2L*1024*1024||bytes>available-2L*1024*1024)throw new IOException("CBR pack space");
        }catch(IOException|RuntimeException denied){throw new Failure(Phase.CBR_CAPACITY,denied);}
    }
    private static void sortPages(List<CbrPack.StagedPage> pages){
        android.icu.text.RuleBasedCollator order=(android.icu.text.RuleBasedCollator)android.icu.text.Collator.getInstance(Locale.ENGLISH);
        order.setNumericCollation(true);order.setStrength(android.icu.text.Collator.PRIMARY);pages.sort((a,b)->order.compare(a.page.name,b.page.name));
    }
    static void deleteStage(Path stage,Path keep)throws IOException{
        try(DirectoryStream<Path> children=Files.newDirectoryStream(stage)){
            for(Path child:children){if(!child.equals(keep)){if(!Files.isRegularFile(child,LinkOption.NOFOLLOW_LINKS))throw new IOException("Unexpected CBR stage entry");Files.deleteIfExists(child);}}
        }
        if(keep==null)Files.deleteIfExists(stage);
    }
    private static CbrPack.StagedPage page(File file,String name,String sha)throws IOException{
        BitmapFactory.Options bounds=new BitmapFactory.Options();bounds.inJustDecodeBounds=true;BitmapFactory.decodeFile(file.getPath(),bounds);
        if(bounds.outWidth<1||bounds.outHeight<1||(long)bounds.outWidth*bounds.outHeight>40_000_000||!Arrays.asList("image/png","image/jpeg","image/webp").contains(bounds.outMimeType))throw new IOException("CBR decoded bounds");
        Bitmap decoded=BitmapFactory.decodeFile(file.getPath());if(decoded==null)throw new IOException("CBR decoded image");
        try{if(decoded.getWidth()!=bounds.outWidth||decoded.getHeight()!=bounds.outHeight)throw new IOException("CBR dimensions");}
        finally{decoded.recycle();}
        return new CbrPack.StagedPage(file.toPath(),name,bounds.outMimeType,bounds.outWidth,bounds.outHeight,(int)file.length(),sha);
    }
    private static void start(IBinder worker,ParcelFileDescriptor source,ParcelFileDescriptor sink)throws Exception{
        Parcel args=Parcel.obtain(),reply=Parcel.obtain();
        try{args.writeInterfaceToken(CbrService.DESCRIPTOR);source.writeToParcel(args,0);sink.writeToParcel(args,0);
            if(!worker.transact(CbrService.START,args,reply,0))throw new IOException("CBR binder");reply.readException();
            if(reply.readInt()==android.os.Process.myUid()||reply.readInt()==android.os.Process.myPid())throw new IOException("CBR isolation");
        }finally{args.recycle();reply.recycle();}
    }
    private static void cancel(IBinder worker){
        if(worker==null)return;Parcel args=Parcel.obtain(),reply=Parcel.obtain();
        try{args.writeInterfaceToken(CbrService.DESCRIPTOR);worker.transact(CbrService.CANCEL,args,reply,0);}catch(Exception ignored){}finally{args.recycle();reply.recycle();}
    }
}
