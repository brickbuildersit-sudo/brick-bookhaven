package org.brick.bookhaven.r13;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.*;
import android.os.*;
import android.provider.Settings;
import android.text.InputType;
import android.widget.EditText;
import org.json.*;
import java.io.*;
import java.util.concurrent.*;
import java.util.function.Consumer;

/** Native state machine. WebView receives display data, never bearer credentials. */
final class UpdateController {
    private final Activity activity;
    private final Consumer<JSONObject> sink;
    private final UpdateVault vault;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final File file;
    private final String action;
    private volatile boolean closed,cancelled,busy;
    private volatile PrivateUpdateClient.Release candidate;
    private volatile JSONObject snapshot=new JSONObject();
    private volatile boolean linked;
    private long checked;
    private volatile int sessionId=-1;private AlertDialog linkPrompt;
    UpdateController(Activity a,Consumer<JSONObject> s){
        activity=a;sink=s;vault=new UpdateVault(a);file=new File(a.getCacheDir(),"bookhaven-update.apk");
        file.delete();action=a.getPackageName()+".UPDATE_RESULT."+java.util.UUID.randomUUID();
        linked=vault.read()!=null;emit(linked?"idle":"unlinked","",null);
    }
    private int installed(){try{PackageInfo p=activity.getPackageManager().getPackageInfo(activity.getPackageName(),0);return (int)(Build.VERSION.SDK_INT>=28?p.getLongVersionCode():p.versionCode);}catch(Exception e){return Integer.MAX_VALUE;}}
    private String installedName(){try{return activity.getPackageManager().getPackageInfo(activity.getPackageName(),0).versionName;}catch(Exception e){return "";}}
    String status(){return snapshot.toString();}
    private void emit(String state,String message,Long bytes){
        if(closed)return;
        try{
            JSONObject j=new JSONObject().put("state",state).put("message",message).put("installedVersion",installedName()).put("installedCode",installed()).put("linked",linked);
            if(candidate!=null)j.put("release",candidate.display());
            if(bytes!=null)j.put("downloaded",bytes);
            snapshot=j;activity.runOnUiThread(()->{if(!closed)sink.accept(j);});
        }catch(Exception ignored){}
    }
    private void fail(Exception e){
        if(e instanceof PrivateUpdateClient.AuthRequired){vault.clear();linked=false;candidate=null;emit("unlinked","Vuelve a vincular tu acceso privado.",null);}
        else emit("error","No se pudo verificar la actualización. Tu biblioteca permanece intacta. Puedes reintentar.",null);
    }
    void link(){activity.runOnUiThread(()->{
        if(closed||busy||linkPrompt!=null)return;
        EditText field=new EditText(activity);field.setSingleLine(true);
        field.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        field.setTransformationMethod(android.text.method.PasswordTransformationMethod.getInstance());
        field.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(256)});
        if(Build.VERSION.SDK_INT>=26)field.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        AlertDialog prompt=new AlertDialog.Builder(activity).setTitle("Vincular actualizaciones").setMessage("Usa tu clave privada de BookHaven una sola vez. No guardaremos la contraseña.").setView(field)
          .setNegativeButton("Cancelar",(d,w)->field.getText().clear()).setPositiveButton("Vincular",(d,w)->submitLink(field)).create();
        linkPrompt=prompt;prompt.setOnDismissListener(d->{field.getText().clear();if(linkPrompt==prompt)linkPrompt=null;});
        prompt.show();if(prompt.getWindow()!=null)prompt.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
    });}
    private void submitLink(EditText field){
        android.text.Editable value=field.getText();char[] pass=new char[value.length()];value.getChars(0,value.length(),pass,0);value.clear();
        if(closed||busy||pass.length<12||pass.length>256){java.util.Arrays.fill(pass,'\0');if(!closed)emit("unlinked","Introduce una clave de entre 12 y 256 caracteres.",null);return;}
        busy=true;emit("checking","Vinculando acceso…",null);
        worker.execute(()->{OriginalDriveClient login=new OriginalDriveClient();try{login.login(pass);if(closed)return;vault.save(login.enrollUpdateToken());linked=true;}catch(Exception e){emit("unlinked","No se pudo vincular. Verifica tu clave o intenta más tarde.",null);return;}finally{java.util.Arrays.fill(pass,'\0');login.clear();busy=false;}check(true);});
    }
    void check(boolean manual){activity.runOnUiThread(()->{
        if(closed||busy||(!manual&&System.currentTimeMillis()-checked<6*3600000L))return;
        if("ready".equals(snapshot.optString("state"))||"installing".equals(snapshot.optString("state")))return;
        String token=vault.read();if(token==null){linked=false;emit("unlinked","Vincula tu acceso para recibir nuevas versiones.",null);return;}
        busy=true;emit("checking","Buscando actualizaciones…",null);
        worker.execute(()->{try{
            PrivateUpdateClient.Release r=PrivateUpdateClient.latest(token);checked=System.currentTimeMillis();
            candidate=r.code>installed()?r:null;
            if(candidate==null)emit("current","Tienes la última versión.",null);
            else if(!PrivateUpdateClient.PKG.equals(activity.getPackageName()))emit("incompatible","El canal de prueba no instala versiones oficiales.",null);
            else if(r.minSdk>Build.VERSION.SDK_INT)emit("incompatible","Esta versión requiere un Android más reciente.",null);
            else emit("available","Hay una nueva versión de BookHaven.",null);
        }catch(Exception e){fail(e);}finally{busy=false;}});
    });}
    private boolean wifi(){
        ConnectivityManager cm=(ConnectivityManager)activity.getSystemService(Context.CONNECTIVITY_SERVICE);
        Network n=cm==null?null:cm.getActiveNetwork();NetworkCapabilities c=n==null?null:cm.getNetworkCapabilities(n);return c!=null&&!cm.isActiveNetworkMetered()&&c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }
    void download(){activity.runOnUiThread(()->{
        if(closed||busy||candidate==null||candidate.code<=installed()||candidate.minSdk>Build.VERSION.SDK_INT||!PrivateUpdateClient.PKG.equals(activity.getPackageName()))return;
        if(file.getParentFile().getUsableSpace()<candidate.bytes*2+32*1024*1024L){emit("error","No hay espacio suficiente para actualizar.",null);return;}
        if(!wifi())new AlertDialog.Builder(activity).setTitle("Descargar actualización").setMessage("Se podrían usar datos móviles. ¿Continuar?").setNegativeButton("Cancelar",null).setPositiveButton("Continuar",(d,w)->beginDownload(false)).show();
        else beginDownload(true);
    });}
    private void beginDownload(boolean unmeteredOnly){
        final PrivateUpdateClient.Release release=candidate;final String token=vault.read();if(busy||closed||release==null)return;
        busy=true;cancelled=false;file.delete();emit("downloading","Descargando actualización…",0L);
        worker.execute(()->{try{
            PrivateUpdateClient.download(token,release,file,(done,total)->emit("downloading","Descargando actualización…",done),()->closed||cancelled||(unmeteredOnly&&!wifi()));
            PrivateUpdateClient.verifyArchive(activity.getPackageManager(),file,release,installed());emit("ready","Descarga verificada. Puedes instalarla.",release.bytes);
        }catch(Exception e){file.delete();if(cancelled||unmeteredOnly&&!wifi())emit("available","Descarga detenida; puedes reintentar.",null);else fail(e);}finally{busy=false;}});
    }
    void cancel(){cancelled=true;}
    static final int UPDATE_NOTIFICATION_REQUEST=6103;
    void install(){activity.runOnUiThread(this::beginInstall);}
    private void beginInstall(){
        if(closed||busy||candidate==null||!file.isFile()||!"ready".equals(snapshot.optString("state")))return;
        if(requestInstallPermission())return;
        if(requestCompletionNotification())return;
        busy=true;emit("installing","Android verificará la instalación…",candidate.bytes);
        PackageInstaller pi=activity.getPackageManager().getPackageInstaller();final PrivateUpdateClient.Release release=candidate;
        UpdateCompletionBus.register(action,()->sessionId,status->finishInstallResult(release,status));
        worker.execute(()->stageAndCommit(pi,release));
    }
    private boolean requestInstallPermission(){
        if(!activity.getPackageManager().canRequestPackageInstalls()){
            new AlertDialog.Builder(activity).setTitle("Permitir instalación").setMessage("Android necesita tu permiso una vez. Activa «Permitir desde esta fuente» para BookHaven, vuelve y pulsa instalar.").setNegativeButton("Cancelar",null).setPositiveButton("Abrir ajustes",(d,w)->{
                try{activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+activity.getPackageName())));}catch(Exception e){emit("ready","No se pudo abrir el permiso. Revisa los ajustes de Android.",candidate.bytes);}
            }).show();return true;
        }
        return false;
    }
    private boolean requestCompletionNotification(){
        // On modern Android, a self-update can close the app and block its automatic launch.
        // Give the reader the option of a one-tap completion notification; never require it.
        if(Build.VERSION.SDK_INT>=33&&activity.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
            SharedPreferences prefs=activity.getSharedPreferences("bookhaven-update-notification",Context.MODE_PRIVATE);
            if(!prefs.getBoolean("explained",false)){
                new AlertDialog.Builder(activity).setTitle("Volver después de actualizar")
                 .setMessage("Si Android cierra BookHaven al terminar, podemos avisarte para volver con un toque. Este permiso es opcional.")
                 .setNegativeButton("Ahora no",(d,w)->{prefs.edit().putBoolean("explained",true).apply();install();})
                 .setPositiveButton("Permitir aviso",(d,w)->{prefs.edit().putBoolean("explained",true).apply();activity.requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},UPDATE_NOTIFICATION_REQUEST);}).show();
                return true;
            }
        }
        return false;
    }
    private void finishInstallResult(PrivateUpdateClient.Release release,int status){
        // The explicit private Activity already handles STATUS_PENDING_USER_ACTION.
        // This in-process callback receives only terminal results.
        if(closed)return;
        busy=false;unregister();sessionId=-1;
        if(status==PackageInstaller.STATUS_SUCCESS){file.delete();emit("current","Actualización instalada.",null);}
        else emit("ready","Instalación no completada. Puedes reintentar.",release.bytes);
    }
    private void stageAndCommit(PackageInstaller pi,PrivateUpdateClient.Release release){
            try{
                // Revalidate file hash and signature immediately before staging.
                java.security.MessageDigest digest=java.security.MessageDigest.getInstance("SHA-256");
                try(InputStream in=new FileInputStream(file)){byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1)digest.update(buf,0,n);}
                if(file.length()!=release.bytes||!release.hash.equals(PrivateUpdateClient.hex(digest.digest())))throw new IOException("UPDATE_INTEGRITY");
                PrivateUpdateClient.verifyArchive(activity.getPackageManager(),file,release,installed());
                PackageInstaller.SessionParams params=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(PrivateUpdateClient.PKG);params.setSize(release.bytes);
                if(Build.VERSION.SDK_INT>=31)params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
                sessionId=pi.createSession(params);
                try(PackageInstaller.Session session=pi.openSession(sessionId);InputStream in=new FileInputStream(file);OutputStream out=session.openWrite("base.apk",0,release.bytes)){
                    byte[] b=new byte[65536];int n;while((n=in.read(b))!=-1)out.write(b,0,n);session.fsync(out);
                }
                try(PackageInstaller.Session session=pi.openSession(sessionId)){
                    // Deliver the installer result to a manifest-declared Activity that survives process replacement.
                    PendingIntent callback=UpdateReturnActivity.prepare(activity,sessionId,release.code,action);
                    session.commit(callback.getIntentSender());
                }
            }catch(Exception e){UpdateReturnActivity.clear(activity);if(sessionId>=0)try{pi.abandonSession(sessionId);}catch(Exception ignore){}sessionId=-1;busy=false;activity.runOnUiThread(()->{unregister();emit("ready","No se pudo instalar. Puedes reintentar.",release.bytes);});}
    }
    private void unregister(){UpdateCompletionBus.unregister(action);}
    void close(){closed=true;cancelled=true;if(linkPrompt!=null){linkPrompt.dismiss();linkPrompt=null;}unregister();worker.shutdown();}
}
