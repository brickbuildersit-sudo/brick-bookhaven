package org.brick.bookhaven.r13;

import android.net.Uri;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;
import java.util.Collections;
import java.util.Iterator;
import java.util.UUID;
import java.nio.charset.StandardCharsets;

/** Candidate transport for only the six updater operations; no legacy update global.
 * Owner is the single main document; AndroidX callback identifies actual caller frame.
 * UI-thread only; successful command reply means acceptance, not completion. */
final class SecureUpdateChannel {
    static final String ORIGIN="https://appassets.androidplatform.net";
    static final String OBJECT="BookhavenSecureUpdate";
    interface Port {
        String status();
        void check(boolean manual);
        void link();void download();void cancel();void install();
    }
    private final WebView owner;
    private final Port port;
    private final String nav=UUID.randomUUID().toString();
    private final String url;
    private boolean installed,started,closed;
    private long lastId,sequence,windowStart=System.nanoTime();
    private int admitted;
    private JavaScriptReplyProxy eventProxy;
    SecureUpdateChannel(WebView owner,Port port){this(owner,port,false);}
    SecureUpdateChannel(WebView owner,Port port,boolean requireCatalog){this.owner=owner;this.port=port;url=ORIGIN+"/prototype/index.html?updateNav="+nav+(requireCatalog?"&catalogOwner=native-v1":"");}
    String url(){return url;}
    boolean install(boolean forceUnsupported){
        if(forceUnsupported||!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))return false;
        try{WebViewCompat.addWebMessageListener(owner,OBJECT,Collections.singleton(ORIGIN),this::receive);installed=true;return true;}
        catch(RuntimeException failure){return false;}
    }
    void started(String actual){
        if(started||!url.equals(actual)){close();return;}
        started=true;
    }
    boolean active(){return installed&&started&&!closed&&url.equals(owner.getUrl());}
    void close(){
        if(closed)return;closed=true;eventProxy=null;
        if(installed)try{WebViewCompat.removeWebMessageListener(owner,OBJECT);}catch(RuntimeException ignored){}
        installed=false;
    }
    private static boolean exactOrigin(Uri u){
        return u!=null&&"https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(u.getHost())
          &&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null&&u.getQuery()==null&&u.getFragment()==null
          &&(u.getPath()==null||u.getPath().isEmpty()||"/".equals(u.getPath()));
    }
    private boolean limited(){
        long now=System.nanoTime();
        if(now-windowStart>=1000000000L){windowStart=now;admitted=0;}
        return ++admitted>24;
    }
    private void receive(WebView w,WebMessageCompat msg,Uri origin,boolean main,JavaScriptReplyProxy reply){
        if(!active()||w!=owner){audit("DENY_INACTIVE");return;}
        if(!main){audit("DENY_FRAME");return;}
        if(!exactOrigin(origin)){audit("DENY_ORIGIN");return;}
        if(limited())return;
        if(msg.getType()!=WebMessageCompat.TYPE_STRING){audit("DENY_TYPE");return;}
        ProductUpdateProtocol.Request req=ProductUpdateProtocol.parse(msg.getData(),nav,lastId);
        if(req==null){audit("DENY_PROTOCOL");return;}
        audit("ALLOW_"+req.op);lastId=req.id;eventProxy=reply;
        try {
            Object value=dispatch(req);
            respond(reply,req.id,true,value);
        }catch(RuntimeException|JSONException bad){try{respond(reply,req.id,false,"UPDATE_NATIVE_DENIED");}catch(JSONException ignored){}}
    }
    private Object dispatch(ProductUpdateProtocol.Request req)throws JSONException{
        switch(req.op){
            case "status":return validStatus(new JSONObject(port.status()));
            case "check":port.check(req.manual);break;
            case "link":port.link();break;
            case "download":port.download();break;
            case "cancel":port.cancel();break;
            case "install":port.install();break;
            default:throw new IllegalArgumentException("operation");
        }
        return JSONObject.NULL;
    }
    void event(JSONObject raw){
        if(!active()||eventProxy==null||sequence>=9007199254740991L)return;
        try{post(eventProxy,new JSONObject().put("nav",nav).put("sequence",++sequence).put("status",validStatus(raw)));}
        catch(JSONException|RuntimeException denied){/* fail closed; no raw controller object is posted */}
    }
    private void respond(JavaScriptReplyProxy proxy,long id,boolean ok,Object value)throws JSONException{
        if(!active())return;
        post(proxy,new JSONObject().put("nav",nav).put("id",id).put("ok",ok).put(ok?"value":"error",value));
    }
    private void post(JavaScriptReplyProxy proxy,JSONObject value){
        String data=value.toString();if(data.getBytes(StandardCharsets.UTF_8).length<=16384&&active())proxy.postMessage(data);
    }
    private static void audit(String code){android.util.Log.i("BH_G17_UPD",code);}
    private static final String STATES="idle|unlinked|checking|current|incompatible|available|error|downloading|ready|installing";
    private static JSONObject validStatus(JSONObject raw)throws JSONException{
        if(!keys(raw,"state|message|installedVersion|installedCode|linked|release|downloaded")
           ||!text(raw,"state",32)||!raw.getString("state").matches(STATES)||!text(raw,"message",1024)||!text(raw,"installedVersion",64)
           ||!whole(raw,"installedCode",Integer.MAX_VALUE)||!(raw.opt("linked") instanceof Boolean))throw new JSONException("status shape");
        if(raw.has("release"))validateRelease(raw.getJSONObject("release"));
        if(raw.has("downloaded")&&(!whole(raw,"downloaded",268435456)||!raw.has("release")||
          raw.getLong("downloaded")>raw.getJSONObject("release").getLong("bytes")))throw new JSONException("download shape");
        return raw;
    }
    private static void validateRelease(JSONObject r)throws JSONException{
        if(r.length()!=5||!keys(r,"versionCode|versionName|bytes|notes|minSdk")||!whole(r,"versionCode",Integer.MAX_VALUE)
           ||!text(r,"versionName",64)||!r.getString("versionName").matches("[0-9]+\\.[0-9]+\\.[0-9]+")
           ||!whole(r,"bytes",268435456)||r.getLong("bytes")<=0||!whole(r,"minSdk",100)||r.getInt("minSdk")<26
           ||!(r.opt("notes") instanceof JSONArray))throw new JSONException("release shape");
        validateNotes(r.getJSONArray("notes"));
    }
    private static void validateNotes(JSONArray n)throws JSONException{if(n.length()<1||n.length()>12)throw new JSONException("notes");
        for(int i=0;i<n.length();i++){Object a=n.opt(i);if(!(a instanceof String)||((String)a).trim().isEmpty()||((String)a).length()>280)throw new JSONException("note");}
    }
    private static boolean keys(JSONObject value,String allowed){
        for(Iterator<String> it=value.keys();it.hasNext();)if(!it.next().matches(allowed))return false;
        return true;
    }
    private static boolean text(JSONObject value,String name,int max){Object v=value.opt(name);return v instanceof String&&((String)v).length()<=max;}
    private static boolean whole(JSONObject value,String name,long max){Object v=value.opt(name);if(!(v instanceof Number))return false;double n=((Number)v).doubleValue();return Double.isFinite(n)&&n>=0&&n<=max&&n==Math.rint(n);}
}
