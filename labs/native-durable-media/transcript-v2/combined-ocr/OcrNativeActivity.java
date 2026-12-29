package org.brick.bookhaven.r13;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.net.Uri;
import android.net.http.SslError;
import android.graphics.Bitmap;
import android.widget.TextView;
import android.widget.FrameLayout;
import android.graphics.Insets;
import android.os.Build;
import android.view.WindowInsets;
import androidx.webkit.*;
import org.json.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import java.nio.charset.StandardCharsets;
import lab.bookhaven.transcript.TranscriptV2;
import static lab.bookhaven.transcript.TranscriptV2.*;

/** Permissionless isolated synthetic 18-page corpus; no production bridge/owner. */
public final class OcrNativeActivity extends Activity {
    static final String PKG="org.brick.bookhaven.ocrnativev2lab",ORIGIN="https://appassets.androidplatform.net",OBJECT="BookhavenOcrFixture",TAG="BH_OCR_NATIVE";
    static final String SHA="fd6be46baa4fb552d27f1578aaaae5cffb571496a4da73c97b6e031a1a188296";
    static final int SIZE=423981, PAGES=18;
    private final String nonce=UUID.randomUUID().toString(), url=ORIGIN+"/prototype/index.html?nav="+nonce;
    private final ExecutorService queue=Executors.newSingleThreadExecutor();
    private WebView web;private TranscriptSqlite store;private Owner source;private boolean started,active,closed,busy;private long lastId;
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);TextView boot=new TextView(this);boot.setText("Preparing isolated native OCR fixture");setContentView(boot);
        if(!PKG.equals(getPackageName())){boot.setText("Wrong lab package");return;}
        queue.execute(()->{try{prepare();runOnUiThread(()->{if(!closed)startWeb();});}catch(Exception failure){android.util.Log.e(TAG,"FAIL source setup",failure);runOnUiThread(()->boot.setText("OCR_NATIVE_FAIL source"));}});
    }
    private void prepare()throws IOException{
        File parent=getNoBackupFilesDir().getCanonicalFile(),root=new File(parent,"ocr-native-v2-only");
        if(!root.isDirectory()&&!root.mkdir())throw new IOException("Fixture root");
        root=root.getCanonicalFile();File pdf=new File(root,"corpus.pdf");
        if(!pdf.exists()){
            File stage=new File(root,"corpus.stage");if(stage.exists())throw new IOException("Unresolved source stage");
            try(InputStream input=getAssets().open("fixtures/ocr-corpus.pdf");FileOutputStream out=new FileOutputStream(stage)){
                byte[] buffer=new byte[32768];int n,total=0;
                while((n=input.read(buffer))!=-1){if(n==0||(total+=n)>SIZE)throw new IOException("Source bound");out.write(buffer,0,n);}
                if(total!=SIZE)throw new IOException("Source size");out.getFD().sync();
            }
            try(InputStream input=new FileInputStream(stage)){if(!SHA.equals(NativePdfProof.hash(input,SIZE)))throw new IOException("Source digest");}
            if(!stage.renameTo(pdf))throw new IOException("Source publication");
        }
        source=NativePdfProof.prove(root,pdf,id("entry"),id("incarnation"),id("source"),SIZE,SHA);
        if(source.total!=PAGES)throw new IOException("Physical page count");
        String schema;
        try(InputStream input=getAssets().open("normalized-schema.sql");ByteArrayOutputStream bytes=new ByteArrayOutputStream()){
            byte[] buffer=new byte[4096];int n;while((n=input.read(buffer))!=-1){if(n==0||bytes.size()+n>16384)throw new IOException("Schema bound");bytes.write(buffer,0,n);}schema=bytes.toString("UTF-8");
        }
        store=TranscriptSqlite.open(new File(root,"transcript.sqlite"),source,schema);
        android.util.Log.i(TAG,"NATIVE_SOURCE "+SHA+" pages="+source.total+" bytes="+source.size);
    }
    private UUID id(String kind){return UUID.nameUUIDFromBytes((PKG+":"+kind).getBytes(StandardCharsets.UTF_8));}
    private void fail(String reason){TextView t=new TextView(this);t.setText("OCR_NATIVE_FAIL "+reason);setContentView(t);active=false;android.util.Log.e(TAG,"FAIL "+reason);}
    private void startWeb(){
        if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){fail("secure port unavailable");return;}
        web=new WebView(this);WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(false);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setBlockNetworkLoads(true);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSupportMultipleWindows(false);WebView.setWebContentsDebuggingEnabled(false);
        web.setWebChromeClient(new WebChromeClient(){@Override public boolean onConsoleMessage(ConsoleMessage m){String msg=m.message();if(msg.length()<3500&&msg.matches("BH_OCR_SYNTH (READY|CHECKPOINT|PAGE|CONTROL|SUMMARY|CANCEL|COMMIT|PAUSED|PERSIST_PAGE|PERSISTENCE|FAIL) .+"))android.util.Log.i("BH_OCR_SYNTH",msg);return true;}});
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){return resource(r);}
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return r.isForMainFrame()&&!url.equals(r.getUrl().toString());}
            @Override public void onPageStarted(WebView v,String u,Bitmap b){if(started||!url.equals(u)){active=false;closed=true;}else started=true;}
            @Override public void onPageFinished(WebView v,String u){if(started&&!closed&&url.equals(u)){active=true;v.evaluateJavascript("window.__bhNativeReady=true;window.dispatchEvent(new Event('bh-native-ready'));",null);}}
            @Override public void onReceivedSslError(WebView v,SslErrorHandler h,SslError e){h.cancel();}
        });
        WebViewCompat.addWebMessageListener(web,OBJECT,Collections.singleton(ORIGIN),this::receive);
        if(Build.VERSION.SDK_INT>=30)getWindow().setDecorFitsSystemWindows(false);
        FrameLayout frame=new FrameLayout(this);frame.setBackgroundColor(0xff17100e);
        frame.setOnApplyWindowInsetsListener((c,insets)->{if(Build.VERSION.SDK_INT>=30){Insets b=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());c.setPadding(b.left,b.top,b.right,b.bottom);}else c.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets;});
        frame.addView(web,new FrameLayout.LayoutParams(-1,-1));setContentView(frame);frame.requestApplyInsets();web.loadUrl(url);
    }
    private boolean exactOrigin(Uri u){return u!=null&&"https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(u.getHost())&&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null&&u.getQuery()==null&&u.getFragment()==null&&(u.getPath()==null||u.getPath().isEmpty()||"/".equals(u.getPath()));}
    private void receive(WebView view,WebMessageCompat msg,Uri origin,boolean main,JavaScriptReplyProxy reply){
        if(!active||closed||view!=web||!main||!exactOrigin(origin)||msg.getType()!=WebMessageCompat.TYPE_STRING)return;
        try{
            String raw=msg.getData();if(raw==null||raw.length()>MAX_RECORD_BYTES||raw.getBytes(StandardCharsets.UTF_8).length>MAX_RECORD_BYTES)return;StrictJson.check(raw);
            JSONObject request=new JSONObject(raw);Object i=request.opt("id"),o=request.opt("op"),n=request.opt("nav"),a=request.opt("args");
            if(request.length()!=4||!(i instanceof Integer)||!(o instanceof String)||!nonce.equals(n)||!(a instanceof JSONArray))return;
            int id=(Integer)i;if(id<=lastId)return;lastId=id;if(busy){respond(reply,id,false,"BUSY");return;}busy=true;
            queue.execute(()->{Object result;boolean ok;try{result=invoke((String)o,(JSONArray)a);ok=true;}catch(Exception failure){android.util.Log.e(TAG,"DENY operation "+o,failure);result="DENIED";ok=false;}final Object value=result;final boolean success=ok;runOnUiThread(()->{busy=false;if(active&&!closed)respond(reply,id,success,value);});});
        }catch(Exception ignored){}
    }
    private void respond(JavaScriptReplyProxy reply,int id,boolean ok,Object value){
        try{String raw=new JSONObject().put("nav",nonce).put("id",id).put("ok",ok).put(ok?"value":"error",value==null?JSONObject.NULL:value).toString();if(raw.getBytes(StandardCharsets.UTF_8).length<=MAX_RECORD_BYTES)reply.postMessage(raw);}catch(Exception ignored){}
    }
    private int number(JSONArray a,int p,int low,int high)throws Exception{Object v=a.get(p);if(!(v instanceof Integer)||(Integer)v<low||(Integer)v>high)throw new IOException("Number bound");return (Integer)v;}
    private String string(JSONArray a,int p)throws Exception{Object v=a.get(p);if(!(v instanceof String))throw new IOException("String required");return (String)v;}
    private void arity(JSONArray args,int expected)throws IOException{if(args.length()!=expected)throw new IOException("Arity");}
    private Object invoke(String op,JSONArray args)throws Exception{
        switch(op){
            case "proof":arity(args,0);return new JSONObject().put("sha",source.sha).put("total",source.total).put("size",source.size);
            case "begin":arity(args,1);store.begin(source,string(args,0));return meta();
            case "meta":arity(args,0);return meta();
            case "commit":{
                arity(args,4);int p=number(args,0,1,PAGES);String raw=string(args,1),detected=string(args,2),prev=string(args,3);
                TranscriptSqlite.Record r=store.commit(source,p,raw,detected,prev);
                android.util.Log.i(TAG,"NATIVE_COMMIT page="+p+" receipt="+r.receipt);
                return new JSONObject().put("receipt",r.receipt).put("meta",meta());
            }
            case "read":{
                arity(args,1);int p=number(args,0,1,PAGES);Cursor cur=store.metadata(source);if(cur==null||p>cur.done)return JSONObject.NULL;
                TranscriptSqlite.Record r=store.read(source,p);return new JSONObject().put("document",r.document).put("receipt",r.receipt);
            }
            default:throw new IOException("Operation denied");
        }
    }
    private Object meta()throws Exception{
        Cursor c=store.metadata(source);if(c==null)return JSONObject.NULL;
        String receipt=c.done==0?"":store.read(source,c.done).receipt;
        return new JSONObject().put("schema",2).put("total",source.total).put("size",source.size).put("done",c.done).put("textPages",new JSONArray(store.index(source,false,1,128))).put("emptyPages",c.emptyPages)
            .put("charCount",c.chars).put("language",c.language).put("detectedLanguage",c.detectedLanguage).put("status",c.status==Status.PREPARING?"paused":c.status==Status.READY?"ready":"no-text")
            .put("ocrPages",new JSONArray(store.index(source,true,1,128))).put("ocrAttemptedPages",c.attempted).put("ocrLowConfidencePages",c.lowConfidence).put("ocrUnknown",c.unknownConfidence).put("receipt",receipt);
    }
    private WebResourceResponse denied(){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(new byte[0]));}
    private WebResourceResponse resource(WebResourceRequest r){
        Uri u=r.getUrl();String path=u.getPath();if(!"GET".equals(r.getMethod())||!"https".equals(u.getScheme())||!"appassets.androidplatform.net".equals(u.getHost())||u.getUserInfo()!=null||(u.getPort()!=-1&&u.getPort()!=443)||path==null||!path.equals(u.getEncodedPath())||path.contains("..")||path.contains("//")||u.getFragment()!=null)return denied();
        if(u.getQuery()!=null&&!url.equals(u.toString())||r.isForMainFrame()&&!url.equals(u.toString()))return denied();
        if(!path.matches("/(?:prototype|fixtures)/[A-Za-z0-9_./-]+"))return denied();
        try{
            String mime=path.endsWith(".html")?"text/html":path.endsWith(".mjs")||path.endsWith(".js")?"application/javascript":path.endsWith(".pdf")?"application/pdf":path.endsWith(".wasm")?"application/wasm":path.endsWith(".json")?"application/json":"application/octet-stream";
            Map<String,String> headers=new HashMap<>();headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");
            headers.put("Content-Security-Policy","default-src 'none'; script-src 'self'"+(path.equals("/prototype/vendor/ocr/worker.min.js")?" 'wasm-unsafe-eval'":"")+"; worker-src 'self' blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; frame-src none; object-src none; base-uri none; form-action none");
            return new WebResourceResponse(mime,mime.startsWith("text/")||mime.equals("application/javascript")?"UTF-8":null,200,"OK",headers,getAssets().open(path.substring(1)));
        }catch(Exception e){return denied();}
    }
    @Override public void onDestroy(){active=false;closed=true;if(web!=null){WebViewCompat.removeWebMessageListener(web,OBJECT);web.destroy();}queue.execute(()->{if(store!=null)store.close();});queue.shutdown();super.onDestroy();}
}
