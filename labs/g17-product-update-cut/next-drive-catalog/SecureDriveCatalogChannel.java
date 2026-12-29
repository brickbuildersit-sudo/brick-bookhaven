package org.brick.bookhaven.r13;
import android.net.Uri;import android.webkit.WebView;import androidx.webkit.*;import java.util.Collections;import org.json.*;
/** Catalog/auth transport and all Drive events; download RPC remains separate until next cut. */
final class SecureDriveCatalogChannel {
 static final String OBJECT="BookhavenSecureDriveCatalog";
 interface Port {void connect();void page(String folder,String cursor);void disconnect();void cancelCatalog();void revokeDocument();}
 private final WebView owner;private final String url,nav;private final Port port;private boolean installed,started,closed;private long last,seq,windowStart=System.nanoTime();private int admitted;private JavaScriptReplyProxy eventProxy;
 SecureDriveCatalogChannel(WebView w,String u,Port p){owner=w;url=u;nav=Uri.parse(u).getQueryParameter("updateNav");port=p;}
 boolean install(){if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))return false;try{WebViewCompat.addWebMessageListener(owner,OBJECT,Collections.singleton(SecureUpdateChannel.ORIGIN),this::receive);installed=true;return true;}catch(RuntimeException ignored){return false;}}
 void started(String actual){if(started||!url.equals(actual)){close();return;}started=true;}
 boolean active(){return installed&&started&&!closed&&url.equals(owner.getUrl());}
 void close(){if(closed)return;closed=true;eventProxy=null;try{port.revokeDocument();}catch(RuntimeException ignored){}if(installed)try{WebViewCompat.removeWebMessageListener(owner,OBJECT);}catch(RuntimeException ignored){}installed=false;}
 private boolean limit(){long now=System.nanoTime();if(now-windowStart>=1000000000L){windowStart=now;admitted=0;}return ++admitted>64;}
 private static boolean origin(Uri u){return u!=null&&"https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(u.getHost())&&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null&&u.getQuery()==null&&u.getFragment()==null&&(u.getPath()==null||u.getPath().isEmpty()||"/".equals(u.getPath()));}
 private void receive(WebView w,WebMessageCompat msg,Uri o,boolean main,JavaScriptReplyProxy reply){if(!active()||w!=owner){audit("DENY_INACTIVE");return;}if(!main){audit("DENY_FRAME");return;}if(!origin(o)){audit("DENY_ORIGIN");return;}if(msg.getType()!=WebMessageCompat.TYPE_STRING)return;
  ProductDriveCatalogProtocol.Request r=ProductDriveCatalogProtocol.parse(msg.getData(),nav,last);if(r==null){audit("DENY_PROTOCOL");return;}last=r.id;eventProxy=reply;if(limit()){try{response(reply,r.id,false,"DRIVE_RATE_LIMIT");}catch(JSONException ignored){}return;}audit("ALLOW_"+r.op);
  try{switch(r.op){case "connect":port.connect();break;case "page":port.page(r.folder,r.cursor);break;case "disconnect":port.disconnect();break;case "cancelCatalog":port.cancelCatalog();break;default:throw new IllegalArgumentException("operation");}response(reply,r.id,true,JSONObject.NULL);}catch(RuntimeException|JSONException fail){try{response(reply,r.id,false,"DRIVE_CATALOG_DENIED");}catch(JSONException ignored){}}}
 void event(JSONObject data){if(!active()||eventProxy==null||seq>=9007199254740991L)return;try{post(eventProxy,new JSONObject().put("nav",nav).put("sequence",++seq).put("event",DriveNativeEventSchema.validate(data)));}catch(RuntimeException|JSONException denied){audit("DENY_EVENT_SHAPE");}}
 private void response(JavaScriptReplyProxy p,long n,boolean ok,Object value)throws JSONException{post(p,new JSONObject().put("nav",nav).put("id",n).put("ok",ok).put(ok?"value":"error",value));}
 private void post(JavaScriptReplyProxy p,JSONObject j){String s=j.toString();if(active()&&s.getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=262144)p.postMessage(s);}
 private static void audit(String code){android.util.Log.i("BH_G17_DRIVE",code);}
}
