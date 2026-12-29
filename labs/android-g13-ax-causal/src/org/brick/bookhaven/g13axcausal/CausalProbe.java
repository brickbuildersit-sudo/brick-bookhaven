package org.brick.bookhaven.g13axcausal;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.WebView;
import org.json.JSONObject;
import org.json.JSONArray;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/** Diagnostic only. Strict state observations + independent action/DOM witness. */
@SuppressWarnings("deprecation")
public final class CausalProbe extends Instrumentation {
    private static final String PKG="org.brick.bookhaven.g13axcausal";
    private static final int LIMIT=4096;
    private UiAutomation ui;private CausalActivity activity;
    private JSONObject report=new JSONObject();
    @Override public void onCreate(Bundle args){super.onCreate(args);start();}
    private static void require(boolean ok,String reason){if(!ok)throw new IllegalStateException(reason);}
    private static String txt(CharSequence s){return s==null?"":s.toString().trim();}
    private static boolean action(AccessibilityNodeInfo n,int id){for(AccessibilityNodeInfo.AccessibilityAction a:n.getActionList())if(a.getId()==id)return true;return false;}
    private static boolean named(AccessibilityNodeInfo n,String name){return name.equals(txt(n.getText()))||name.equals(txt(n.getContentDescription()));}
    private static String role(AccessibilityNodeInfo n){String s=txt(n.getClassName());return s.matches("android\\.(widget\\.(CheckBox|Button|Switch|ToggleButton|TextView)|view\\.View)")?s:"OTHER";}
    private static String stateDescription(AccessibilityNodeInfo n){
        if(Build.VERSION.SDK_INT<30)return "UNAVAILABLE";
        String s=txt(n.getStateDescription()).toLowerCase(java.util.Locale.ROOT);
        switch(s){case "":return "ABSENT";case "on":return "ON";case "off":return "OFF";case "checked":return "CHECKED";case "not checked":case "unchecked":return "NOT_CHECKED";default:return "OTHER";}
    }
    private static JSONObject state(AccessibilityNodeInfo n)throws Exception{
        Rect r=new Rect();n.getBoundsInScreen(r);
        return new JSONObject().put("role",role(n)).put("checkable",n.isCheckable()).put("checkedRaw",n.isChecked())
            .put("stateDescription",stateDescription(n)).put("visible",n.isVisibleToUser()).put("enabled",n.isEnabled()).put("clickable",n.isClickable())
            .put("focusAction",action(n,AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS)).put("clickAction",action(n,AccessibilityNodeInfo.ACTION_CLICK))
            .put("axFocused",n.isAccessibilityFocused()).put("bounds",new JSONArray().put(r.left).put(r.top).put(r.right).put(r.bottom));
    }
    private static final class Found {
        final AccessibilityNodeInfo copy;final JSONObject raw;final JSONObject copied;
        Found(AccessibilityNodeInfo n)throws Exception{raw=state(n);copy=AccessibilityNodeInfo.obtain(n);copied=state(copy);}
        void release(){copy.recycle();}
    }
    private static void collect(AccessibilityNodeInfo n,String name,String expectedRole,int depth,int[] count,List<Found> found,Set<String> roles)throws Exception{
        require(++count[0]<=LIMIT&&depth<=80,"AX_NODE_LIMIT");
        if(!PKG.equals(txt(n.getPackageName())))return;
        if(n.isVisibleToUser()&&named(n,name)){
            count[1]++;roles.add(role(n));
            if(expectedRole.equals(role(n)))found.add(new Found(n));
        }
        for(int i=0;i<n.getChildCount();i++){
            AccessibilityNodeInfo child=n.getChild(i);
            if(child!=null)try{collect(child,name,expectedRole,depth+1,count,found,roles);}finally{child.recycle();}
        }
    }
    private Found unique(String name,String expectedRole,JSONObject row,String key)throws Exception{
        long end=SystemClock.elapsedRealtime()+8000;
        while(SystemClock.elapsedRealtime()<end){
            AccessibilityNodeInfo root=ui.getRootInActiveWindow();List<Found> hits=new ArrayList<>();Set<String> roles=new LinkedHashSet<>();int[] count={0,0};
            if(root!=null)try{
                require(PKG.equals(txt(root.getPackageName())),"FOREGROUND_NOT_CAUSAL_PACKAGE");
                collect(root,name,expectedRole,0,count,hits,roles);
                row.put(key+"NamedCount",count[1]).put(key+"ObservedRoles",new JSONArray(roles));
                require(hits.size()<=1,"DUPLICATE_EXPECTED_ROLE");
                if(hits.size()==1){Found f=hits.remove(0);return f;}
            }finally{root.recycle();for(Found f:hits)f.release();}
            SystemClock.sleep(150);
        }
        throw new IllegalStateException("EXPECTED_AX_ROLE_NOT_FOUND");
    }
    private JSONObject snapshot(String name,String role,JSONObject row,String key)throws Exception{
        Found f=unique(name,role,row,key);
        try{return new JSONObject().put("direct",f.raw).put("copy",f.copied).put("copyMatches",f.raw.toString().equals(f.copied.toString()));}
        finally{f.release();}
    }
    private boolean fixtureState(String id)throws Exception{
        AtomicReference<String> result=new AtomicReference<>();CountDownLatch latch=new CountDownLatch(1);
        runOnMainSync(()->{
            if("native".equals(id)){result.set(String.valueOf(activity.nativeChecked()));latch.countDown();}
            else activity.readWebChecked(id,v->{result.set(v);latch.countDown();});
        });
        require(latch.await(5,TimeUnit.SECONDS),"FIXTURE_READ_TIMEOUT");
        String s=result.get();require("true".equals(s)||"false".equals(s),"FIXTURE_READ_INVALID");return "true".equals(s);
    }
    private boolean waitFixture(String id,boolean expected)throws Exception{
        long stop=SystemClock.elapsedRealtime()+5000;
        while(SystemClock.elapsedRealtime()<stop){if(fixtureState(id)==expected)return true;SystemClock.sleep(120);}
        return false;
    }
    private boolean focus(String name,String role,JSONObject row)throws Exception{
        Found f=unique(name,role,row,"focusTarget");
        try{
            if(!f.copy.isAccessibilityFocused()){
                if(!action(f.copy,AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS))return false;
                if(!f.copy.performAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS))return false;
            }
        }finally{f.release();}
        long stop=SystemClock.elapsedRealtime()+3000;
        while(SystemClock.elapsedRealtime()<stop){
            Found fresh=unique(name,role,row,"focused");
            try{if(fresh.copy.isAccessibilityFocused())return true;}finally{fresh.release();}
            SystemClock.sleep(120);
        }
        return false;
    }
    private boolean click(String name,String role,JSONObject row,String key)throws Exception{
        Found f=unique(name,role,row,key+"Target");
        try{
            return f.copy.isEnabled()&&f.copy.isClickable()&&action(f.copy,AccessibilityNodeInfo.ACTION_CLICK)
                &&f.copy.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        }finally{f.release();}
    }
    private static boolean mapped(JSONObject sample,boolean expected)throws Exception{
        JSONObject raw=sample.getJSONObject("direct"),copy=sample.getJSONObject("copy");
        return sample.getBoolean("copyMatches")&&raw.getBoolean("checkable")&&copy.getBoolean("checkable")
            &&raw.getBoolean("checkedRaw")==expected&&copy.getBoolean("checkedRaw")==expected;
    }
    private JSONObject settledState(String name,String role,JSONObject row,String key,boolean expected)throws Exception{
        long stop=SystemClock.elapsedRealtime()+3000;int polls=0;JSONObject observed;
        do{
            observed=snapshot(name,role,row,key);polls++;
            if(polls==1)row.put(key+"Immediate",observed);
            if(mapped(observed,expected))break;
            SystemClock.sleep(150);
        }while(SystemClock.elapsedRealtime()<stop);
        row.put(key+"Polls",polls).put(key+"Settled",mapped(observed,expected));
        return observed;
    }
    private JSONObject control(String id,String name)throws Exception{
        JSONObject row=new JSONObject().put("id",id).put("name",name).put("result","FAIL");
        String role="android.widget.CheckBox";
        try{
            boolean initial=fixtureState(id);row.put("fixtureInitial",initial);
            JSONObject before=settledState(name,role,row,"initial",false);row.put("initial",before);
            // Causal diagnostic continues action proof even if native state is
            // absent. Never count actions/DOM as a successful AX state oracle.
            row.put("focusVerified",focus(name,role,row));
            boolean first=click(name,role,row,"first");row.put("firstActionAccepted",first);
            boolean on=first&&waitFixture(id,true);row.put("fixtureAfterFirst",fixtureState(id));row.put("fixtureFirstTransition",on);
            JSONObject afterFirst=settledState(name,role,row,"afterFirst",true);row.put("afterFirst",afterFirst);
            boolean second=on&&click(name,role,row,"second");row.put("secondActionAccepted",second);
            boolean off=second&&waitFixture(id,false);row.put("fixtureAfterSecond",fixtureState(id));row.put("fixtureSecondTransition",off);
            JSONObject afterSecond=settledState(name,role,row,"afterSecond",false);row.put("afterSecond",afterSecond);
            boolean states=mapped(before,false)&&mapped(afterFirst,true)&&mapped(afterSecond,false);
            boolean dom=!initial&&first&&on&&second&&off;
            row.put("nativeStateRoundTrip",states).put("fixtureRoundTrip",dom);
            row.put("result",states&&dom&&row.getBoolean("focusVerified")?"PASS_AX":"DIAGNOSTIC_STATE_OR_ACTION_FAIL");
        }catch(Exception e){row.put("reason",safeReason(e)).put("result","FAIL_DIAGNOSTIC");}
        return row;
    }
    private JSONObject negative()throws Exception{
        JSONObject row=new JSONObject().put("id","negative").put("result","FAIL");
        try{
            JSONObject sample=snapshot("QA Web noncheckable button","android.widget.Button",row,"initial");
            row.put("initial",sample);
            boolean okay=sample.getBoolean("copyMatches")&&!sample.getJSONObject("direct").getBoolean("checkable")&&!sample.getJSONObject("copy").getBoolean("checkable");
            row.put("result",okay?"PASS_EXPECTED_NEGATIVE":"FAIL_EXPECTED_NEGATIVE");
        }catch(Exception e){row.put("reason",safeReason(e));}
        return row;
    }
    private static String safeReason(Exception e){String s=txt(e.getMessage());return s.matches("[A-Z_]{1,80}")?s:e.getClass().getSimpleName();}
    private String prop(String name)throws Exception{
        try(ParcelFileDescriptor.AutoCloseInputStream in=new ParcelFileDescriptor.AutoCloseInputStream(ui.executeShellCommand("getprop "+name));
            ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] b=new byte[128];int n;
            while((n=in.read(b))!=-1){out.write(b,0,n);require(out.size()<512,"PROPERTY_CAP");}
            return out.toString("UTF-8").trim();
        }
    }
    @Override public void onStart(){
        super.onStart();Bundle result=new Bundle();int exit=Activity.RESULT_CANCELED;
        try{
            require(Build.VERSION.SDK_INT==35&&"user".equals(Build.TYPE),"DEVICE_PROFILE_REFUSED");
            ui=getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES);
            require("1".equals(prop("ro.kernel.qemu"))&&"0".equals(prop("ro.debuggable")),"NON_DISPOSABLE_PROFILE_REFUSED");
            Intent intent=new Intent(getTargetContext(),CausalActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity=(CausalActivity)startActivitySync(intent);
            long stop=SystemClock.elapsedRealtime()+15000;
            while(!activity.ready()&&SystemClock.elapsedRealtime()<stop)SystemClock.sleep(100);
            require(activity.ready(),"WEBVIEW_NOT_READY");
            PackageInfo p=WebView.getCurrentWebViewPackage();
            require(p!=null&&p.packageName.matches("com\\.(google\\.android|android)\\.webview")&&p.versionName.matches("[0-9.]{3,40}"),"WEBVIEW_PROVIDER_REFUSED");
            report.put("scope","isolated synthetic causal diagnostic only").put("api",35).put("provider",p.packageName).put("providerVersion",p.versionName);
            report.put("fontScale",activity.getResources().getConfiguration().fontScale).put("density",activity.getResources().getDisplayMetrics().densityDpi);
            JSONArray rows=new JSONArray();report.put("rows",rows);
            rows.put(control("native","QA Native checkbox"));
            rows.put(control("plain","QA Web plain checkbox"));
            rows.put(control("styled","QA Web styled checkbox"));
            rows.put(control("hidden-ref","QA Web hidden label checkbox"));
            rows.put(control("full","QA Web full theme checkbox"));
            rows.put(negative());
            boolean complete="PASS_AX".equals(rows.getJSONObject(0).getString("result"))
                &&"PASS_EXPECTED_NEGATIVE".equals(rows.getJSONObject(5).getString("result"));
            for(int i=1;i<=4;i++)complete&=!"FAIL_DIAGNOSTIC".equals(rows.getJSONObject(i).getString("result"));
            PackageInfo end=WebView.getCurrentWebViewPackage();
            require(end!=null&&p.packageName.equals(end.packageName)&&p.versionName.equals(end.versionName),"WEBVIEW_PROVIDER_CHANGED");
            report.put("providerStable",true).put("diagnosticComplete",complete).put("gate","NOT_RUN");
            if(complete)exit=Activity.RESULT_OK;
        }catch(Exception e){try{report.put("error",safeReason(e)).put("diagnosticComplete",false).put("gate","NOT_RUN");}catch(Exception ignored){}}
        finally{
            result.putString("reportJson",report.toString());finish(exit,result);
        }
    }
}
