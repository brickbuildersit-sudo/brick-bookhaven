package org.brick.bookhaven.r13;
import android.net.Uri;import android.webkit.WebView;import androidx.webkit.*;import java.util.Collections;import org.json.*;
/** Main-frame typed transfer control. Existing byte capability route is still separate, partial G17. */
final class SecureDriveTransferChannel {
 static final String OBJECT="BookhavenSecureDriveTransfer";
 interface Port {JSONObject constraints();int start(String id,String format,String version,long size,boolean wifiOnly,boolean allowMobile);void cancel(int generation);void revokeDocument();}
 private final WebView owner;private final String url,nav;private final Port port;private boolean installed,started,closed;private long last,windowStart=System.nanoTime();private int admitted;
 SecureDriveTransferChannel(WebView w,String u,Port p){owner=w;url=u;nav=Uri.parse(u).getQueryParameter("updateNav");port=p;}
 boolean install(){if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))return false;try{WebViewCompat.addWebMessageListener(owner,OBJECT,Collections.singleton(SecureUpdateChannel.ORIGIN),this::receive);installed=true;return true;}catch(RuntimeException ignored){return false;}}
 void started(String actual){if(started||!url.equals(actual)){close();return;}started=true;}
 private boolean active(){return installed&&started&&!closed&&url.equals(owner.getUrl());}
 void close(){if(closed)return;closed=true;try{port.revokeDocument();}catch(RuntimeException ignored){}if(installed)try{WebViewCompat.removeWebMessageListener(owner,OBJECT);}catch(RuntimeException ignored){}installed=false;}
 private boolean limit(){long now=System.nanoTime();if(now-windowStart>=1000000000L){windowStart=now;admitted=0;}return ++admitted>64;}
 private static boolean origin(Uri u){return u!=null&&"https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(u.getHost())&&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null&&u.getQuery()==null&&u.getFragment()==null&&(u.getPath()==null||u.getPath().isEmpty()||"/".equals(u.getPath()));}
 private void receive(WebView w,WebMessageCompat msg,Uri o,boolean main,JavaScriptReplyProxy reply){
  if(!active()||w!=owner||!main||!origin(o)||msg.getType()!=WebMessageCompat.TYPE_STRING)return;
  ProductDriveTransferProtocol.Request r=ProductDriveTransferProtocol.parse(msg.getData(),nav,last);if(r==null)return;last=r.id;
  try{
   if(limit())throw new IllegalStateException("TRANSFER_RATE");
   Object v=JSONObject.NULL;
   switch(r.op){case "constraints":v=port.constraints();break;case "start":v=new JSONObject().put("generation",port.start(r.book,r.format,r.version,r.size,r.wifiOnly,r.allowMobile));break;case "cancel":port.cancel(r.generation);break;default:throw new IllegalArgumentException("operation");}
   response(reply,r.id,true,v);
  }catch(Exception denied){try{response(reply,r.id,false,"DRIVE_TRANSFER_DENIED");}catch(Exception ignored){}}
 }
 private void response(JavaScriptReplyProxy p,long n,boolean ok,Object value)throws JSONException{String s=new JSONObject().put("nav",nav).put("id",n).put("ok",ok).put(ok?"value":"error",value).toString();if(active()&&s.length()<1024)p.postMessage(s);}
}
