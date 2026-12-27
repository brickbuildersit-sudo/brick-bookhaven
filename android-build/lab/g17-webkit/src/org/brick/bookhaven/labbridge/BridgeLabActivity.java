package org.brick.bookhaven.labbridge;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.graphics.Bitmap;
import android.net.Uri;
import android.net.http.SslError;
import android.widget.TextView;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/** Lab fixture only; neither production origin nor real native services are contacted. */
public final class BridgeLabActivity extends Activity {
    private WebView web;private SecureLabBridge bridge;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);web=new WebView(this);bridge=new SecureLabBridge(web);
        WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setBlockNetworkLoads(true);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSupportMultipleWindows(false);
        WebView.setWebContentsDebuggingEnabled(false);
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){return fixture(req);}
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){return req.isForMainFrame()&&!bridge.permittedMainUrl(req.getUrl().toString());}
            @Override public void onPageStarted(WebView view,String url,Bitmap icon){bridge.started(url);}
            @Override public void onPageFinished(WebView view,String url){bridge.finished(url);}
            @Override public void onReceivedSslError(WebView view,SslErrorHandler handler,SslError error){handler.cancel();}
        });
        if(!bridge.install(getIntent().getBooleanExtra("forceUnsupported",false))){
            TextView t=new TextView(this);t.setText("Bridge unavailable — fail closed");setContentView(t);return;
        }
        setContentView(web);bridge.navigate(1);
    }
    private WebResourceResponse fixture(WebResourceRequest req){
        Uri u=req.getUrl();String scheme=u.getScheme(),host=u.getHost(),path=u.getPath();
        if(!"GET".equals(req.getMethod())||!"https".equals(scheme)||u.getUserInfo()!=null||(u.getPort()!=-1&&u.getPort()!=443))return denied();
        boolean same="appassets.androidplatform.net".equals(host),other="synthetic.invalid".equals(host);
        if(!same&&!other)return denied();
        if(other&&req.isForMainFrame())return denied();
        String file=fixtureName(path,same);
        if(file==null)return denied();
        try{
            Map<String,String> headers=new HashMap<>();headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");
            // Deliberately allow only these synthetic test iframes; production remains frame-src none.
            headers.put("Content-Security-Policy","default-src 'none'; script-src 'self'; frame-src https://appassets.androidplatform.net https://synthetic.invalid; base-uri 'none'; object-src 'none'; connect-src 'none'");
            return new WebResourceResponse(file.endsWith(".js")?"application/javascript":"text/html","UTF-8",200,"OK",headers,getAssets().open(file));
        }catch(IOException unavailable){return denied();}
    }
    private static String fixtureName(String path,boolean same){
        if(same&&"/lab.html".equals(path))return "lab.html";
        if(same&&"/lab.js".equals(path))return "lab.js";
        if("/child.html".equals(path))return "child.html";
        if("/child.js".equals(path))return "child.js";
        return null;
    }
    private static WebResourceResponse denied(){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",java.util.Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream("Denied".getBytes(StandardCharsets.UTF_8)));}
    @Override protected void onDestroy(){if(bridge!=null)bridge.close();if(web!=null)web.destroy();super.onDestroy();}
}
