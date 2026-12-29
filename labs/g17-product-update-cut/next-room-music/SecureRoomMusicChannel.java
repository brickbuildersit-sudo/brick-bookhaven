package org.brick.bookhaven.r13;
import android.net.Uri;import android.webkit.WebView;import androidx.webkit.*;import java.util.Collections;import org.json.*;
/** Isolated room music command/status transport. Only local enum tracks and bounded gain. */
final class SecureRoomMusicChannel {
 static final String OBJECT="BookhavenSecureRoomMusic";
 interface Port {JSONObject status()throws JSONException;void configure(String track,float gain,boolean enabled);void revoke();}
 private final WebView owner;private final String url,nav;private final Port port;private boolean installed,started,closed;private long last,sequence,windowStart=System.nanoTime();private int admitted;private JavaScriptReplyProxy eventProxy;
 SecureRoomMusicChannel(WebView w,String u,Port p){owner=w;url=u;nav=Uri.parse(u).getQueryParameter("updateNav");port=p;}
 boolean install(){if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))return false;try{WebViewCompat.addWebMessageListener(owner,OBJECT,Collections.singleton(SecureUpdateChannel.ORIGIN),this::receive);installed=true;return true;}catch(RuntimeException ignored){return false;}}
 void started(String actual){if(started||!url.equals(actual)){close();return;}started=true;}
 boolean active(){return installed&&started&&!closed&&url.equals(owner.getUrl());}
 void close(){if(closed)return;closed=true;eventProxy=null;try{port.revoke();}catch(RuntimeException ignored){}if(installed)try{WebViewCompat.removeWebMessageListener(owner,OBJECT);}catch(RuntimeException ignored){}installed=false;}
 private boolean limit(){long now=System.nanoTime();if(now-windowStart>=1000000000L){windowStart=now;admitted=0;}return ++admitted>24;}
 private static boolean origin(Uri u){return u!=null&&"https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(u.getHost())&&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null&&u.getQuery()==null&&u.getFragment()==null&&(u.getPath()==null||u.getPath().isEmpty()||"/".equals(u.getPath()));}
 private void receive(WebView w,WebMessageCompat msg,Uri o,boolean main,JavaScriptReplyProxy reply){if(!active()||w!=owner){audit("DENY_INACTIVE");return;}if(!main){audit("DENY_FRAME");return;}if(!origin(o)){audit("DENY_ORIGIN");return;}if(limit()||msg.getType()!=WebMessageCompat.TYPE_STRING)return;
  ProductRoomMusicProtocol.Request r=ProductRoomMusicProtocol.parse(msg.getData(),nav,last);if(r==null){audit("DENY_PROTOCOL");return;}last=r.id;eventProxy=reply;audit("ALLOW_"+r.op);
  try{if("configure".equals(r.op))port.configure(r.track,r.gain,r.enabled);response(reply,r.id,true,"status".equals(r.op)?valid(port.status()):JSONObject.NULL);}catch(RuntimeException|JSONException fail){try{response(reply,r.id,false,"ROOM_MUSIC_DENIED");}catch(JSONException ignored){}}}
 void event(JSONObject snapshot){if(!active()||eventProxy==null||sequence>=9007199254740991L)return;try{post(eventProxy,new JSONObject().put("nav",nav).put("sequence",++sequence).put("status",valid(snapshot)));}catch(RuntimeException|JSONException ignored){}}
 private void response(JavaScriptReplyProxy p,long n,boolean ok,Object value)throws JSONException{post(p,new JSONObject().put("nav",nav).put("id",n).put("ok",ok).put(ok?"value":"error",value));}
 private void post(JavaScriptReplyProxy p,JSONObject j){String s=j.toString();if(active()&&s.length()<=2048)p.postMessage(s);}
 private static JSONObject valid(JSONObject s)throws JSONException{Object t=s.opt("track"),p=s.opt("phase");if(s.length()!=6||!(t instanceof String)||!((String)t).matches("herbs|snow")||!(p instanceof String)||!((String)p).matches("idle|preparing|ready|playing|paused|error")||!gain(s.opt("target"))||!gain(s.opt("applied"))||!Boolean.TRUE.equals(s.opt("native"))||!(s.opt("paused") instanceof Boolean)||((Boolean)s.opt("paused"))=="playing".equals(p))throw new JSONException("room state");return s;}
 private static boolean gain(Object x){return x instanceof Number&&Double.isFinite(((Number)x).doubleValue())&&((Number)x).doubleValue()>=0&&((Number)x).doubleValue()<=1;}
 private static void audit(String code){android.util.Log.i("BH_G17_MUSIC",code);}
}
