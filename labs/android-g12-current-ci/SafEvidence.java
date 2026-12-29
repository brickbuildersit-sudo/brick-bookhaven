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
  if(!"content".equals(u.getScheme())||u.getUserInfo()!=null){Log.i("BH_G12_FLOW","saf_authority=scheme_or_userinfo");Log.i("BH_G12_FLOW","saf_result=other_authority");return;}
  String kind=EvidencePolicy.authorityKind(u.getAuthority());
  Log.i("BH_G12_FLOW","saf_authority="+kind);
  if(!EvidencePolicy.safeAuthority(u.getAuthority())){Log.i("BH_G12_FLOW","saf_result=other_authority");return;}
  // Separate diagnostic thread; never block product callback on provider query.
  Thread t=new Thread(()->{
   android.os.CancellationSignal cancel=new android.os.CancellationSignal();
   java.util.Timer timer=new java.util.Timer("g12-saf-timeout",true);
   timer.schedule(new java.util.TimerTask(){public void run(){cancel.cancel();}},2000L);
   try {
    android.content.pm.ProviderInfo p=a.getPackageManager().resolveContentProvider(u.getAuthority(),0);
    boolean sys=p!=null&&p.applicationInfo!=null&&(p.applicationInfo.flags&(android.content.pm.ApplicationInfo.FLAG_SYSTEM|android.content.pm.ApplicationInfo.FLAG_UPDATED_SYSTEM_APP))!=0;
    boolean permitted=p!=null&&u.getAuthority().equals(p.authority)&&EvidencePolicy.expectedProvider(kind,p.packageName,sys,p.grantUriPermissions,p.readPermission)&&a.checkUriPermission(u,android.os.Process.myPid(),android.os.Process.myUid(),android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)==android.content.pm.PackageManager.PERMISSION_GRANTED;
    if(!permitted){Log.i("BH_G12_FLOW","saf_result=provider_unverified");return;}
    Log.i("BH_G12_FLOW","saf_provider=verified_system_"+kind);
    try(Cursor c=a.getContentResolver().query(u,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null,cancel)){
    boolean match=c!=null&&c.moveToFirst()&&EvidencePolicy.expectedName(c.getString(0))&&!c.moveToNext();
    Log.i("BH_G12_FLOW",match?"saf_result=exact_fixture":"saf_result=name_unverified");
    }
   }catch(Exception e){Log.i("BH_G12_FLOW","saf_result=name_unverified");}finally{timer.cancel();}
  },"g12-saf-evidence");t.setDaemon(true);t.start();
 }
}
