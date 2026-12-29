package lab.bookhaven.cbr;

import android.app.Service;
import android.content.Intent;
import android.os.Binder;
import android.os.IBinder;
import android.os.Parcel;
import android.os.ParcelFileDescriptor;
import android.os.Process;
import android.util.Log;
import android.os.RemoteException;
import java.util.concurrent.atomic.AtomicBoolean;

/** One-shot isolated worker. Only two FDs cross Binder; no names, paths or bytes. */
public final class CbrService extends Service {
    public static final String DESCRIPTOR="lab.bookhaven.cbr.FdReader";
    public static final int START=IBinder.FIRST_CALL_TRANSACTION, CANCEL=START+1;
    private final AtomicBoolean used=new AtomicBoolean();
    private volatile boolean running;
    private static native int parse(int source,int sink);
    static { System.loadLibrary("cbrfd"); }
    private final Binder binder=new Binder(){
        @Override protected boolean onTransact(int code, Parcel data, Parcel reply, int flags) throws RemoteException {
            if(code==INTERFACE_TRANSACTION){reply.writeString(DESCRIPTOR);return true;}
            if(code!=START&&code!=CANCEL)return super.onTransact(code,data,reply,flags);
            data.enforceInterface(DESCRIPTOR);
            int caller=Binder.getCallingUid();
            if(caller!=getApplicationInfo().uid)throw new SecurityException("caller");
            if(code==CANCEL){
                if(data.dataAvail()!=0)throw new SecurityException("trailing data");
                reply.writeNoException();
                if(running)Process.killProcess(Process.myPid());
                return true;
            }
            if(!used.compareAndSet(false,true))throw new SecurityException("one shot");
            ParcelFileDescriptor source=null,sink=null;
            try {
                source=ParcelFileDescriptor.CREATOR.createFromParcel(data);
                sink=ParcelFileDescriptor.CREATOR.createFromParcel(data);
                if(data.dataAvail()!=0)throw new SecurityException("trailing data");
                final ParcelFileDescriptor in=source,out=sink;
                running=true;
                new Thread(()->read(in,out),"CBR-isolated-parser").start();
                source=null;sink=null;
                reply.writeNoException();reply.writeInt(Process.myUid());reply.writeInt(Process.myPid());
                return true;
            }finally{close(source);close(sink);}
        }
    };
    private void read(ParcelFileDescriptor input,ParcelFileDescriptor output){
        int fd=-1,sink=-1;
        try{
            fd=input.detachFd();sink=output.detachFd();
            int ownedFd=fd,ownedSink=sink;fd=sink=-1;
            int result=parse(ownedFd,ownedSink);
            Log.i("BH_CBRFD_WORKER","native result="+result+" uid="+Process.myUid()+" pid="+Process.myPid());
        }finally{
            if(fd>=0)close(ParcelFileDescriptor.adoptFd(fd));
            if(sink>=0)close(ParcelFileDescriptor.adoptFd(sink));
            close(input);close(output);running=false;stopSelf();
        }
    }
    private static void close(ParcelFileDescriptor fd){if(fd!=null)try{fd.close();}catch(Exception ignored){}}
    @Override public IBinder onBind(Intent intent){return binder;}
    @Override public void onDestroy(){if(running)Process.killProcess(Process.myPid());super.onDestroy();}
}
