package org.brick.bookhaven.r13;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.graphics.Bitmap;
import android.net.Uri;
import android.net.http.SslError;
import android.widget.TextView;
import android.widget.FrameLayout;
import android.view.WindowInsets;
import android.os.Build;
import android.graphics.Insets;
import java.io.*;
import java.nio.file.Path;
import java.util.*;
import lab.bookhaven.logical.VerticalStoragePort;
import lab.bookhaven.logical.LogicalRepository.RangeResponse;

public final class NativeGameLabActivity extends Activity {
    private static final String PACKAGE="org.brick.bookhaven.nativegamelab",ORIGIN="https://appassets.androidplatform.net";
    private WebView web;private SecureNativeChannel channel;private GameStorageOwner port;
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        if(!PACKAGE.equals(getPackageName())){setContentView(new TextView(this));return;}
        try{
            web=new WebView(this);
            Path root=getNoBackupFilesDir().getCanonicalFile().toPath().resolve("native-game-v1");
            port=new GameStorageOwner(root,getAssets());channel=new SecureNativeChannel(web,port);
            port.bind(Uri.parse(channel.url()).getQueryParameter("nav"));
            WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setBlockNetworkLoads(true);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSupportMultipleWindows(false);
            WebView.setWebContentsDebuggingEnabled(false);
            web.setWebViewClient(new WebViewClient(){
                @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){return resource(r);}
                @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return r.isForMainFrame()&&!channel.url().equals(r.getUrl().toString());}
                @Override public void onPageStarted(WebView v,String u,Bitmap b){channel.started(u);}
                @Override public void onPageFinished(WebView v,String u){channel.finished(u);}
                @Override public void onReceivedSslError(WebView v,SslErrorHandler h,SslError e){h.cancel();}
            });
            if(!channel.install(false))throw new IOException("Secure transport unavailable");
            // Exact retail inset strategy: target35 enforces edge-to-edge; keep all controls tappable.
            if(Build.VERSION.SDK_INT>=30)getWindow().setDecorFitsSystemWindows(false);
            FrameLayout frame=new FrameLayout(this);frame.setBackgroundColor(0xff17100e);
            frame.setOnApplyWindowInsetsListener((container,insets)->{
                if(Build.VERSION.SDK_INT>=30){
                    Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                    Insets keyboard=insets.getInsets(WindowInsets.Type.ime());
                    container.setPadding(bars.left,bars.top,bars.right,Math.max(bars.bottom,keyboard.bottom));
                }else container.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
                return insets;
            });
            frame.addView(web,new FrameLayout.LayoutParams(-1,-1));setContentView(frame);frame.requestApplyInsets();web.loadUrl(channel.url());
        }catch(Exception e){if(channel!=null)channel.close();else if(port!=null)port.close();android.util.Log.e("BH_VERTICAL","FAIL native setup",e);TextView t=new TextView(this);t.setText("LAB failed closed");setContentView(t);}
    }
    private WebResourceResponse resource(WebResourceRequest r){
        Uri u=r.getUrl();String path=u.getPath();if(path==null||!path.equals(u.getEncodedPath()))return denied();
        if(!"GET".equals(r.getMethod())||!"https".equals(u.getScheme())||!"appassets.androidplatform.net".equals(u.getHost())||u.getUserInfo()!=null||(u.getPort()!=-1&&u.getPort()!=443))return denied();
        try{
            if(path.startsWith("/__native_book/")){
                String range=null;for(Map.Entry<String,String> header:r.getRequestHeaders().entrySet())if("Range".equalsIgnoreCase(header.getKey())){if(range!=null||header.getValue()==null)return denied();range=header.getValue();}
                GameStorageOwner.LeasedRange lease=port.range(r.getMethod(),u.toString(),r.isForMainFrame(),range);RangeResponse res=lease.response;
                return new WebResourceResponse(res.mime,null,res.status,"Partial Content",res.headers,lease.body);
            }
            if(!path.matches("/(?:prototype|fixtures|assets|motion-assets)/[A-Za-z0-9_./-]+")||path.contains("..")||path.contains("//")||u.getFragment()!=null)return denied();
            if(u.getQuery()!=null&&!channel.url().equals(u.toString()))return denied();
            if(r.isForMainFrame()&&!channel.url().equals(u.toString()))return denied();
            String mime=path.endsWith(".html")?"text/html":path.endsWith(".mjs")||path.endsWith(".js")?"application/javascript":path.endsWith(".pdf")?"application/pdf":path.endsWith(".txt")?"text/plain":path.endsWith(".css")?"text/css":path.endsWith(".wasm")?"application/wasm":path.endsWith(".json")?"application/json":path.endsWith(".svg")?"image/svg+xml":"application/octet-stream";
            Map<String,String> headers=new HashMap<>();headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");
            headers.put("Content-Security-Policy","default-src 'none'; script-src 'self'; worker-src 'self' blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; frame-src none; object-src none; base-uri none; form-action none");

            if(path.startsWith("/assets/")&&(path.endsWith(".png")||path.endsWith(".webp")||path.endsWith(".svg")))return placeholder(path,headers);
            return new WebResourceResponse(mime,mime.startsWith("text/")||mime.equals("application/javascript")?"UTF-8":null,200,"OK",headers,getAssets().open(path.substring(1)));
        }catch(Exception e){return denied();}
    }
    private static WebResourceResponse placeholder(String path,Map<String,String> headers){
        boolean scene=path.contains("backgrounds/")||path.contains("room-clean-candidate"),cabinet=path.contains("/cabinet/");
        int w=scene?1448:cabinet?900:200,h=scene?1086:cabinet?1300:240;
        String svg="<svg xmlns='http://www.w3.org/2000/svg' width='"+w+"' height='"+h+"'><rect width='"+w+"' height='"+h+"' fill='#784a38'/></svg>";
        return new WebResourceResponse("image/svg+xml","UTF-8",200,"OK",headers,new ByteArrayInputStream(svg.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    }
    private static WebResourceResponse denied(){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(new byte[0]));}
    @Override public void onDestroy(){if(channel!=null)channel.close();else if(port!=null)port.close();if(web!=null)web.destroy();super.onDestroy();}
}
