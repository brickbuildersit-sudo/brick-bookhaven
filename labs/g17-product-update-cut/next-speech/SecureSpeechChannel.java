package org.brick.bookhaven.r13;
import android.net.Uri;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Collections;
import org.json.*;
/** Isolated next cut; local speech only. No global browser speech override. UI-thread only. */
final class SecureSpeechChannel {
 static final String OBJECT="BookhavenSecureLocalSpeech";
 interface Port extends ProductSpeechSession.Engine {JSONArray voices() throws JSONException;}
 private final WebView owner;private final String url,nav;private final Port port;private final ProductSpeechSession session;
 private boolean installed,started,closed;private long lastId,seq,windowStart=System.nanoTime();private int admitted;private JavaScriptReplyProxy eventProxy;
 SecureSpeechChannel(WebView owner,String url,Port port){this.owner=owner;this.url=url;this.port=port;nav=Uri.parse(url).getQueryParameter("updateNav");session=new ProductSpeechSession(nav,port,this::event);}
 boolean install(){if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))return false;
  try{WebViewCompat.addWebMessageListener(owner,OBJECT,Collections.singleton(SecureUpdateChannel.ORIGIN),this::receive);installed=true;return true;}catch(RuntimeException ignored){return false;}}
 void started(String actual){if(started||!url.equals(actual)){close();return;}started=true;}
 private boolean active(){return started&&!closed&&installed&&url.equals(owner.getUrl());}
 void close(){if(closed)return;closed=true;eventProxy=null;session.close();if(installed)try{WebViewCompat.removeWebMessageListener(owner,OBJECT);}catch(RuntimeException ignored){}installed=false;}
 boolean releaseForOtherCapability(){return closed||session.releaseForOtherCapability();}
 void callback(String nativeId,String type){if(active())session.callback(nativeId,type);}
 private boolean rateLimit(){long now=System.nanoTime();if(now-windowStart>=1000000000L){windowStart=now;admitted=0;}return ++admitted>20;}
 private static boolean origin(Uri u){return u!=null&&"https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(u.getHost())&&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null&&u.getFragment()==null&&u.getQuery()==null&&(u.getPath()==null||u.getPath().isEmpty()||"/".equals(u.getPath()));}
 private void receive(WebView w,WebMessageCompat msg,Uri o,boolean main,JavaScriptReplyProxy reply){
  if(!active()||w!=owner){audit("DENY_INACTIVE");return;}if(!main){audit("DENY_FRAME");return;}if(!origin(o)){audit("DENY_ORIGIN");return;}
  if(rateLimit()||msg.getType()!=WebMessageCompat.TYPE_STRING)return;
  ProductSpeechProtocol.Request req=ProductSpeechProtocol.parse(msg.getData(),nav,lastId);if(req==null){audit("DENY_PROTOCOL");return;}
  lastId=req.id;eventProxy=reply;audit("ALLOW_"+req.op);
  try{Object result=JSONObject.NULL;switch(req.op){
   case "voices":result=validatedVoices(port.voices());break;
   case "speak":if(!session.speak(req.id,req.text,req.voice))throw new IllegalStateException("SPEECH_DENIED");break;
   case "stop":if(!session.stop())throw new IllegalStateException("SPEECH_STOP_FAILED");break;
   default:throw new IllegalArgumentException("operation");}
   response(reply,req.id,true,result);
  }catch(RuntimeException|JSONException denied){try{response(reply,req.id,false,"LOCAL_SPEECH_UNAVAILABLE");}catch(JSONException ignored){}}}
 private static JSONArray validatedVoices(JSONArray a)throws JSONException{
  if(a==null||a.length()>128)throw new JSONException("voice count");JSONArray out=new JSONArray();
  for(int i=0;i<a.length();i++){JSONObject v=a.getJSONObject(i);Object name=v.opt("name"),uri=v.opt("voiceURI"),lang=v.opt("lang"),local=v.opt("localService");
   if(v.length()!=4||!(name instanceof String)||((String)name).length()>256||((String)name).isEmpty()||!name.equals(uri)||!(lang instanceof String)||!((String)lang).matches("[A-Za-z0-9-]{2,64}")||!Boolean.TRUE.equals(local))throw new JSONException("voice shape");
   out.put(v);}return out;}
 private void event(long id,String type){if(!active()||eventProxy==null||seq>=9007199254740991L)return;try{post(eventProxy,new JSONObject().put("nav",nav).put("sequence",++seq).put("utterance",id).put("type",type));}catch(RuntimeException|JSONException ignored){}}
 private void response(JavaScriptReplyProxy p,long id,boolean ok,Object value)throws JSONException{post(p,new JSONObject().put("nav",nav).put("id",id).put("ok",ok).put(ok?"value":"error",value));}
 private void post(JavaScriptReplyProxy p,JSONObject j){String s=j.toString();if(active()&&s.getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=65536)p.postMessage(s);}
 private static void audit(String code){android.util.Log.i("BH_G17_SPEECH",code);}
}
