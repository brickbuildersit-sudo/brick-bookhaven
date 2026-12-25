package org.brick.bookhaven.r13;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;

/** Safe fallback for Android versions that block foreground launch after self-replacement.
 * Never starts an Activity from the background. A notification tap opens the real launcher. */
public final class UpdateFinishedReceiver extends BroadcastReceiver {
    private static final String CHANNEL="bookhaven-update-complete";
    private static final int ID=6203;
    private static long version(Context c){try{
        PackageInfo p=c.getPackageManager().getPackageInfo(c.getPackageName(),0);
        return Build.VERSION.SDK_INT>=28?p.getLongVersionCode():p.versionCode;
    }catch(Exception e){return -1;}}
    static void cancel(Context c){NotificationManager n=c.getSystemService(NotificationManager.class);if(n!=null)n.cancel(ID);}
    static void homeOpened(Context c){
        SharedPreferences p=UpdateReturnActivity.state(c);
        int target=p.getInt("version",-1);
        if(target>0&&version(c)>=target){cancel(c);UpdateReturnActivity.clear(c);}
    }
    @Override public void onReceive(Context c,Intent i){
        if(i==null||!Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction()))return;
        SharedPreferences p=UpdateReturnActivity.state(c);int target=p.getInt("version",-1);
        long age=System.currentTimeMillis()-p.getLong("created",0);
        if(target<=0||age<0||age>UpdateReturnActivity.WINDOW||version(c)!=target)return;
        // Only a committed update started in our own controller triggers this.
        NotificationManager n=c.getSystemService(NotificationManager.class);
        if(n==null||!n.areNotificationsEnabled())return;
        if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return;
        n.createNotificationChannel(new NotificationChannel(CHANNEL,"Actualizaciones de BookHaven",NotificationManager.IMPORTANCE_DEFAULT));
        Intent open=new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap=PendingIntent.getActivity(c,ID,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification notify=new Notification.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("BookHaven actualizado").setContentText("Abrir tu sala de lectura").setContentIntent(tap)
            .setAutoCancel(true).setOnlyAlertOnce(true).setCategory(Notification.CATEGORY_STATUS).build();
        try{n.notify(ID,notify);}catch(SecurityException ignored){}
    }
}
