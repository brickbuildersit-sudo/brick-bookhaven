package org.brick.bookhaven.g13axcausal;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.ValueCallback;
import android.widget.CheckBox;
import android.widget.LinearLayout;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;

/** Framework stock CheckBox and isolated offline WebView controls, no bridge. */
public final class CausalActivity extends Activity {
    private CheckBox nativeBox;
    private WebView bare,web;
    private volatile boolean bareReady,themeReady;
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private String asset(String name)throws Exception{
        try(InputStream in=getAssets().open(name);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] b=new byte[4096];int n;
            while((n=in.read(b))!=-1){out.write(b,0,n);if(out.size()>65536)throw new IllegalStateException("ASSET_CAP");}
            return out.toString("UTF-8");
        }
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);
        nativeBox=new CheckBox(this);nativeBox.setText("QA Native checkbox");nativeBox.setChecked(false);
        nativeBox.setMinHeight(dp(64));layout.addView(nativeBox,new LinearLayout.LayoutParams(-1,dp(72)));
        WebView.setWebContentsDebuggingEnabled(false);
        bare=createWebView(true);web=createWebView(false);
        layout.addView(bare,new LinearLayout.LayoutParams(-1,dp(104)));
        layout.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(layout);
        try{
            String html=asset("causal.html"),theme=asset("exact-theme.css");
            if(html.split(java.util.regex.Pattern.quote("/* EXACT_THEME_CSS */"),-1).length!=2)throw new IllegalStateException("THEME_ANCHOR");
            bare.loadDataWithBaseURL("https://appassets.androidplatform.net/",asset("bare.html"),"text/html","utf-8",null);
            web.loadDataWithBaseURL("https://appassets.androidplatform.net/",html.replace("/* EXACT_THEME_CSS */",theme),"text/html","utf-8",null);
        }catch(Exception e){throw new IllegalStateException("FIXTURE_LOAD",e);}
    }
    private WebView createWebView(boolean plain){
        WebView view=new WebView(this);
        view.getSettings().setJavaScriptEnabled(true);view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowContentAccess(false);view.getSettings().setBlockNetworkLoads(true);
        view.getSettings().setDomStorageEnabled(false);
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public void onPageFinished(WebView v,String url){if(plain)bareReady=true;else themeReady=true;}
        });
        return view;
    }
    boolean ready(){return bareReady&&themeReady;}
    boolean nativeChecked(){return nativeBox.isChecked();}
    void readWebChecked(String id,ValueCallback<String> reply){
        // Read-only exact fixture IDs; never arbitrary script or real content.
        if(!id.matches("plain|styled|hidden-ref|full"))throw new IllegalArgumentException("FIXTURE_ID");
        ("plain".equals(id)?bare:web).evaluateJavascript("document.getElementById('"+id+"').checked",reply);
    }
    @Override protected void onDestroy(){if(web!=null){web.stopLoading();web.destroy();}if(bare!=null){bare.stopLoading();bare.destroy();}super.onDestroy();}
}
