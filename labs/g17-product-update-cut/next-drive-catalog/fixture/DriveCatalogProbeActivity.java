package org.brick.bookhaven.r13;
import android.app.Activity;import android.os.Bundle;import android.net.Uri;import android.webkit.*;import android.util.Log;import java.io.*;import java.util.*;
/** Synthetic test identity only; native real controller with pinned offline fixture transport. */
public final class DriveCatalogProbeActivity extends Activity {
 private WebView view;private NativeDriveController drive;private SecureDriveCatalogChannel channel;private String url;private volatile boolean closed;private FixtureBridgeTrust bridgeTrust;
 private boolean bridgeTrusted(){return !closed&&bridgeTrust!=null&&bridgeTrust.allowed()&&!isFinishing();}
 private boolean trusted(){return !closed&&!isFinishing()&&view!=null&&url.equals(view.getUrl());}
 public final class TransferOnly {
  @JavascriptInterface public String downloadNetworkState(){return drive.downloadNetworkState();}
  @JavascriptInterface public long availableDownloadBytes(){return drive.availableDownloadBytes();}
  @JavascriptInterface public void setOriginalWifiOnly(boolean b){drive.setOriginalWifiOnly(b);}
  @JavascriptInterface public void importOriginalBook(String id,String format,String modified,long size){drive.importOriginalBook(id,format,modified,size);}
  @JavascriptInterface public void importOriginalPdf(String id){drive.importOriginalPdf(id);}
  @JavascriptInterface public void cancelOriginalLibraryV2(){drive.cancelOriginalLibraryV2();}
 }
 @Override public void onCreate(Bundle b){super.onCreate(b);view=new WebView(this);setContentView(view);WebSettings s=view.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(false);s.setBlockNetworkLoads(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);WebView.setWebContentsDebuggingEnabled(false);
  url=SecureUpdateChannel.ORIGIN+"/prototype/index.html?updateNav="+UUID.randomUUID();bridgeTrust=new FixtureBridgeTrust(url);drive=new NativeDriveController(this,this::trusted,this::bridgeTrusted,j->{if(channel!=null)channel.event(j);});
  channel=new SecureDriveCatalogChannel(view,url,new SecureDriveCatalogChannel.Port(){public void connect(){drive.typedConnectCatalog();}public void page(String f,String c){drive.typedCatalogPage(f,c);}public void disconnect(){drive.typedDisconnectCatalog();}public void cancelCatalog(){drive.typedCancelCatalog();}public void revokeDocument(){drive.revokeCatalogDocument();}});
  if(!getIntent().getBooleanExtra("forceUnsupported",false))channel.install();view.addJavascriptInterface(new TransferOnly(),"BookhavenAndroid");final OfflineRequestRouter router=drive.router(SecureUpdateChannel.ORIGIN);
  view.setWebChromeClient(new WebChromeClient(){@Override public boolean onConsoleMessage(ConsoleMessage m){if(m.message().matches("G17_DRIVE_[A-Z_]+"))Log.i("BH_G17_DRIVE",m.message());return true;}});
  view.setWebViewClient(new WebViewClient(){@Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest req){return req.isForMainFrame()&&!url.equals(req.getUrl().toString());}@Override public void onPageStarted(WebView w,String u,android.graphics.Bitmap i){bridgeTrust.started(u,true);channel.started(u);}
   @Override public void onPageFinished(WebView w,String u){bridgeTrust.finished(u,true);}
   @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest req){Uri u=req.getUrl();String p=u.getPath();
    // Permit same-origin frame only in DAST fixture HTML; actual native router handles all transfer capabilities and modules.
    if("https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(u.getHost())&&(p.equals("/prototype/index.html")||p.equals("/prototype/frame.html")))try{return new WebResourceResponse("text/html","UTF-8",getAssets().open(p.substring(1)));}catch(IOException e){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",new HashMap<>(),new ByteArrayInputStream(new byte[0]));}
    return router.respond(req);}});view.loadUrl(url);}
 @Override public void onDestroy(){closed=true;if(bridgeTrust!=null)bridgeTrust.close();if(channel!=null)channel.close();if(drive!=null)drive.close();if(view!=null){view.removeJavascriptInterface("BookhavenAndroid");view.destroy();}super.onDestroy();}
}
