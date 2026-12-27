package org.brick.bookhaven.labbridge;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;
import java.util.UUID;

/** LAB ONLY: dummy capabilities, no production controller or private data. Main-thread ownership. */
final class SecureLabBridge {
    static final String OBJECT="BhSecureLab";
    static final String TAG="BH_G17";
    private final WebView ownedView;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final Set<String> seen=new HashSet<>();
    private boolean supported,active,closed;
    private String generation,expectedUrl;
    SecureLabBridge(WebView view){ownedView=view;}
    boolean install(boolean forceUnsupported){
        supported=!forceUnsupported&&WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER);
        if(!supported){audit("FEATURE_DENIED");return false;}
        try{
            WebViewCompat.addWebMessageListener(ownedView,OBJECT,Collections.singleton(FrameAdmission.ORIGIN),this::message);
            return true;
        }catch(RuntimeException unavailable){supported=false;audit("FEATURE_DENIED");return false;}
    }
    void navigate(int phase){
        active=false;seen.clear();generation=UUID.randomUUID().toString();
        expectedUrl=FrameAdmission.ORIGIN+"/lab.html?nav="+generation+"&phase="+phase;
        ownedView.loadUrl(expectedUrl);
    }
    void started(String url){
        active=false;seen.clear();
        // An unexpected navigation destroys the capability rather than reusing token.
        if(!url.equals(expectedUrl)){generation=null;expectedUrl=null;}
    }
    void finished(String url){
        active=supported&&!closed&&generation!=null&&url.equals(expectedUrl);
        if(active)audit("ACTIVE");
    }
    boolean permittedMainUrl(String url){return expectedUrl!=null&&expectedUrl.equals(url);}
    private void message(WebView view,WebMessageCompat message,Uri sourceOrigin,boolean isMainFrame,JavaScriptReplyProxy reply){
        if(!isMainFrame){audit("DENY_FRAME");return;}
        String origin=sourceOrigin==null?null:sourceOrigin.toString();
        if(!FrameAdmission.caller(supported,active,view==ownedView,isMainFrame,origin)){audit("DENY_CALLER");return;}
        try{
            if(message.getType()!=WebMessageCompat.TYPE_STRING){audit("DENY_TYPE");return;}
            String raw=message.getData();
            if(raw==null||raw.getBytes(StandardCharsets.UTF_8).length>FrameAdmission.MAX_MESSAGE){audit("DENY_SIZE");return;}
            JSONObject request=new JSONObject(raw);
            if(!validKeys(request)){audit("DENY_SCHEMA");return;}
            String id=typedString(request,"id"),nav=typedString(request,"nav"),op=typedString(request,"op");
            if(!FrameAdmission.generation(generation,nav)){audit("DENY_TOKEN");return;}
            if(!FrameAdmission.id(id)||seen.size()>=128||seen.contains(id)){audit("DENY_REPLAY_OR_ID");return;}
            if(!allowedOperation(op,request)){audit("DENY_OPERATION");return;}
            seen.add(id);
            dispatch(reply,id,nav,op,request);
        }catch(Exception malformed){audit("DENY_SCHEMA");}
    }
    private static String typedString(JSONObject o,String key){Object value=o.opt(key);return value instanceof String?(String)value:null;}
    private static boolean validKeys(JSONObject request){
        Iterator<String> it=request.keys();while(it.hasNext()){
            String k=it.next();if(!("id".equals(k)||"nav".equals(k)||"op".equals(k)||"arg".equals(k)))return false;
        }
        return true;
    }
    private static boolean allowedOperation(String op,JSONObject request){
        if("snapshot".equals(op)||"hold".equals(op)||"navigate".equals(op))return !request.has("arg");
        if(!"report".equals(op))return false;
        String arg=typedString(request,"arg");
        return "WRONG_ORIGIN_ABSENT".equals(arg)||"WRONG_ORIGIN_EXPOSED".equals(arg)||"OPAQUE_ORIGIN_ABSENT".equals(arg)||"OPAQUE_ORIGIN_EXPOSED".equals(arg)||"PASS_PHASE2".equals(arg)||"FRAME_ATTEMPTED".equals(arg);
    }
    private void dispatch(JavaScriptReplyProxy reply,String id,String token,String op,JSONObject request)throws Exception{
        if("navigate".equals(op)){navigate(2);return;}
        if("hold".equals(op)){
            main.postDelayed(()->{if(!current(token)){audit("DROP_STALE");return;}respond(reply,id,token,"held");},650);
            return;
        }
        if("report".equals(op)){audit(typedString(request,"arg"));respond(reply,id,token,"reported");return;}
        audit("ALLOW_SNAPSHOT");respond(reply,id,token,"synthetic-ready");
    }
    private boolean current(String token){return active&&!closed&&FrameAdmission.generation(generation,token);}
    private void respond(JavaScriptReplyProxy proxy,String id,String token,String value){
        if(!current(token)){audit("DROP_STALE");return;}
        try{proxy.postMessage(new JSONObject().put("id",id).put("value",value).toString());}
        catch(RuntimeException|org.json.JSONException denied){audit("DROP_REPLY");}
    }
    void close(){
        closed=true;active=false;generation=null;expectedUrl=null;seen.clear();main.removeCallbacksAndMessages(null);
        if(supported)try{WebViewCompat.removeWebMessageListener(ownedView,OBJECT);}catch(RuntimeException ignored){}
        supported=false;
    }
    static void audit(String event){Log.i(TAG,event);}
}
