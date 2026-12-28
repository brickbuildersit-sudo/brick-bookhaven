package lab.bookhaven.cbr;

import android.app.Activity;
import android.content.*;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.*;
import android.system.Os;
import android.system.OsConstants;
import android.widget.TextView;
import android.util.Log;
import java.io.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import org.json.*;

/** Standalone synthetic verifier for the actual isolated process. Not a product import UI. */
public class CbrActivity extends Activity {
    private TextView status;
    private IBinder worker;
    private ServiceConnection connection;
    private volatile boolean cancellation;
    private volatile ParcelFileDescriptor activeRead;
    private static final String TAG="BH_CBRFD";
    @Override public void onCreate(Bundle state){
        super.onCreate(state);status=new TextView(this);setContentView(status);
        String fixture=getIntent().getStringExtra("fixture"),mode=getIntent().getStringExtra("mode");
        if(fixture==null||!fixture.matches("[a-zA-Z0-9_-]{1,40}")){report("BLOCKED fixture");return;}
        if(mode==null)mode="normal";
        final String command=mode;
        connection=new ServiceConnection(){
            public void onServiceConnected(ComponentName name,IBinder binder){worker=binder;new Thread(()->verify(fixture,command),"CBR-host-verifier").start();}
            public void onServiceDisconnected(ComponentName name){Log.i(TAG,"worker disconnected");}
        };
        if(!bindService(new Intent(this,CbrService.class),connection,BIND_AUTO_CREATE))report("BLOCKED bind");
    }
    private void verify(String fixture,String mode){
        File stage=null;
        try {
            JSONObject specs=new JSONObject(readText(getAssets().open("fixtures.json")));
            JSONObject spec=specs.getJSONObject(fixture);
            File source=prepareSource(fixture,spec);
            File root=new File(getFilesDir(),"spools");if(!root.exists()&&!root.mkdir())throw new IOException("root");
            File finalDir=new File(root,fixture);if(finalDir.exists()){verifyCommitted(finalDir,spec);report("PASS cold "+fixture+afterVerified(source,finalDir,spec,mode));return;}
            stage=Files.createTempDirectory(root.toPath(),"stage-").toFile();
            final File spool=stage;
            ParcelFileDescriptor[] pipe=ParcelFileDescriptor.createPipe();activeRead=pipe[0];
            JSONArray rows=new JSONArray();
            try(ParcelFileDescriptor src=ParcelFileDescriptor.open(source,ParcelFileDescriptor.MODE_READ_ONLY);ParcelFileDescriptor write=pipe[1]){
                invokeStart(src,write);
            }
            try(InputStream raw=new ParcelFileDescriptor.AutoCloseInputStream(pipe[0])){
                CbrPipeReader.receive(raw,spool,(file,name,sha,role)->{
                    JSONObject expected=spec.getJSONObject("entries").getJSONObject(name);
                    if(!sha.equals(expected.getString("sha")))throw new IOException("hash");
                    if(role==1)verifyImage(file,expected);
                    rows.put(new JSONObject().put("name",name).put("sha",sha).put("role",role).put("file",file.getName()));
                },count->{if(mode.equals("cancel")&&count==1){cancellation=true;cancelWorker();throw new IOException("cancelled");}});
            }finally{activeRead=null;}
            if(rows.length()!=spec.getJSONObject("entries").length()||!hash(source).equals(spec.getString("sha")))throw new IOException("source or rows");
            JSONObject index=new JSONObject().put("sourceSha",spec.getString("sha")).put("rows",rows);
            try(FileOutputStream out=new FileOutputStream(new File(stage,"index.json"))){out.write(index.toString().getBytes("UTF-8"));out.getFD().sync();}
            syncDir(stage);Files.move(stage.toPath(),finalDir.toPath(),StandardCopyOption.ATOMIC_MOVE);syncDir(root);
            verifyCommitted(finalDir,spec);report("PASS normal "+fixture+" rows="+rows.length()+afterVerified(source,finalDir,spec,mode));
        }catch(Exception e){
            if(cancellation)report("PASS cancelled "+fixture+" unpublished="+(stage!=null&&!new File(stage,"index.json").exists()));
            else if(mode.equals("reject")&&e instanceof EOFException&&stage!=null&&!new File(stage,"index.json").exists())report("PASS rejected "+fixture+" "+e.getClass().getSimpleName());
            else report("FAIL "+fixture+" "+e.getClass().getSimpleName()+" "+e.getMessage());
        }finally{if(connection!=null){runOnUiThread(()->{try{unbindService(connection);}catch(Exception ignored){}connection=null;});}}
    }
    protected String afterVerified(File source,File spool,JSONObject spec,String mode)throws Exception{return "";}
    private void invokeStart(ParcelFileDescriptor src,ParcelFileDescriptor sink)throws Exception{
        Parcel data=Parcel.obtain(),reply=Parcel.obtain();
        try{data.writeInterfaceToken(CbrService.DESCRIPTOR);src.writeToParcel(data,0);sink.writeToParcel(data,0);
            if(!worker.transact(CbrService.START,data,reply,0))throw new IOException("start");reply.readException();int uid=reply.readInt(),pid=reply.readInt();if(uid==android.os.Process.myUid()||pid==android.os.Process.myPid())throw new SecurityException("worker not isolated");Log.i(TAG,"isolated uid="+uid+" pid="+pid);
        }finally{data.recycle();reply.recycle();}
    }
    private void cancelWorker(){Parcel data=Parcel.obtain(),reply=Parcel.obtain();try{data.writeInterfaceToken(CbrService.DESCRIPTOR);worker.transact(CbrService.CANCEL,data,reply,0);}catch(Exception ignored){}finally{data.recycle();reply.recycle();}}
    private File prepareSource(String fixture,JSONObject spec)throws Exception{
        File dir=new File(getFilesDir(),"sources");if(!dir.exists()&&!dir.mkdir())throw new IOException("source dir");
        File file=new File(dir,fixture+".cbr");
        if(!file.exists()){
            File tmp=File.createTempFile("source-", ".tmp",dir);
            try(InputStream in=getAssets().open(fixture+".cbr");FileOutputStream out=new FileOutputStream(tmp)){byte[] b=new byte[65536];for(int n;(n=in.read(b))!=-1;)out.write(b,0,n);out.getFD().sync();}
            if(!hash(tmp).equals(spec.getString("sha")))throw new IOException("source fixture");
            Files.move(tmp.toPath(),file.toPath(),StandardCopyOption.ATOMIC_MOVE);syncDir(dir);
        }
        if(file.length()!=spec.getLong("size")||!hash(file).equals(spec.getString("sha")))throw new IOException("source changed");
        return file;
    }
    private void verifyCommitted(File dir,JSONObject spec)throws Exception{
        JSONObject index=new JSONObject(readText(new FileInputStream(new File(dir,"index.json"))));
        if(!index.getString("sourceSha").equals(spec.getString("sha")))throw new IOException("index source");
        JSONArray rows=index.getJSONArray("rows");Set<String> names=new HashSet<>();
        if(rows.length()!=spec.getJSONObject("entries").length())throw new IOException("index count");
        for(int i=0;i<rows.length();i++){
            JSONObject row=rows.getJSONObject(i);String name=row.getString("name"),file=row.getString("file");
            if(!names.add(name)||!file.equals(String.format(Locale.ROOT,"entry-%04d.bin",i+1)))throw new IOException("index key");
            File entry=new File(dir,file);JSONObject expected=spec.getJSONObject("entries").getJSONObject(name);
            if(!hash(entry).equals(expected.getString("sha"))||!row.getString("sha").equals(expected.getString("sha")))throw new IOException("index hash");
            if(row.getInt("role")==1)verifyImage(entry,expected);
        }
    }
    private static void verifyImage(File file,JSONObject expected)throws Exception{
        BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;
        BitmapFactory.decodeFile(file.getPath(),opts);
        if(opts.outWidth!=expected.getInt("width")||opts.outHeight!=expected.getInt("height")||(long)opts.outWidth*opts.outHeight>40000000)throw new IOException("dimensions");
        Bitmap img=BitmapFactory.decodeFile(file.getPath());
        if(img==null)throw new IOException("decode");
        try{JSONArray rgb=expected.getJSONArray("pixel");int p=img.getPixel(0,0);if((p>>16&255)!=rgb.getInt(0)||(p>>8&255)!=rgb.getInt(1)||(p&255)!=rgb.getInt(2))throw new IOException("pixel");}finally{img.recycle();}
    }
    private static String hash(File file)throws Exception{
        MessageDigest digest=MessageDigest.getInstance("SHA-256");try(InputStream in=new FileInputStream(file)){byte[] b=new byte[65536];for(int n;(n=in.read(b))!=-1;)digest.update(b,0,n);}return CbrPipeReader.hex(digest.digest());
    }
    private static String readText(InputStream in)throws IOException{
        try(InputStream stream=in;ByteArrayOutputStream output=new ByteArrayOutputStream()){byte[] b=new byte[4096];for(int n;(n=stream.read(b))!=-1;){if(output.size()+n>2*1024*1024)throw new IOException("metadata cap");output.write(b,0,n);}return output.toString("UTF-8");}
    }
    private static void syncDir(File dir)throws Exception{FileDescriptor fd=Os.open(dir.getPath(),OsConstants.O_RDONLY|OsConstants.O_NOFOLLOW,0);try{if(!OsConstants.S_ISDIR(Os.fstat(fd).st_mode))throw new IOException("not directory");Os.fsync(fd);}finally{Os.close(fd);}}
    private void report(String value){Log.i(TAG,value);runOnUiThread(()->status.setText(value));}
    @Override public void onDestroy(){if(activeRead!=null)try{activeRead.close();}catch(Exception ignored){}super.onDestroy();}
}
