package org.brick.bookhaven.r13;
import android.app.Activity;
import android.os.Bundle;
import android.net.Uri;
import android.webkit.*;
import android.util.Log;
import org.json.*;
import java.io.*;
import java.util.HashMap;
public final class UpdateProbeActivity extends Activity {
 private WebView view;
 private SecureUpdateChannel channel;
 private String state="unlinked";
 private boolean linked=false;
 private int statusCount,checkCount,linkCount,downloadCount,cancelCount,installCount;
 private JSONObject status(){
  try {
   JSONObject j=new JSONObject().put("state",state).put("message","Estado sintético "+state).put("installedVersion","0.50.5").put("installedCode",5050).put("linked",linked);
   if(state.matches("available|ready|downloading|installing"))j.put("release",new JSONObject().put("versionCode",5060).put("versionName","0.50.6").put("bytes",100).put("minSdk",26).put("notes",new JSONArray().put("Cambios sintéticos")));
   if("downloading".equals(state))j.put("downloaded",25);
   return j;
  }catch(JSONException e){throw new IllegalStateException(e);}
 }
 private void publish(String next){state=next;channel.event(status());}
 private void count(String op){Log.i("BH_G17_UPD","PORT_"+op+"_"+statusCount+"_"+checkCount+"_"+linkCount+"_"+downloadCount+"_"+cancelCount+"_"+installCount);}
 @Override public void onCreate(Bundle b){
  super.onCreate(b);
  view=new WebView(this);setContentView(view);WebSettings s=view.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(false);
  s.setBlockNetworkLoads(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  WebView.setWebContentsDebuggingEnabled(false);
  channel=new SecureUpdateChannel(view,new SecureUpdateChannel.Port(){
   public String status(){statusCount++;count("status");return UpdateProbeActivity.this.status().toString();}
   public void check(boolean manual){checkCount++;count("check");}
   public void link(){linkCount++;count("link");linked=true;publish("available");}
   public void download(){downloadCount++;count("download");publish(downloadCount==1?"downloading":"ready");}
   public void cancel(){cancelCount++;count("cancel");publish("available");}
   public void install(){installCount++;count("install");publish("current");}
  });
  boolean forced=getIntent().getBooleanExtra("forceUnsupported",false);
  channel.install(forced);
  view.setWebChromeClient(new WebChromeClient(){@Override public boolean onConsoleMessage(ConsoleMessage m){String text=m.message();
    if(text.matches("G17_UPDATE_[A-Z_]+"))Log.i("BH_G17_UPD",text);return true;}});
  view.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest req){return req.isForMainFrame()&&!channel.url().equals(req.getUrl().toString());}
   @Override public void onPageStarted(WebView w,String url,android.graphics.Bitmap icon){channel.started(url);}
   @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest req){
    Uri u=req.getUrl();String p=u.getPath();
    // Same-origin frame intentionally admitted only in this isolated DAST APK.
    if(!"https".equals(u.getScheme())||!"appassets.androidplatform.net".equals(u.getHost())||
       !p.matches("/prototype/(index\\.html|frame\\.html|frame\\.mjs|fixture\\.mjs|private-updates-ui\\.mjs|radial-icons\\.mjs|update-port\\.mjs)"))
      return new WebResourceResponse("text/plain","UTF-8",403,"Denied",new HashMap<>(),new ByteArrayInputStream(new byte[0]));
    try{return new WebResourceResponse(p.endsWith(".html")?"text/html":"text/javascript","UTF-8",getAssets().open(p.substring(1)));}
    catch(IOException e){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",new HashMap<>(),new ByteArrayInputStream(new byte[0]));}
   }
  });
  view.loadUrl(channel.url());
 }
 @Override public void onDestroy(){if(channel!=null)channel.close();if(view!=null)view.destroy();super.onDestroy();}
}
