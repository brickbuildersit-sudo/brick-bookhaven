package org.brick.bookhaven.r13;

import android.app.Activity;
import android.app.ActivityOptions;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;

/** Trusted PackageInstaller result target. Explicit, private and bound to one update session.
 * A system-delivered Activity PendingIntent can return to the freshly installed process.
 * There are no alarms, overlays or attempts to bypass background-launch restrictions. */
public final class UpdateReturnActivity extends Activity {
    private static final String PREF="bookhaven-install-return-v1";
    static final long WINDOW=20L*60*1000;
    static SharedPreferences state(Context c){return c.getSharedPreferences(PREF,Context.MODE_PRIVATE);}
    static void clear(Context c){state(c).edit().clear().apply();}
    static PendingIntent prepare(Context c,int session,int version,String oldAction)throws Exception{
        String nonce=java.util.UUID.randomUUID().toString();
        if(!state(c).edit().putInt("session",session).putInt("version",version).putString("nonce",nonce)
          .putString("action",oldAction).putLong("created",System.currentTimeMillis()).commit())throw new java.io.IOException("UPDATE_RETURN_STATE");
        Intent intent=new Intent(c,UpdateReturnActivity.class).setAction("org.brick.bookhaven.UPDATE_RESULT")
          .setData(Uri.parse("bookhaven-update://result/"+nonce)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_NO_ANIMATION);
        int flags=PendingIntent.FLAG_UPDATE_CURRENT|(Build.VERSION.SDK_INT>=31?PendingIntent.FLAG_MUTABLE:0);
        Bundle options=null;
        if(Build.VERSION.SDK_INT>=35){ActivityOptions o=ActivityOptions.makeBasic();o.setPendingIntentCreatorBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED);options=o.toBundle();}
        return PendingIntent.getActivity(c,session,intent,flags,options);
    }
    @Override public void onCreate(Bundle saved){super.onCreate(saved);handle(getIntent());}
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);handle(intent);}
    private void handle(Intent i){
        SharedPreferences p=state(this);String nonce=p.getString("nonce",null),oldAction=p.getString("action",null);
        int expected=p.getInt("session",-1),target=p.getInt("version",-1);
        long age=System.currentTimeMillis()-p.getLong("created",0);
        try{
            if(!isExpectedResult(i,nonce,expected,target,age))return;
            int status=i.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
            if(status==PackageInstaller.STATUS_PENDING_USER_ACTION){
                Intent confirm=i.getParcelableExtra(Intent.EXTRA_INTENT);
                if(confirm!=null){startActivity(confirm);return;}
                status=PackageInstaller.STATUS_FAILURE;
            }
            if(status==PackageInstaller.STATUS_SUCCESS){
                if(returnToUpdatedApp(target))return;
                status=PackageInstaller.STATUS_FAILURE;
            }
            clear(this);
            notifyOldSession(oldAction,expected,status);
        }catch(Exception e){clear(this);notifyOldSession(oldAction,expected,PackageInstaller.STATUS_FAILURE);}
        finally{finish();overridePendingTransition(0,0);}
    }
    private static boolean isExpectedResult(Intent i,String nonce,int expected,int target,long age){
        return i!=null&&UpdateReturnPolicy.matches(i.getAction(),String.valueOf(i.getData()),
            i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID,-1),nonce,expected,target,age,WINDOW);
    }
    private boolean returnToUpdatedApp(int target)throws Exception{
        PackageInfo installed=getPackageManager().getPackageInfo(getPackageName(),0);
        long code=Build.VERSION.SDK_INT>=28?installed.getLongVersionCode():installed.versionCode;
        if(code!=target)return false;
        clear(this);UpdateFinishedReceiver.cancel(this);
        // The app has been replaced. Open its normal launcher from this system-delivered Activity.
        Intent launch=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(launch);
        Toast.makeText(this,"BookHaven actualizado",Toast.LENGTH_SHORT).show();
        return true;
    }
    private void notifyOldSession(String oldAction,int expected,int status){
        if(oldAction==null)return;
        // Only a still-live same-process controller can consume this terminal
        // result. After package replacement there is no old controller to notify.
        // Queue on main thread as the former broadcast receiver did.
        new Handler(Looper.getMainLooper()).post(()->UpdateCompletionBus.deliver(oldAction,expected,status));
    }
}
