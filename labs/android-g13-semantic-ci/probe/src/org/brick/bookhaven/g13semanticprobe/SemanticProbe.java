package org.brick.bookhaven.g13semanticprobe;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.res.Resources;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Test-only, zero-permission, self-targeted instrumentation.
 * Works only on disposable API35 Google Play user emulator; does not install
 * or enable an accessibility service or issue coordinate taps or CDP commands.
 */
@SuppressWarnings("deprecation")
public final class SemanticProbe extends Instrumentation {
    private static final String LAB="org.brick.bookhaven.nativegamelab57";
    private static final String MODE="Mantener controles de lectura visibles";
    private static final int NODE_LIMIT=4096;
    private UiAutomation ui;
    private String phase;
    private final Bundle evidence=new Bundle();

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        phase=args==null?"":args.getString("phase","");
        start();
    }
    private static void require(boolean condition,String message) {
        if(!condition)throw new IllegalStateException(message);
    }
    private static String text(CharSequence s){return s==null?"":s.toString().trim();}
    private static boolean match(AccessibilityNodeInfo n,String name) {
        return name.equals(text(n.getText()))||name.equals(text(n.getContentDescription()));
    }
    private static boolean action(AccessibilityNodeInfo n,int id){
        for(AccessibilityNodeInfo.AccessibilityAction a:n.getActionList())if(a.getId()==id)return true;
        return false;
    }
    private static void release(List<AccessibilityNodeInfo> list){
        for(AccessibilityNodeInfo n:list)n.recycle();
        list.clear();
    }
    private static void collect(AccessibilityNodeInfo n,String expectedPackage,String name,
            boolean stock,int depth,int[] count,List<AccessibilityNodeInfo> out) {
        require(++count[0]<=NODE_LIMIT&&depth<=80,"AX_NODE_LIMIT");
        if(!expectedPackage.equals(text(n.getPackageName())))return;
        Rect r=new Rect();n.getBoundsInScreen(r);
        if(n.isVisibleToUser()&&!r.isEmpty()&&(stock
                ? n.isEnabled()&&n.isClickable()&&(!text(n.getText()).isEmpty()||!text(n.getContentDescription()).isEmpty())
                : match(n,name)))out.add(AccessibilityNodeInfo.obtain(n));
        for(int i=0;i<n.getChildCount();i++){
            AccessibilityNodeInfo child=n.getChild(i);
            if(child!=null)try{collect(child,expectedPackage,name,stock,depth+1,count,out);}
            finally{child.recycle();}
        }
    }
    private List<AccessibilityNodeInfo> find(String expectedPackage,String name,boolean stock){
        List<AccessibilityNodeInfo> out=new ArrayList<>();
        AccessibilityNodeInfo root=ui.getRootInActiveWindow();
        if(root==null)return out;
        try{
            require(expectedPackage.equals(text(root.getPackageName())),"FOREGROUND_NOT_EXPECTED_PACKAGE");
            collect(root,expectedPackage,name,stock,0,new int[]{0},out);
            return out;
        }catch(RuntimeException e){release(out);throw e;}
        finally{root.recycle();}
    }
    private AccessibilityNodeInfo unique(String name,boolean enabled){
        long end=SystemClock.elapsedRealtime()+15000;
        while(SystemClock.elapsedRealtime()<end){
            List<AccessibilityNodeInfo> out=find(LAB,name,false);
            if(out.size()>1){release(out);throw new IllegalStateException("DUPLICATE_AX_LABEL "+name);}
            if(out.size()==1){
                AccessibilityNodeInfo n=out.remove(0);
                if(!enabled||n.isEnabled())return n;
                n.recycle();
            }
            SystemClock.sleep(150);
        }
        throw new IllegalStateException("MISSING_AX_LABEL "+name);
    }
    private void absent(String name){
        long end=SystemClock.elapsedRealtime()+5000;
        while(SystemClock.elapsedRealtime()<end){
            List<AccessibilityNodeInfo> out=find(LAB,name,false);
            try{if(out.isEmpty())return;}
            finally{release(out);}
            SystemClock.sleep(150);
        }
        throw new IllegalStateException("UNEXPECTED_VISIBLE_AX_LABEL "+name);
    }
    private void geometry(AccessibilityNodeInfo n,String key){
        Rect box=new Rect();n.getBoundsInScreen(box);
        float density=Resources.getSystem().getDisplayMetrics().density;
        require(density>0,"INVALID_DENSITY");
        evidence.putString(key+"Bounds",box.flattenToString());
        require(box.width()/density>=48&&box.height()/density>=48,"AX_TARGET_BELOW_48DP "+key);
    }
    private void click(String name,String key,boolean requireFocus){
        AccessibilityNodeInfo n=unique(name,true);
        try{
            geometry(n,key);
            require(n.isClickable()&&action(n,AccessibilityNodeInfo.ACTION_CLICK),"NO_AX_CLICK "+name);
            if(requireFocus){
                require(n.isAccessibilityFocused()||action(n,AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS),"NO_AX_FOCUS "+name);
                if(!n.isAccessibilityFocused())require(n.performAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS),"AX_FOCUS_REJECTED "+name);
                waitModeFocus("modeFocusBefore");
                require(n.refresh(),"MODE_NODE_REFRESH_FAILED");
            }
            require(n.performAction(AccessibilityNodeInfo.ACTION_CLICK),"AX_CLICK_REJECTED "+name);
            evidence.putString(key+"Action","ACCEPTED");
        }finally{n.recycle();}
    }
    private void visible(String name,String key,boolean enabled){
        AccessibilityNodeInfo n=unique(name,enabled);
        try{geometry(n,key);require(n.isClickable()||!n.isEnabled(),"NOT_ACTIONABLE "+name);}
        finally{n.recycle();}
    }
    private void waitModeFocus(String key){
        long end=SystemClock.elapsedRealtime()+5000;
        while(SystemClock.elapsedRealtime()<end){
            AccessibilityNodeInfo n=unique(MODE,true);
            try{if(n.isAccessibilityFocused()){evidence.putString(key,"RETAINED");return;}}
            finally{n.recycle();}
            SystemClock.sleep(150);
        }
        throw new IllegalStateException("MODE_AX_FOCUS_LOST");
    }
    private void stock(){
        long end=SystemClock.elapsedRealtime()+15000;
        while(SystemClock.elapsedRealtime()<end){
            List<AccessibilityNodeInfo> nodes=find("com.android.settings","",true);
            try{if(!nodes.isEmpty()){evidence.putString("stockControl","PASS");return;}}
            finally{release(nodes);}
            SystemClock.sleep(150);
        }
        throw new IllegalStateException("STOCK_POSITIVE_CONTROL_FAILED");
    }
    private static String stateToken(String state){
        switch(state.toLowerCase(Locale.ROOT)){
            case "": return "ABSENT";
            case "on": case "activado": return "ON";
            case "off": case "desactivado": return "OFF";
            case "checked": case "marcado": return "CHECKED";
            case "not checked": case "unchecked": case "no marcado": return "NOT_CHECKED";
            case "selected": case "seleccionado": return "SELECTED";
            case "not selected": case "no seleccionado": return "NOT_SELECTED";
            default: return "OTHER";
        }
    }
    private void modeDiagnostics(AccessibilityNodeInfo n){
        String role=text(n.getClassName());
        if(!role.matches("android\\.(widget\\.(CheckBox|Switch|Button|ToggleButton)|view\\.View)"))role="OTHER";
        evidence.putString("modeRoleClass",role);
        evidence.putString("modeCheckable",n.isCheckable()?"CHECKABLE":"NOT_CHECKABLE");
        String state=Build.VERSION.SDK_INT>=30?text(n.getStateDescription()):"";
        evidence.putString("modeNativeStateDescription",stateToken(state));
        geometry(n,"modeInitial");
    }
    private void modeState(boolean expected,String key){
        long end=SystemClock.elapsedRealtime()+5000;boolean checkable=false;
        while(SystemClock.elapsedRealtime()<end){
            AccessibilityNodeInfo n=unique(MODE,true);
            try{
                if("modeInitial".equals(key))modeDiagnostics(n);
                checkable|=n.isCheckable();
                if(n.isCheckable()&&n.isChecked()==expected){
                    require("android.widget.CheckBox".equals(text(n.getClassName())),"MODE_NATIVE_CHECKBOX_ROLE_MISMATCH");
                    evidence.putString(key,"VERIFIED");return;
                }
            }finally{n.recycle();}
            SystemClock.sleep(150);
        }
        throw new IllegalStateException(checkable?"MODE_CHECKED_STATE_MISMATCH":"MODE_CHECKED_STATE_NOT_EXPOSED");
    }
    private void product(){
        require("text".equals(phase)||"pdf".equals(phase)||"comic".equals(phase),"INVALID_PHASE");
        String close="text".equals(phase)?"Cerrar libro":"pdf".equals(phase)?"Cerrar PDF":"Cerrar cómic";
        // Host must open and verify actual hidden reader before invoking.
        absent(close);absent("Página siguiente");modeState(false,"modeInitial");
        click(MODE,"modeEnable",true);
        visible(close,"close",true);
        visible("Página anterior","previous",false);
        visible("Página siguiente","next",false);
        modeState(true,"modePressed");waitModeFocus("modeFocus");
        if("text".equals(phase)){
            visible("Audiolibro","audioToggle",true);
            // Native speech engine proof is separate; never infer a successful
            // narration merely because the controls were exposed.
            evidence.putString("spokenPlayback","NOT_RUN");
        }
        click(MODE,"modeDisable",false);
        modeState(false,"modeReleased");if("text".equals(phase))absent("Página siguiente");
        evidence.putString("modeRoundTrip","PASS");
    }
    private String readProp(String name) throws Exception {
        // Fixed caller-owned property only; no account, file or personal data.
        try(ParcelFileDescriptor.AutoCloseInputStream stream=new ParcelFileDescriptor.AutoCloseInputStream(ui.executeShellCommand("getprop "+name));
            ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] b=new byte[128];int k;while((k=stream.read(b))>=0){out.write(b,0,k);require(out.size()<512,"PROPERTY_LIMIT");}
            return out.toString("UTF-8").trim();
        }
    }
    @Override public void onStart(){
        super.onStart();
        int result=Activity.RESULT_CANCELED;
        try{
            require(Build.VERSION.SDK_INT==35&&"user".equals(Build.TYPE),"DEVICE_PROFILE_REFUSED");
            ui=getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES);
            require("1".equals(readProp("ro.kernel.qemu"))&&"0".equals(readProp("ro.debuggable")),"NON_DISPOSABLE_PROFILE_REFUSED");
            evidence.putString("phase",phase);
            if("stock".equals(phase))stock();else product();
            evidence.putString("result","PASS");result=Activity.RESULT_OK;
        }catch(Exception e){evidence.putString("result","FAIL");evidence.putString("reason",String.valueOf(e.getMessage()));}
        finally{finish(result,evidence);}
    }
}
