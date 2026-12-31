package org.brick.bookhaven.r13;
import android.net.Uri;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.atomic.AtomicInteger;
import lab.bookhaven.logical.ProductCatalogTransport;
import lab.bookhaven.logical.ProductCatalogWindow;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;
/** Authenticated main-frame transport for the one native catalog authority. */
final class ProductCatalogChannel {
    static final String OBJECT="BookhavenCatalogOwner";
    private static final int MAX_JSON=32768,MAX_REPLY=192*1024,MAX_PENDING=8;
    private final WebView view;private final String url,nav;private final UUID navId;private final ProductCatalogTransport port;
    private final ExecutorService work=Executors.newSingleThreadExecutor();private final AtomicInteger pending=new AtomicInteger();
    private boolean installed,started;private volatile boolean closed;private long last,rateStart=System.nanoTime();private int admitted;
    ProductCatalogChannel(WebView view,String url,ProductCatalogTransport port){this.view=view;this.url=url;this.port=port;nav=Uri.parse(url).getQueryParameter("updateNav");navId=UUID.fromString(nav);}
    boolean install(){if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)||!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER))return false;try{WebViewCompat.addWebMessageListener(view,OBJECT,Collections.singleton(SecureUpdateChannel.ORIGIN),this::receive);installed=true;return true;}catch(RuntimeException failure){return false;}}
    void started(String actual){if(started||!url.equals(actual)){close();return;}started=true;}
    private boolean active(){return !closed&&started&&installed&&url.equals(view.getUrl());}
    private static boolean origin(Uri u){return u!=null&&"https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(u.getHost())&&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null&&u.getQuery()==null&&u.getFragment()==null&&(u.getPath()==null||u.getPath().isEmpty()||"/".equals(u.getPath()));}
    private boolean limit(){long now=System.nanoTime();if(now-rateStart>=1000000000L){rateStart=now;admitted=0;}return ++admitted>128;}
    private static long whole(Object v,long max)throws Exception{if(!(v instanceof Number))throw new IllegalArgumentException("integer");double n=((Number)v).doubleValue();if(!Double.isFinite(n)||n<0||n>max||n!=Math.rint(n))throw new IllegalArgumentException("integer");return (long)n;}
    private static UUID uuid(Object value){if(!(value instanceof String)||!((String)value).matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))throw new IllegalArgumentException("UUID");return UUID.fromString((String)value);}
    private static final java.util.Map<String,Integer> ARITIES=operations();
    private static java.util.Map<String,Integer> operations(){java.util.Map<String,Integer> map=new java.util.HashMap<>();
        add(map,0,"catalogStatus","catalogPickLocal","catalogLegacyDemo","catalogLegacyRoomPreferences");
        add(map,1,"catalogMigrationInventoryFinish","catalogMigrationPlanSeal","catalogCloseSource","catalogCloseCbr","catalogMigrationFinish","libraryTranscript2Meta","libraryTranscript2Migrate");
        add(map,2,"catalogMigrationCommitEmpty","catalogMigrationCommit","catalogAuthorizeMigration","catalogMigrationInventoryBegin","catalogAbandonIncomplete","catalogCbrList","catalogMigrationRow","catalogStageLocal","catalogRecoverComplete","catalogList","catalogMigrationMedia","libraryTranscript2Start","libraryTranscript2Reset");
        add(map,3,"catalogMigrationPlanBegin","catalogCbrPage","catalogBookMetadata","catalogReaderRecord","catalogMigrationBegin","libraryTranscript2Read","libraryTranscript2ReadChunk","libraryTranscript2Cancel");
        add(map,4,"catalogImport","catalogMove","catalogRemove","catalogOpenSource","catalogOpenDerived","catalogOpenCbr","catalogOpenCover","catalogPickCover","libraryTranscript2Seal");
        add(map,5,"libraryTranscript2Open","libraryTranscript2Status","libraryTranscript2Close","libraryTranscript2Begin","libraryTranscript2Index","readWindow");
        add(map,6,"catalogProgress","catalogAssignCover","libraryTranscript2Push","libraryTranscriptMigrationOpen");
return Collections.unmodifiableMap(map);}
    private static void add(java.util.Map<String,Integer> map,int count,String... names){for(String name:names)if(map.put(name,count)!=null)throw new IllegalStateException("duplicate operation");}
    private static int arity(String op){Integer a=ARITIES.get(op);return a==null?-1:a;}
    private void receive(WebView w,WebMessageCompat message,Uri source,boolean main,JavaScriptReplyProxy reply){
        if(!active()||w!=view||!main||!origin(source)||limit())return;
        if(message.getType()==WebMessageCompat.TYPE_ARRAY_BUFFER){receiveUpload(message.getArrayBuffer(),reply);return;}
        if(message.getType()==WebMessageCompat.TYPE_STRING)receiveJson(message.getData(),reply);
    }
    private void receiveJson(String raw,JavaScriptReplyProxy reply){
        try{if(raw==null||raw.length()>MAX_JSON||raw.getBytes(StandardCharsets.UTF_8).length>MAX_JSON)return;ProductStrictJson.check(raw);JSONObject r=new JSONObject(raw);if(r.length()!=4||!nav.equals(r.opt("nav"))||!(r.opt("op") instanceof String)||!(r.opt("args") instanceof JSONArray))return;
            long id=whole(r.opt("id"),ProductCatalogWindow.MAX_SAFE);String op=r.getString("op");JSONArray args=r.getJSONArray("args");if(id<=last||arity(op)!=args.length())return;last=id;
            if("readWindow".equals(op)){try{read(id,args,reply);}catch(Exception denied){error(reply,id,"CATALOG_DENIED");}return;}enqueue(id,reply,false,op,()->port.invoke(op,args));
        }catch(Exception denied){/* No request identity exposed for malformed input. */}
    }
    private void receiveUpload(byte[] bytes,JavaScriptReplyProxy reply){try{ProductCatalogFrame.Decoded d=ProductCatalogFrame.decode(bytes,ProductCatalogFrame.UPLOAD);if(!navId.equals(d.nav)||d.request<=last||!"migration".equals(d.window.purpose))return;last=d.request;enqueue(d.request,reply,false,"",()->port.appendWindow(d.window));}catch(Exception denied){}}
    private void read(long id,JSONArray args,JavaScriptReplyProxy reply)throws Exception{
        Object p=args.get(0);if(!"original".equals(p)&&!"transcript".equals(p)&&!"derived".equals(p)&&!"comicPage".equals(p)&&!"cover".equals(p))throw new IllegalArgumentException("purpose");String purpose=(String)p;UUID handle=uuid(args.get(1));long revision=whole(args.get(2),ProductCatalogWindow.MAX_SAFE),offset=whole(args.get(3),ProductCatalogWindow.MAX_SAFE);int count=(int)whole(args.get(4),ProductCatalogWindow.MAX_WINDOW);if(count<1||offset>ProductCatalogWindow.MAX_SAFE-count)throw new IllegalArgumentException("range");
        enqueue(id,reply,true,"",()->{ProductCatalogWindow w=port.readWindow(purpose,handle,revision,offset,count);if(!matches(w,purpose,handle,revision,offset,count)){if(w!=null)port.retireWindow(w);throw new IllegalStateException("window mismatch");}return w;});
    }
    private static boolean matches(ProductCatalogWindow w,String p,UUID h,long rev,long off,int count){return w!=null&&p.equals(w.purpose)&&h.equals(w.handle)&&rev==w.revision&&off==w.offset&&count==w.length();}
    interface Work{Object run()throws Exception;}
    private void enqueue(long id,JavaScriptReplyProxy reply,boolean binary,String operation,Work job){
        if(closed){error(reply,id,"CATALOG_CLOSED");return;}if(pending.incrementAndGet()>MAX_PENDING){pending.decrementAndGet();error(reply,id,"CATALOG_BUSY");return;}
        try{work.execute(()->execute(id,reply,binary,operation,job));}catch(RejectedExecutionException denied){pending.decrementAndGet();error(reply,id,"CATALOG_CLOSED");}
    }
    private boolean completeOnUi(Runnable response){if(view.post(()->{try{response.run();}finally{pending.decrementAndGet();}}))return true;pending.decrementAndGet();return false;}
    private void execute(long id,JavaScriptReplyProxy reply,boolean binary,String operation,Work job){
        if(closed){pending.decrementAndGet();return;}
        try{Object result=job.run();if(binary){if(!(result instanceof ProductCatalogWindow))throw new IllegalStateException("binary result");ProductCatalogWindow w=(ProductCatalogWindow)result;postWindow(reply,id,w);}else{if(result instanceof ProductCatalogWindow)throw new IllegalStateException("JSON result");completeOnUi(()->respond(reply,id,result));}}
        catch(Exception denied){completeOnUi(()->error(reply,id,ProductImportDenial.operationDenial(operation,denied)));}
    }
    private void postWindow(JavaScriptReplyProxy reply,long id,ProductCatalogWindow w){try{byte[] frame=ProductCatalogFrame.encode(navId,id,w,ProductCatalogFrame.READ);if(!completeOnUi(()->deliver(reply,id,w,frame)))port.retireWindow(w);}catch(RuntimeException denied){port.retireWindow(w);throw denied;}}
    private void deliver(JavaScriptReplyProxy reply,long id,ProductCatalogWindow w,byte[] frame){boolean delivered=false;try{if(active())delivered=port.deliverWindow(w,()->reply.postMessage(frame));}catch(RuntimeException denied){}finally{if(!delivered)port.retireWindow(w);}if(!delivered)error(reply,id,"CATALOG_REVOKED");}
    private void respond(JavaScriptReplyProxy reply,long id,Object result){if(!active())return;try{String raw=new JSONObject().put("nav",nav).put("id",id).put("ok",true).put("value",result==null?JSONObject.NULL:result).toString();if(raw.getBytes(StandardCharsets.UTF_8).length>MAX_REPLY){error(reply,id,"CATALOG_REPLY_LIMIT");return;}reply.postMessage(raw);}catch(Exception denied){error(reply,id,"CATALOG_DENIED");}}
    private void error(JavaScriptReplyProxy reply,long id,String code){if(!active())return;try{reply.postMessage(new JSONObject().put("nav",nav).put("id",id).put("ok",false).put("error",code).toString());}catch(RuntimeException|JSONException ignored){}}
    void close(){if(closed)return;closed=true;try{port.revokeDocument();}catch(RuntimeException ignored){}if(installed)try{WebViewCompat.removeWebMessageListener(view,OBJECT);}catch(RuntimeException ignored){}installed=false;try{work.execute(()->{try{port.close();}catch(Exception ignored){}});}catch(RejectedExecutionException ignored){}work.shutdown();}
}
