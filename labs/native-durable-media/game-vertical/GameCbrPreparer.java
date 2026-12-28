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
import lab.bookhaven.cbr.CbrPipeReader;
import lab.bookhaven.cbr.CbrService;

/** Actual selected descriptor → isolated parser → verified private stage+pack. */
final class GameCbrPreparer implements CbrPackPreparer {
    private final Context context;
    GameCbrPreparer(Context context){this.context=context.getApplicationContext();}
    @Override public Prepared prepare(FileInputStream selected,CbrPack.Source source,BooleanSupplier cancelled)throws IOException{
        Path root=context.getNoBackupFilesDir().getCanonicalFile().toPath().resolve("cbr-preparation");Files.createDirectories(root);
        Path stage=Files.createTempDirectory(root,"unpublished-");List<CbrPack.StagedPage> pages=new ArrayList<>();
        CountDownLatch ready=new CountDownLatch(1);java.util.concurrent.atomic.AtomicReference<IBinder> binder=new java.util.concurrent.atomic.AtomicReference<>();
        ServiceConnection connection=new ServiceConnection(){
            public void onServiceConnected(ComponentName name,IBinder service){binder.set(service);ready.countDown();}
            public void onServiceDisconnected(ComponentName name){}
            public void onNullBinding(ComponentName name){ready.countDown();}
        };
        boolean bound=context.bindService(new Intent(context,CbrService.class),connection,Context.BIND_AUTO_CREATE);
        if(!bound)throw new IOException("CBR worker unavailable");
        ScheduledExecutorService timer=Executors.newSingleThreadScheduledExecutor();
        try{
            if(!ready.await(10,TimeUnit.SECONDS)||binder.get()==null||cancelled.getAsBoolean())throw new IOException("CBR worker timeout");
            ParcelFileDescriptor[] pipe=ParcelFileDescriptor.createPipe();ParcelFileDescriptor reader=pipe[0];
            try(ParcelFileDescriptor src=ParcelFileDescriptor.dup(selected.getFD());ParcelFileDescriptor sink=pipe[1]){start(binder.get(),src,sink);}
            catch(Exception failure){reader.close();throw failure;}
            long stop=System.nanoTime()+TimeUnit.SECONDS.toNanos(120);
            timer.scheduleWithFixedDelay(()->{
                if(cancelled.getAsBoolean()||System.nanoTime()>stop){try{reader.close();}catch(IOException ignored){}cancel(binder.get());}
            },100,100,TimeUnit.MILLISECONDS);
            try(InputStream in=new ParcelFileDescriptor.AutoCloseInputStream(reader)){
                CbrPipeReader.receive(in,stage.toFile(),(file,name,sha,role)->{
                    if(role==1)pages.add(page(file,name,sha)); // optional metadata currently not exposed by this exact fixture
                    else throw new IOException("Unexpected metadata in synthetic profile");
                },count->{if(cancelled.getAsBoolean()||System.nanoTime()>stop)throw new IOException("CBR preparation cancelled");});
            }
            if(cancelled.getAsBoolean())throw new IOException("CBR preparation retired");
            Path pack=stage.resolve("pages.bhp");CbrPack.Built proof=CbrPack.build(pack,source,pages);
            if(cancelled.getAsBoolean())throw new IOException("CBR preparation retired");
            lab.bookhaven.AndroidCatalog.forceDirectory(stage);lab.bookhaven.AndroidCatalog.forceDirectory(root);
            return new Prepared(pack,proof);
        }catch(InterruptedException interrupted){Thread.currentThread().interrupt();throw new IOException("CBR preparation interrupted",interrupted);}
        catch(Exception failure){throw new IOException("CBR preparation failed",failure);}
        finally{timer.shutdownNow();context.unbindService(connection);}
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
