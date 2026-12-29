package org.brick.bookhaven.r13;
import android.app.Activity;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Log;
/** Observes an actual result, never authorizes/changes/persists it or reads content. */
final class SafEvidence {
 static void record(Activity a,Uri[] selected){
  if(!EvidencePolicy.packageAllowed(a.getPackageName()))return;
  if(selected==null||selected.length!=1||selected[0]==null){Log.i("BH_G12_FLOW","saf_result=none_or_multiple");return;}
  Uri u=selected[0];
  if(!"content".equals(u.getScheme())||u.getUserInfo()!=null||!EvidencePolicy.safeAuthority(u.getAuthority())){Log.i("BH_G12_FLOW","saf_result=other_authority");return;}
  // Separate diagnostic thread; never block product callback on provider query.
  Thread t=new Thread(()->{
   android.os.CancellationSignal cancel=new android.os.CancellationSignal();
   java.util.Timer timer=new java.util.Timer("g12-saf-timeout",true);
   timer.schedule(new java.util.TimerTask(){public void run(){cancel.cancel();}},2000L);
   try(Cursor c=a.getContentResolver().query(u,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null,cancel)){
    boolean match=c!=null&&c.moveToFirst()&&EvidencePolicy.expectedName(c.getString(0))&&!c.moveToNext();
    Log.i("BH_G12_FLOW",match?"saf_result=exact_fixture":"saf_result=name_unverified");
   }catch(Exception e){Log.i("BH_G12_FLOW","saf_result=name_unverified");}finally{timer.cancel();}
  },"g12-saf-evidence");t.setDaemon(true);t.start();
 }
}
