package org.brick.bookhaven.r13;
import android.app.Activity;import android.os.Bundle;import android.net.Uri;import android.webkit.*;import android.util.Log;import java.io.*;import java.util.*;import java.util.concurrent.atomic.AtomicBoolean;
/** Security fixture only: exactly one synthetic 6-byte grant, no personal content or external network. */
public final class WindowPrincipalProbeActivity extends Activity{
 private WebView view;private SecureDriveWindowChannel channel;private String url,mode;private final AtomicBoolean live=new AtomicBoolean(true);
 @Override public void onCreate(Bundle b){super.onCreate(b);mode=getIntent().getStringExtra("principalMode");if(!Arrays.asList("shared","opaque","blocked").contains(mode)){finish();return;}
 view=new WebView(this);setContentView(view);WebSettings s=view.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(false);s.setBlockNetworkLoads(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);WebView.setWebContentsDebuggingEnabled(false);
 String nav=UUID.randomUUID().toString(),handle=UUID.randomUUID().toString().replace("-","");url=SecureUpdateChannel.ORIGIN+"/prototype/principal.html?updateNav="+nav+"&handle="+handle+"&principal="+mode;
 channel=new SecureDriveWindowChannel(view,url,new ProductDriveWindowSession(handle,5,6,new ByteArrayInputStream(new byte[]{1,2,3,4,5,6}),live::get));if(!channel.install()){Log.i("BH_G17_WINDOW","G17_PRINCIPAL_FEATURE_UNAVAILABLE");return;}
 view.setWebChromeClient(new WebChromeClient(){@Override public boolean onConsoleMessage(ConsoleMessage m){if(m.message().matches("G17_PRINCIPAL_[A-Z_]+"))Log.i("BH_G17_WINDOW",m.message());return true;}});
 view.setWebViewClient(new WebViewClient(){
 @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return r.isForMainFrame()&&!url.equals(r.getUrl().toString());}
 @Override public void onPageStarted(WebView w,String u,android.graphics.Bitmap i){channel.started(u);}
 @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest req){Uri u=req.getUrl();String p=u.getPath();if(!"https".equals(u.getScheme())||!"appassets.androidplatform.net".equals(u.getHost())||p==null||!p.matches("/prototype/principal(-child)?\\.(html|mjs)"))return missing();
 if(p.equals("/prototype/principal-child.html"))Log.i("BH_G17_WINDOW","G17_PRINCIPAL_CHILD_REQUEST");
 try{Map<String,String> headers=new HashMap<>();headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");headers.put("Content-Security-Policy","default-src 'none'; script-src 'self'; frame-src "+("blocked".equals(mode)?"'none'":"'self'")+"; base-uri 'none'; object-src 'none'");return new WebResourceResponse(p.endsWith(".html")?"text/html":"text/javascript","UTF-8",200,"OK",headers,getAssets().open(p.substring(1)));}catch(IOException e){return missing();}}
 });view.loadUrl(url);}
 private static WebResourceResponse missing(){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",new HashMap<>(),new ByteArrayInputStream(new byte[0]));}
 @Override protected void onDestroy(){live.set(false);if(channel!=null)channel.close();if(view!=null)view.destroy();super.onDestroy();}
}
