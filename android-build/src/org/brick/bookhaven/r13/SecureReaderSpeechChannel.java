package org.brick.bookhaven.r13;
import android.net.Uri;import android.webkit.WebView;import androidx.webkit.*;import java.util.Collections;import org.json.*;
/** Typed main-frame reader voice status/control. Media and WAV remain separate pending capabilities. */
final class SecureReaderSpeechChannel {
 static final String OBJECT="BookhavenSecureReaderSpeech";
 interface Port extends ReaderUtteranceOwner.Engine{JSONObject status()throws JSONException;void media(ProductReaderMediaProtocol.Request r);void endMedia();boolean installVoice();void exportWav(String text,String voice,String title);void revokeExport();}
 private final WebView owner;private final String url,nav;private final Port port;private final ReaderUtteranceOwner session;
 private boolean installed,started,closed;private long mediaOwner,exportOwner,exportRequest;private long last,seq,windowStart=System.nanoTime();private int admitted;private JavaScriptReplyProxy eventProxy;
 SecureReaderSpeechChannel(WebView w,String u,Port p){owner=w;url=u;nav=Uri.parse(u).getQueryParameter("updateNav");port=p;session=new ReaderUtteranceOwner(nav,p,this::event);}
 boolean install(){if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))return false;try{WebViewCompat.addWebMessageListener(owner,OBJECT,Collections.singleton(SecureUpdateChannel.ORIGIN),this::receive);installed=true;return true;}catch(RuntimeException e){return false;}}
 void started(String actual){if(started||!url.equals(actual)){close();return;}started=true;}
 private boolean active(){return installed&&started&&!closed&&url.equals(owner.getUrl());}
 boolean speaking(){return session.active();}
 void callback(String nativeId,String type,int offset){if(active())session.callback(nativeId,type,offset);}
 void close(){if(closed)return;closed=true;eventProxy=null;session.close();if(mediaOwner!=0)port.endMedia();if(exportOwner!=0)port.revokeExport();mediaOwner=0;exportOwner=0;if(installed)try{WebViewCompat.removeWebMessageListener(owner,OBJECT);}catch(RuntimeException ignored){}installed=false;}
 private boolean limit(){long now=System.nanoTime();if(now-windowStart>=1000000000L){windowStart=now;admitted=0;}return ++admitted>64;}
 private static boolean origin(Uri u){return u!=null&&"https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(u.getHost())&&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null&&u.getQuery()==null&&u.getFragment()==null&&(u.getPath()==null||u.getPath().isEmpty()||"/".equals(u.getPath()));}
 private void receive(WebView w,WebMessageCompat msg,Uri o,boolean main,JavaScriptReplyProxy reply){if(!active()||w!=owner||!main||!origin(o)||msg.getType()!=WebMessageCompat.TYPE_STRING||limit())return;
  ProductReaderSpeechProtocol.Request r=ProductReaderSpeechProtocol.parse(msg.getData(),nav,last);if(r==null){ProductReaderMediaProtocol.Request m=ProductReaderMediaProtocol.parse(msg.getData(),nav,last);if(m!=null){last=m.id;eventProxy=reply;receiveMedia(m,reply);}return;}last=r.id;eventProxy=reply;
  receiveSpeech(r,reply);
 }
 private void receiveSpeech(ProductReaderSpeechProtocol.Request r,JavaScriptReplyProxy reply){
  try{Object v=JSONObject.NULL;if(("speak".equals(r.op)||"silence".equals(r.op))&&!permitsSpeech(r.owner))throw new IllegalStateException("media owner");switch(r.op){case "status":v=port.status();break;case "speak":if(!session.speak(r.owner,r.id,r.text,r.voice,r.amount))throw new IllegalStateException("owner");break;case "silence":if(!session.silence(r.owner,r.id,r.amount))throw new IllegalStateException("owner");break;case "cancel":if(!session.cancel(r.owner))throw new IllegalStateException("owner");break;default:throw new IllegalStateException("op");}response(reply,r.id,true,v);}catch(RuntimeException|JSONException denied){try{response(reply,r.id,false,"READER_SPEECH_DENIED");}catch(JSONException ignored){}}
 }
 private boolean permitsSpeech(long owner){return exportOwner==0&&(mediaOwner==0||mediaOwner==owner);}
 private void receiveMedia(ProductReaderMediaProtocol.Request r,JavaScriptReplyProxy reply){try{switch(r.op){
 case "mediaState":setMedia(r);break;
 case "endMedia":if(!session.permits(r.owner)||mediaOwner!=0&&mediaOwner!=r.owner)throw new IllegalStateException("media owner");port.endMedia();mediaOwner=0;break;
 case "installVoice":installVoice(r.owner);break;
 case "exportWav":startExport(r);break;
 default:throw new IllegalStateException("op");}response(reply,r.id,true,JSONObject.NULL);}catch(RuntimeException|JSONException denied){try{response(reply,r.id,false,"READER_MEDIA_DENIED");}catch(JSONException ignored){}}}
 private void installVoice(long owner){if(!session.permits(owner)||session.active()||mediaOwner!=0&&mediaOwner!=owner||exportOwner!=0||!port.installVoice())throw new IllegalStateException("settings denied");}
 private void setMedia(ProductReaderMediaProtocol.Request r){if(!session.permits(r.owner)||mediaOwner!=0&&mediaOwner!=r.owner)throw new IllegalStateException("media owner");if(!r.playing&&mediaOwner==0)return;port.media(r);mediaOwner=r.owner;}
 private void startExport(ProductReaderMediaProtocol.Request r){if(!session.permits(r.owner)||session.active()||mediaOwner!=0||exportOwner!=0)throw new IllegalStateException("export owner");exportOwner=r.owner;exportRequest=r.id;try{port.exportWav(r.text,r.voice,r.title);}catch(RuntimeException e){exportOwner=0;exportRequest=0;throw e;}}
 void wavEvent(String state,String message){if(!active()||exportOwner==0||eventProxy==null||seq>=ProductReaderSpeechProtocol.MAX)return;long o=exportOwner,r=exportRequest;if("saved".equals(state)||"error".equals(state)||"cancelled".equals(state)){exportOwner=0;exportRequest=0;}try{post(eventProxy,new JSONObject().put("nav",nav).put("sequence",++seq).put("owner",o).put("request",r).put("wavState",state).put("message",message));}catch(RuntimeException|JSONException ignored){}}
 void transportEvent(String command){if(!active()||mediaOwner==0||eventProxy==null||seq>=ProductReaderSpeechProtocol.MAX)return;try{post(eventProxy,new JSONObject().put("nav",nav).put("sequence",++seq).put("owner",mediaOwner).put("transport",command));}catch(RuntimeException|JSONException ignored){}}
 private void event(long owner,long request,String type,int offset){if(!active()||eventProxy==null||seq>=ProductReaderSpeechProtocol.MAX)return;try{post(eventProxy,new JSONObject().put("nav",nav).put("sequence",++seq).put("owner",owner).put("utterance",request).put("type",type).put("offset",offset));}catch(RuntimeException|JSONException ignored){}}
 private void response(JavaScriptReplyProxy p,long n,boolean ok,Object value)throws JSONException{post(p,new JSONObject().put("nav",nav).put("id",n).put("ok",ok).put(ok?"value":"error",value));}
 private void post(JavaScriptReplyProxy p,JSONObject j){String s=j.toString();if(active()&&s.getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=65536)p.postMessage(s);}
}
