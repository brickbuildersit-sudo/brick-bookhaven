package lab.bookhaven.logical;

import android.app.Service;
import android.content.Intent;
import android.os.IBinder;
import android.os.Process;
import java.nio.file.Path;
import org.json.JSONObject;

/** Manifest stages each nonexported subclass into a distinct Android process. */
public abstract class MultiwriterService extends Service {
    protected abstract String role();
    private boolean busy;
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public synchronized int onStartCommand(Intent intent,int flags,int startId){
        if(busy||intent==null)return START_NOT_STICKY;busy=true;int round=intent.getIntExtra("round",-1);long expected=intent.getLongExtra("revision",-1);
        new Thread(()->{
            try{
                MultiwriterProtocol.require(round>=1&&round<=4&&expected==round+1,"Invalid synthetic round");Path root=MultiwriterProtocol.root(this);
                JSONObject result=MultiwriterProtocol.work(root,round,role(),expected);synchronized(this){busy=false;}MultiwriterProtocol.write(MultiwriterProtocol.round(root,round).resolve("result-"+role()),result);
                android.util.Log.i("BH_MULTIWRITER","WRITER_"+role()+" ROUND_"+round+" PID_"+Process.myPid()+" "+result.getString("initial"));
            }catch(Exception failure){synchronized(this){busy=false;}android.util.Log.e("BH_MULTIWRITER","WRITER_FAILURE "+role()+" "+failure.getClass().getSimpleName());}
            finally{stopSelf(startId);}
        },"synthetic-writer-"+role()).start();return START_NOT_STICKY;
    }
    public static final class WriterA extends MultiwriterService {protected String role(){return "A";}}
    public static final class WriterB extends MultiwriterService {protected String role(){return "B";}}
}
