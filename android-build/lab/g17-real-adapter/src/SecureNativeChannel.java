package org.brick.bookhaven.r13;

import android.net.Uri;
import android.webkit.WebView;
import android.util.Log;
import androidx.webkit.*;
import org.json.*;
import java.util.Collections;
import java.util.UUID;
import java.nio.charset.StandardCharsets;

/** Single-document lifetime. No legacy JS interface or arbitrary command reflection. */
final class SecureNativeChannel {
    static final String ORIGIN="https://appassets.androidplatform.net";
    static final String OBJECT="BookhavenSecureNative";
    private final WebView owner;
    private final NativeCapabilityDispatcher dispatcher;
    private final String nonce=UUID.randomUUID().toString();
    private final String url=ORIGIN+"/prototype/index.html?nav="+nonce;
    private boolean installed,started,active,closed;
    private long lastId,eventSequence;
    private final SecureAdmission admission=new SecureAdmission();
    private JavaScriptReplyProxy eventProxy;
    SecureNativeChannel(WebView view,NativeCapabilityDispatcher actions){owner=view;dispatcher=actions;}
    String url(){return url;}
    boolean install(boolean forceUnsupported){
        if(forceUnsupported||!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
            log("FEATURE_DENIED");return false;
        }
        try{
            WebViewCompat.addWebMessageListener(owner,OBJECT,Collections.singleton(ORIGIN),this::receive);
            installed=true;return true;
        }catch(RuntimeException unavailable){log("FEATURE_DENIED");return false;}
    }
    void started(String actual){
        if(started||!url.equals(actual)){close();return;}
        started=true;active=false;
    }
    void finished(String actual){active=installed&&started&&!closed&&url.equals(actual);}
    boolean active(){return active&&!closed;}
    void close(){
        active=false;closed=true;eventProxy=null;admission.close();
        if(installed){try{WebViewCompat.removeWebMessageListener(owner,OBJECT);}catch(RuntimeException ignored){}installed=false;}
    }
    private static boolean exactOrigin(Uri origin){
        return origin!=null&&"https".equals(origin.getScheme())&&"appassets.androidplatform.net".equals(origin.getHost())
            &&(origin.getPort()==-1||origin.getPort()==443)&&origin.getUserInfo()==null
            &&origin.getQuery()==null&&origin.getFragment()==null
            &&(origin.getPath()==null||origin.getPath().isEmpty()||"/".equals(origin.getPath()));
    }
    private void receive(WebView view,WebMessageCompat message,Uri origin,boolean mainFrame,JavaScriptReplyProxy reply){
        if(!active()){log("DENY_INACTIVE");return;}
        if(view!=owner){log("DENY_VIEW");return;}
        if(!mainFrame){log("DENY_FRAME");return;}
        if(!exactOrigin(origin)){log("DENY_ORIGIN");return;}
        if(!admission.raw(System.nanoTime()))return; // avoid log/response amplification under raw-port pressure
        try{
            if(message.getType()!=WebMessageCompat.TYPE_STRING){log("DENY_TYPE");return;}
            String raw=message.getData();if(!SecureAdmission.rawLength(raw)||raw.getBytes(StandardCharsets.UTF_8).length>32768){log("DENY_SIZE");return;}
            JSONObject request=new JSONObject(raw);
            Object idValue=request.opt("id"),token=request.opt("nav"),op=request.opt("op"),args=request.opt("args");
            if(request.length()!=4||!(idValue instanceof Number)||!(token instanceof String)||!(op instanceof String)||!(args instanceof JSONArray)){log("DENY_SCHEMA");return;}
            long id=((Number)idValue).longValue();
            if(((Number)idValue).doubleValue()!=id||id<=lastId||id>9007199254740991L||!nonce.equals(token)){log("DENY_GENERATION_OR_REPLAY");return;}
            lastId=id;eventProxy=reply;
            if(!admission.enter((String)op,System.nanoTime())){respond(reply,id,false,"BRIDGE_BUSY");return;}
            try{
                Object value=dispatcher.invoke((String)op,(JSONArray)args);
                if(active())respond(reply,id,true,value);
            }catch(IllegalArgumentException bad){respond(reply,id,false,"DENIED");log("DENY_OPERATION");}
             catch(NativeCapabilityDispatcher.LabBlocked restricted){respond(reply,id,false,"LAB_CAPABILITY_DISABLED");log("DENY_LAB_POLICY");}
             catch(RuntimeException|JSONException failure){respond(reply,id,false,"NATIVE_OPERATION_FAILED");log("DENY_OPERATION_FAILED");}
            finally{admission.leave();}
        }catch(Exception failure){log("DENY_SCHEMA_OR_DISPATCH");}
    }
    void event(String name,Object detail){
        if(!active()||eventProxy==null||!SecureEventSchema.valid(name,detail,"org.brick.bookhaven.labsecure6".equals(owner.getContext().getPackageName()))||eventSequence>=9007199254740991L)return;
        try{
            String raw=new JSONObject().put("nav",nonce).put("event",name).put("sequence",++eventSequence)
                .put("detail",detail==null?JSONObject.NULL:detail).toString();
            if(raw.getBytes(StandardCharsets.UTF_8).length>524288){log("DROP_OVERSIZED_EVENT");return;}
            eventProxy.postMessage(raw);
        }catch(RuntimeException|JSONException denied){log("DROP_EVENT");}
    }
    private void respond(JavaScriptReplyProxy reply,long id,boolean ok,Object value)throws JSONException{
        if(!active())return;
        String raw=new JSONObject().put("nav",nonce).put("id",id).put("ok",ok)
            .put(ok?"value":"error",value==null?JSONObject.NULL:value).toString();
        if(raw.getBytes(StandardCharsets.UTF_8).length>262144){
            raw=new JSONObject().put("nav",nonce).put("id",id).put("ok",false).put("error","RESPONSE_TOO_LARGE").toString();
        }
        try{reply.postMessage(raw);}catch(RuntimeException ignored){log("DROP_REPLY");}
    }
    private static void log(String event){Log.i("BH_G17_REAL",event);}
}
