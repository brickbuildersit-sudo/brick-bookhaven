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
import java.nio.file.*;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.security.*;
import android.util.Base64;


/** Permissionless isolated synthetic 18-page corpus; no production bridge/owner. */
public final class RangeSealActivity extends Activity {
    static final String PKG="org.brick.bookhaven.rangedseal64lab",ORIGIN="https://appassets.androidplatform.net",OBJECT="BookhavenRangedSeal",TAG="BH_RANGE_SEAL";
    static final String SHA=RangeFixture64.SHA;
    static final int SIZE=RangeFixture64.TOTAL,PAGES=4;
    private final String nonce=UUID.randomUUID().toString(), url=ORIGIN+"/prototype/index.html?nav="+nonce;
    private final ExecutorService queue=Executors.newSingleThreadExecutor();
    private WebView web;private NativeChunkStore store;private ProductPdfLease source;private boolean started,busy;private volatile boolean active,closed;private long lastId;
    private static final Object SOURCE_LOCK=new Object();
    private String readToken;private int readPage,readEpoch,readNext;private long readTotal;
    private final java.util.concurrent.atomic.AtomicLong rangeBytes=new java.util.concurrent.atomic.AtomicLong();
    private final java.util.concurrent.atomic.AtomicInteger rangeRequests=new java.util.concurrent.atomic.AtomicInteger();
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);TextView boot=new TextView(this);boot.setText("Preparing isolated native OCR fixture");setContentView(boot);
        if(!PKG.equals(getPackageName())){boot.setText("Wrong lab package");return;}
        queue.execute(()->{try{prepare();runOnUiThread(()->{if(!closed)startWeb();});}catch(Exception failure){android.util.Log.e(TAG,"FAIL source setup",failure);runOnUiThread(()->boot.setText("OCR_NATIVE_FAIL source"));}});
    }
    private void prepare()throws Exception{
        File parent=getNoBackupFilesDir().getCanonicalFile(),root=new File(parent,"ranged-seal64-only");
        if(!root.isDirectory()&&!root.mkdir())throw new IOException("Fixture root");
        root=root.getCanonicalFile();File pdf=createSource(root);
        source=ProductPdfLease.prove(root,pdf,id("entry"),id("incarnation"),id("source"),SIZE,SHA);
        if(source.pages!=PAGES)throw new IOException("Physical page count");
        // Explicit single synthetic fixture reservation, not a product-wide transcript quota.
        long quota=Math.min(4L*1024*1024,new android.os.StatFs(root.getPath()).getAvailableBytes());
        store=NativeChunkStore.open(new File(root,"ranged.sqlite"),source,quota);
        android.util.Log.i(TAG,"NATIVE_SOURCE "+SHA+" pages="+source.pages+" bytes="+source.bytes);
    }
    private boolean exact(File root,File f)throws IOException{return f.getCanonicalFile().equals(f.getAbsoluteFile())&&root.equals(f.getCanonicalFile().getParentFile())&&Files.isRegularFile(f.toPath(),LinkOption.NOFOLLOW_LINKS);}
    private boolean good(File f)throws Exception{
        if(f.length()!=SIZE)return false;
        try(InputStream in=new FileInputStream(f)){MessageDigest d=MessageDigest.getInstance("SHA-256");byte[] b=new byte[32768];int n;while((n=in.read(b))!=-1){if(n==0)throw new IOException("Source proof read");d.update(b,0,n);}return SHA.equals(ProductPdfLease.hex(d.digest()));}
    }
    private void write(FileChannel out,byte[] b,int len)throws IOException{
        ByteBuffer v=ByteBuffer.wrap(b,0,len);while(v.hasRemaining()){if(Thread.currentThread().isInterrupted())throw new InterruptedIOException("Fixture cancelled");if(out.write(v)<=0)throw new IOException("Fixture write stalled");}
    }
    private File createSource(File root)throws Exception{
        synchronized(SOURCE_LOCK){
            File pdf=new File(root,"range.pdf"),stage=new File(root,"range.stage");
            if(Files.exists(pdf.toPath(),LinkOption.NOFOLLOW_LINKS)){if(!exact(root,pdf)||Files.exists(stage.toPath(),LinkOption.NOFOLLOW_LINKS))throw new IOException("Published source conflict");return pdf;}
            if(Files.exists(stage.toPath(),LinkOption.NOFOLLOW_LINKS)){
                if(!exact(root,stage))throw new IOException("Invalid synthetic stage");
                if(good(stage)){if(!stage.renameTo(pdf))throw new IOException("Stage publication");return pdf;}
                if(!stage.delete())throw new IOException("Synthetic stage cleanup");
            }
            long bytes=RangeFixture64.FILLER;
            try(FileChannel out=FileChannel.open(stage.toPath(),StandardOpenOption.CREATE_NEW,StandardOpenOption.WRITE,LinkOption.NOFOLLOW_LINKS)){
                for(String chunk:RangeFixture64.PREFIX){byte[] b=Base64.decode(chunk,Base64.NO_WRAP);bytes+=b.length;write(out,b,b.length);}
                byte[] b=new byte[32768];Arrays.fill(b,(byte)' ');int left=RangeFixture64.FILLER;
                while(left>0){int size=Math.min(left,b.length);write(out,b,size);left-=size;}
                for(String chunk:RangeFixture64.SUFFIX){b=Base64.decode(chunk,Base64.NO_WRAP);bytes+=b.length;write(out,b,b.length);}
                if(bytes!=SIZE)throw new IOException("Encoded source length");out.force(true);
            }
            if(!exact(root,stage)||!good(stage)||Files.exists(pdf.toPath(),LinkOption.NOFOLLOW_LINKS)||!stage.renameTo(pdf))throw new IOException("Source publication");return pdf;
        }
    }
    private UUID id(String kind){return UUID.nameUUIDFromBytes((PKG+":"+kind).getBytes(StandardCharsets.UTF_8));}
    private void fail(String reason){TextView t=new TextView(this);t.setText("OCR_NATIVE_FAIL "+reason);setContentView(t);active=false;android.util.Log.e(TAG,"FAIL "+reason);}
    private void startWeb(){
        if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){fail("secure port unavailable");return;}
        web=new WebView(this);WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(false);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setBlockNetworkLoads(true);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSupportMultipleWindows(false);WebView.setWebContentsDebuggingEnabled(false);
        web.setWebChromeClient(new WebChromeClient(){@Override public boolean onConsoleMessage(ConsoleMessage m){String msg=m.message();if(msg.length()<3500&&msg.matches("BH_RANGE_SYNTH (READY|CHECKPOINT|COMMIT|PAUSED|PERSIST_PAGE|PERSISTENCE|FAIL|RANGE_STATS|RANGE_NEGATIVES|RANGE_POSITIVE|RANGE_FETCH) .+"))android.util.Log.i("BH_RANGE_SYNTH",msg);return true;}});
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
            String raw=msg.getData();if(raw==null||raw.length()>NativeChunkStore.WIRE_BYTES||raw.getBytes(StandardCharsets.UTF_8).length>NativeChunkStore.WIRE_BYTES)return;StrictJson.check(raw);
            JSONObject request=new JSONObject(raw);Object i=request.opt("id"),o=request.opt("op"),n=request.opt("nav"),a=request.opt("args");
            if(request.length()!=4||!(i instanceof Integer)||!(o instanceof String)||!nonce.equals(n)||!(a instanceof JSONArray))return;
            int id=(Integer)i;if(id<=lastId)return;lastId=id;if(busy){respond(reply,id,false,"BUSY");return;}busy=true;
            queue.execute(()->{Object result;boolean ok;try{result=invoke((String)o,(JSONArray)a);ok=true;}catch(Exception failure){android.util.Log.e(TAG,"DENY operation "+o,failure);result="DENIED";ok=false;}final Object value=result;final boolean success=ok;runOnUiThread(()->{busy=false;if(active&&!closed)respond(reply,id,success,value);});});
        }catch(Exception ignored){}
    }
    private void respond(JavaScriptReplyProxy reply,int id,boolean ok,Object value){
        try{String raw=new JSONObject().put("nav",nonce).put("id",id).put("ok",ok).put(ok?"value":"error",value==null?JSONObject.NULL:value).toString();if(raw.getBytes(StandardCharsets.UTF_8).length<=NativeChunkStore.WIRE_BYTES)reply.postMessage(raw);}catch(Exception ignored){}
    }
    private int number(JSONArray a,int p,int low,int high)throws Exception{Object v=a.get(p);if(!(v instanceof Integer)||(Integer)v<low||(Integer)v>high)throw new IOException("Number bound");return (Integer)v;}
    private String string(JSONArray a,int p)throws Exception{Object v=a.get(p);if(!(v instanceof String))throw new IOException("String required");return (String)v;}
    private void arity(JSONArray args,int expected)throws IOException{if(args.length()!=expected)throw new IOException("Arity");}
    private Object invoke(String op,JSONArray args)throws Exception{
        switch(op){
            case "proof":arity(args,0);return new JSONObject().put("sha",source.sha).put("total",source.pages).put("size",source.bytes).put("epoch",store.metadata().epoch);
            case "start":arity(args,2);store.start(number(args,0,1,Integer.MAX_VALUE),string(args,1));return meta();
            case "meta":arity(args,0);return meta();
            case "beginPage":{
                arity(args,4);int epoch=number(args,0,1,Integer.MAX_VALUE),page=number(args,1,1,PAGES),total=number(args,2,1,Integer.MAX_VALUE);
                NativeChunkStore.Begin b=store.begin(epoch,page,total,string(args,3));
                return new JSONObject().put("token",b.token==null?JSONObject.NULL:b.token).put("receipt",b.receipt==null?JSONObject.NULL:b.receipt);
            }
            case "push":{
                arity(args,5);int epoch=number(args,0,1,Integer.MAX_VALUE),idx=number(args,2,0,Integer.MAX_VALUE);String encoded=string(args,3);
                if(encoded.length()>14668)throw new IOException("Chunk base64 bound");
                byte[] data=Base64.decode(encoded,Base64.NO_WRAP);if(!Base64.encodeToString(data,Base64.NO_WRAP).equals(encoded))throw new IOException("Canonical base64");
                return store.push(epoch,string(args,1),idx,data,string(args,4));
            }
            case "seal":{
                arity(args,3);NativeChunkStore.Sealed r=store.seal(number(args,0,1,Integer.MAX_VALUE),string(args,1),string(args,2));
                android.util.Log.i(TAG,"NATIVE_SEAL page="+r.page+" bytes="+r.total+" digest="+r.digest+" receipt="+r.receipt);
                return new JSONObject().put("page",r.page).put("total",r.total).put("digest",r.digest).put("receipt",r.receipt).put("meta",meta());
            }
            case "openRead":{
                arity(args,2);int epoch=number(args,0,1,Integer.MAX_VALUE),page=number(args,1,1,PAGES);
                NativeChunkStore.Head h=store.metadata();if(page>h.done)return JSONObject.NULL;
                NativeChunkStore.Sealed r=store.read(epoch,page);readToken=UUID.randomUUID().toString();readPage=page;readEpoch=epoch;readNext=0;readTotal=r.total;
                return new JSONObject().put("token",readToken).put("bytes",r.total).put("digest",r.digest).put("receipt",r.receipt);
            }
            case "readChunk":{
                arity(args,2);int idx=number(args,1,0,Integer.MAX_VALUE);if(readToken==null||!readToken.equals(string(args,0))||idx!=readNext)throw new IOException("Read session");
                byte[] chunk=store.readChunk(readEpoch,readPage,idx);readNext++;if((long)readNext*NativeChunkStore.CHUNK_BYTES>=readTotal)readToken=null;
                return Base64.encodeToString(chunk,Base64.NO_WRAP);
            }
            case "rangeStats":arity(args,0);return new JSONObject().put("bytes",rangeBytes.get()).put("requests",rangeRequests.get());
            default:throw new IOException("Operation denied");
        }
    }
    private Object meta()throws Exception{
        NativeChunkStore.Head h=store.metadata();if(!h.started)return JSONObject.NULL;
        return new JSONObject().put("schema",2).put("total",source.pages).put("size",source.bytes).put("done",h.done)
            .put("textPages",new JSONArray(store.index(h.epoch,false,1,128))).put("emptyPages",h.done-h.text).put("charCount",h.chars)
            .put("language",h.language).put("detectedLanguage",h.detected).put("status",h.done<source.pages?"paused":h.text>0?"ready":"no-text")
            .put("ocrPages",new JSONArray(store.index(h.epoch,true,1,128))).put("ocrAttemptedPages",h.attempted).put("ocrLowConfidencePages",h.low)
            .put("ocrUnknown",h.unknown).put("receipt",h.receipt).put("epoch",h.epoch);
    }
    private WebResourceResponse ranged(WebResourceRequest r)throws IOException{
        if(!active||closed||r.isForMainFrame()||source==null)throw new IOException("Range owner");
        LocalRangeHeader range=LocalRangeHeader.parse(r.getRequestHeaders(),source.bytes,ProductPdfLease.WINDOW);
        long start=range.start;int count=range.count;long end=start+count-1;
        InputStream leased=source.window(start,(int)count);int sequence=rangeRequests.incrementAndGet();
        android.util.Log.i(TAG,"RANGE_OPEN seq="+sequence+" offset="+start+" requested="+count);
        InputStream observed=new FilterInputStream(leased){long n;boolean logged;
            private boolean firstRead;
            private void readStarted(){if(!firstRead){firstRead=true;android.util.Log.i(TAG,"RANGE_READ seq="+sequence);}}
            @Override public long skip(long count)throws IOException{
                if(count==0)return 0;
                android.util.Log.i(TAG,"RANGE_SKIP_DENIED seq="+sequence+" requested="+count);
                throw new IOException("Already-offset range cannot be skipped");
            }
            private void observe(){if(!logged){logged=true;rangeBytes.addAndGet(n);android.util.Log.i(TAG,"RANGE_SERVED seq="+sequence+" offset="+start+" requested="+count+" bytes="+n);}}
            @Override public int read()throws IOException{readStarted();int b=super.read();if(b<0)observe();else if(++n==count)observe();return b;}
            @Override public int read(byte[] b,int off,int len)throws IOException{if(len>0)readStarted();int got=super.read(b,off,len);if(got<0)observe();else {n+=got;if(n==count)observe();}return got;}
            @Override public void close()throws IOException{try{super.close();}finally{observe();android.util.Log.i(TAG,"RANGE_CLOSE seq="+sequence+" bytes="+n);}}
        };
        Map<String,String> headers=new HashMap<>();headers.put("Content-Range","bytes "+start+"-"+end+"/"+source.bytes);headers.put("Content-Length",String.valueOf(count));headers.put("Accept-Ranges","bytes");headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");
        return new WebResourceResponse("application/pdf",null,206,"Partial Content",headers,observed);
    }
    private WebResourceResponse denied(){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(new byte[0]));}
    private WebResourceResponse resource(WebResourceRequest r){
        Uri u=r.getUrl();String path=u.getPath();if(!"GET".equals(r.getMethod())||!"https".equals(u.getScheme())||!"appassets.androidplatform.net".equals(u.getHost())||u.getUserInfo()!=null||(u.getPort()!=-1&&u.getPort()!=443)||path==null||!path.equals(u.getEncodedPath())||path.contains("..")||path.contains("//")||u.getFragment()!=null)return denied();
        if(u.getQuery()!=null&&!url.equals(u.toString())||r.isForMainFrame()&&!url.equals(u.toString()))return denied();
        if(path.equals("/__native_pdf/"+nonce)){try{return ranged(r);}catch(Exception denied){return denied();}}
        if(!path.matches("/(?:prototype|fixtures)/[A-Za-z0-9_./-]+"))return denied();
        try{
            String mime=path.endsWith(".html")?"text/html":path.endsWith(".mjs")||path.endsWith(".js")?"application/javascript":path.endsWith(".pdf")?"application/pdf":path.endsWith(".wasm")?"application/wasm":path.endsWith(".json")?"application/json":"application/octet-stream";
            Map<String,String> headers=new HashMap<>();headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");
            headers.put("Content-Security-Policy","default-src 'none'; script-src 'self'"+(path.equals("/prototype/vendor/ocr/worker.min.js")?" 'wasm-unsafe-eval'":"")+"; worker-src 'self' blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; frame-src none; object-src none; base-uri none; form-action none");
            return new WebResourceResponse(mime,mime.startsWith("text/")||mime.equals("application/javascript")?"UTF-8":null,200,"OK",headers,getAssets().open(path.substring(1)));
        }catch(Exception e){return denied();}
    }
    @Override public void onDestroy(){active=false;closed=true;if(web!=null){WebViewCompat.removeWebMessageListener(web,OBJECT);web.destroy();}queue.execute(()->{if(store!=null)store.close();if(source!=null)try{source.close();}catch(IOException ignored){}});queue.shutdown();super.onDestroy();}
}
