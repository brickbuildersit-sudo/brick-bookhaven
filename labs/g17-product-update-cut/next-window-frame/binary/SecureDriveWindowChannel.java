package org.brick.bookhaven.r13;
import android.net.Uri;import android.webkit.WebView;import androidx.webkit.*;import org.json.*;import java.util.Collections;import java.util.concurrent.*;
/** Private next-slice prototype: binary transfer only over AndroidX authenticated main frame. No URL or legacy fallback. */
final class SecureDriveWindowChannel {
 static final String OBJECT="BookhavenSecureDriveWindow";
 private final WebView owner;private final String url,nav;private final ProductDriveWindowSession session;private final ExecutorService io=Executors.newSingleThreadExecutor(),cleanup=Executors.newSingleThreadExecutor();
 private boolean installed,started,closed;private long last,windowStart=System.nanoTime();private int admitted;
 SecureDriveWindowChannel(WebView w,String url,ProductDriveWindowSession s){owner=w;this.url=url;nav=Uri.parse(url).getQueryParameter("updateNav");session=s;}
 boolean install(){if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)||!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER))return false;
  try{WebViewCompat.addWebMessageListener(owner,OBJECT,Collections.singleton(SecureUpdateChannel.ORIGIN),this::receive);installed=true;return true;}catch(RuntimeException ignored){return false;}}
 void started(String actual){if(started||!url.equals(actual)){close();return;}started=true;}
 private boolean active(){return installed&&started&&!closed&&url.equals(owner.getUrl());}
 private void cleanupSession(){session.invalidate();try{cleanup.execute(session::close);}catch(RejectedExecutionException ignored){}}
 void close(){if(closed)return;closed=true;cleanupSession();io.shutdownNow();cleanup.shutdown();if(installed)try{WebViewCompat.removeWebMessageListener(owner,OBJECT);}catch(RuntimeException ignored){}installed=false;}
 private boolean limit(){long now=System.nanoTime();if(now-windowStart>=1000000000L){windowStart=now;admitted=0;}return ++admitted>128;}
 private static boolean origin(Uri u){return u!=null&&"https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(u.getHost())&&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null&&u.getQuery()==null&&u.getFragment()==null&&(u.getPath()==null||u.getPath().isEmpty()||"/".equals(u.getPath()));}
 private void receive(WebView w,WebMessageCompat message,Uri o,boolean main,JavaScriptReplyProxy reply){if(!active()||w!=owner){audit("DENY_INACTIVE");return;}if(!main){audit("DENY_FRAME");return;}if(!origin(o)){audit("DENY_ORIGIN");return;}if(message.getType()!=WebMessageCompat.TYPE_STRING)return;
  ProductDriveWindowProtocol.Request r=ProductDriveWindowProtocol.parse(message.getData(),nav,last);if(r==null){audit("DENY_PROTOCOL");return;}last=r.id;if(limit()){error(reply,r.id,"WINDOW_RATE_LIMIT");return;}
  try{switch(r.op){case "open":{long size=session.open(r.handle,r.generation);response(reply,r.id,true,new JSONObject().put("size",size).put("maxWindow",ProductDriveWindowProtocol.MAX_WINDOW).put("mode","binary-v1"));audit("ALLOW_OPEN");break;}
   case "read":{ProductDriveWindowSession.Ticket t=session.reserve(r);io.execute(()->read(r,t,reply));break;}
   case "cancel":if(!session.cancel(r.handle,r.generation))throw new IllegalStateException("grant");cleanupSession();response(reply,r.id,true,JSONObject.NULL);audit("ALLOW_CANCEL");break;
   case "close":if(!session.finish(r.handle,r.generation))throw new IllegalStateException("grant");cleanupSession();response(reply,r.id,true,JSONObject.NULL);audit("ALLOW_CLOSE");break;
   default:throw new IllegalArgumentException("operation");}
  }catch(Exception denied){audit("DENY_GRANT");error(reply,r.id,"WINDOW_DENIED");}}
 private void read(ProductDriveWindowProtocol.Request r,ProductDriveWindowSession.Ticket t,JavaScriptReplyProxy reply){
  try{ProductDriveWindowSession.Window w=session.read(t);byte[] frame=DriveWindowHeader.encode(nav,r.handle,r.id,r.generation,w.offset,w.bytes,w.eof);
   if(!owner.post(()->{if(!active()||!session.readyToPost(w)){cleanupSession();error(reply,r.id,"WINDOW_REVOKED");return;}try{reply.postMessage(frame);session.completePost(w);audit("ALLOW_WINDOW");}catch(Exception failure){cleanupSession();error(reply,r.id,"WINDOW_REVOKED");}}))cleanupSession();
  }catch(Exception denied){cleanupSession();owner.post(()->{audit("DENY_WINDOW");error(reply,r.id,"WINDOW_REVOKED");});}}
 private void error(JavaScriptReplyProxy p,long id,String e){try{response(p,id,false,e);}catch(Exception ignored){}}
 private void response(JavaScriptReplyProxy p,long id,boolean ok,Object val)throws JSONException{if(active())p.postMessage(new JSONObject().put("nav",nav).put("id",id).put("ok",ok).put(ok?"value":"error",val).toString());}
 private static void audit(String s){android.util.Log.i("BH_G17_WINDOW",s);}
}
