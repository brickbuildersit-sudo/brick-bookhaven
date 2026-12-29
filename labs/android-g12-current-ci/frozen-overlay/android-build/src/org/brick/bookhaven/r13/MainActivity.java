package org.brick.bookhaven.r13;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowInsets;
import android.os.Build;
import android.graphics.Insets;
import android.widget.FrameLayout;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.File;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String HOME = ORIGIN + "/prototype/index.html";
    private NativeDocumentPicker picker;
    private volatile NativeSpeechController speech;
    private WebView view;
    private UpdateController updates;
    private SecureUpdateChannel secureUpdates;
    private SecureSpeechChannel secureSpeech;
    private SecureRoomMusicChannel secureRoomMusic;
    private SecureDriveCatalogChannel secureDriveCatalog;
    private SecureDriveTransferChannel secureDriveTransfer;

    private volatile boolean trustedDownloadBridge;
    private volatile NativeDriveController drive;
    private volatile boolean destroyed;


    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        UpdateFinishedReceiver.homeOpened(this);
        speech=new NativeSpeechController(this,this::trustedDrivePage,this::trustedBridgeCall,js->{if(view!=null&&trustedDrivePage())view.evaluateJavascript(js,null);});
        File[] stale=getCacheDir().listFiles();if(stale!=null)for(File f:stale)if(f.getName().startsWith("bookhaven-drive-")||f.getName().startsWith("bookhaven-speech-"))f.delete();
        Window window = getWindow();
        window.setStatusBarColor(0xff17100e);
        window.setNavigationBarColor(0xff17100e);
        view = new WebView(this);
        view.setBackgroundColor(0xff17100e);
        // Original app's insets strategy: target35 enforces edge-to-edge on
        // Android 15. Keep bottom playback/navigation controls above system bars.
        if (Build.VERSION.SDK_INT>=30) window.setDecorFitsSystemWindows(false);
        FrameLayout frame=new FrameLayout(this);
        frame.setBackgroundColor(0xff17100e);
        frame.setOnApplyWindowInsetsListener((container,insets)->{
            if(Build.VERSION.SDK_INT>=30) {
                Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                Insets keyboard=insets.getInsets(WindowInsets.Type.ime());
                container.setPadding(bars.left,bars.top,bars.right,Math.max(bars.bottom,keyboard.bottom));
            }else{
                container.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        frame.addView(view,new FrameLayout.LayoutParams(-1,-1));
        setContentView(frame);
        frame.requestApplyInsets();
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true); // All sources are bundled local files.
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true); // Required only for explicit SAF document selection.
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(false); // Offline decorative animation only.
        settings.setBlockNetworkLoads(true); // Bundled asset requests are locally intercepted.
        WebView.setWebContentsDebuggingEnabled(false);
        view.addJavascriptInterface(new LegacySpeech(), "BookhavenAndroid");
        updates=new UpdateController(this,j->{if(secureUpdates!=null)secureUpdates.event(j);});
        secureUpdates=new SecureUpdateChannel(view,new SecureUpdateChannel.Port(){
            private UpdateController authorized(){if(!trustedBridgeCall()||updates==null)throw new IllegalStateException("UPDATE_HOST_CLOSED");return updates;}
            public String status(){return authorized().status();}
            public void check(boolean manual){authorized().check(manual);}
            public void link(){authorized().link();}
            public void download(){authorized().download();}
            public void cancel(){authorized().cancel();}
            public void install(){authorized().install();}
        });
        secureUpdates.install(false); // No legacy fallback on missing AndroidX feature.
        secureSpeech=new SecureSpeechChannel(view,secureUpdates.url(),new SecureSpeechChannel.Port(){
            public org.json.JSONArray voices()throws org.json.JSONException{return speech.secureLocalVoices();}
            public boolean speak(String text,String voice,String id){return speech.secureLocalSpeak(text,voice,id);}
            public boolean stop(){return speech.secureLocalStop();}
        });
        speech.bindSecureSpeech(secureSpeech);secureSpeech.install();
        secureRoomMusic=new SecureRoomMusicChannel(view,secureUpdates.url(),new SecureRoomMusicChannel.Port(){
            public org.json.JSONObject status()throws org.json.JSONException{return speech.secureRoomMusicStatus();}
            public void configure(String track,float gain,boolean enabled){speech.secureRoomMusicConfigure(track,gain,enabled);}
            public void revoke(){speech.revokeRoomMusic();}
        });
        speech.bindSecureRoomMusic(secureRoomMusic);secureRoomMusic.install();
        drive=new NativeDriveController(this,this::trustedDrivePage,this::trustedBridgeCall,data->{if(secureDriveCatalog!=null)secureDriveCatalog.event(data);});
        secureDriveCatalog=new SecureDriveCatalogChannel(view,secureUpdates.url(),new SecureDriveCatalogChannel.Port(){
            public void connect(){drive.typedConnectCatalog();}
            public void page(String folder,String cursor){drive.typedCatalogPage(folder,cursor);}
            public void disconnect(){drive.typedDisconnectCatalog();}
            public void cancelCatalog(){drive.typedCancelCatalog();}
            public void revokeDocument(){drive.revokeCatalogDocument();}
        });secureDriveCatalog.install();
        secureDriveTransfer=new SecureDriveTransferChannel(view,secureUpdates.url(),new SecureDriveTransferChannel.Port(){
            public org.json.JSONObject constraints(){return drive.typedTransferConstraints();}
            public int start(String id,String format,String version,long size,boolean wifiOnly,boolean allowMobile){return drive.typedTransferStart(id,format,version,size,wifiOnly,allowMobile);}
            public void cancel(int generation){drive.typedTransferCancel(generation);}
            public void revokeDocument(){drive.revokeTransferDocument();}
        });secureDriveTransfer.install();
        OfflineRequestRouter offlineRequests=drive.router(ORIGIN);
        view.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest req) {
                return offlineRequests.respond(req);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req) {
                return !isLocal(req.getUrl()) || (req.isForMainFrame() && !isPageRoute(req.getUrl().getPath()));
            }
            @Override public void onPageStarted(WebView w, String url, android.graphics.Bitmap icon) {Uri page=Uri.parse(url==null?"":url);trustedDownloadBridge=isLocal(page)&&isPageRoute(page.getPath());secureUpdates.started(url);secureSpeech.started(url);secureRoomMusic.started(url);secureDriveCatalog.started(url);secureDriveTransfer.started(url);speech.pageChanged();}
            @Override public void onPageFinished(WebView w, String url) {
                Uri page=Uri.parse(url==null?"":url);trustedDownloadBridge=isLocal(page)&&isPageRoute(page.getPath());
            }
        });
        picker=new NativeDocumentPicker(this,this::trustedDrivePage);
        view.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams params) {
                return picker.open(cb,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
            }
        });
        speech.initialize();
        view.loadUrl(secureUpdates.url());
    }

    private static boolean isLocal(Uri uri) {
        return uri != null && WebAssetPolicy.isLocal(uri.getScheme(),uri.getHost(),uri.getUserInfo(),uri.getPort());
    }

    private static boolean isPageRoute(String path) {
        return WebAssetPolicy.isPageRoute(path);
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grantResults){
        super.onRequestPermissionsResult(request,permissions,grantResults);
        if(request==UpdateController.UPDATE_NOTIFICATION_REQUEST&&updates!=null&&!destroyed)updates.install();
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request==NativeSpeechController.SAVE_WAV){speech.result(result,data);return;}
        if(request==NativeDocumentPicker.REQUEST&&picker!=null)picker.result(result,data);
    }

    void handleTransport(String command){if(speech!=null)speech.transport(command);}
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if(ReaderService.OPEN.equals(intent.getAction()))handleTransport("open");
    }

    private boolean trustedBridgeCall(){return trustedDownloadBridge&&!destroyed&&!isFinishing();}
    private boolean trustedDrivePage(){
        if(view==null||isFinishing()||destroyed)return false;
        Uri location=Uri.parse(view.getUrl()==null?"":view.getUrl());
        return isLocal(location)&&isPageRoute(location.getPath());
    }
    public final class LegacySpeech {
        @JavascriptInterface public void exportPassageWav(String text,String voiceURI,String title){if(speech!=null)speech.exportPassageWav(text,voiceURI,title);}
        @JavascriptInterface public void mediaState(String id, String title, int page, int total, String chapter,
                String art, boolean playing, boolean previous, boolean next){if(speech!=null)speech.mediaState(id,title,page,total,chapter,art,playing,previous,next);}
        @JavascriptInterface public void silence(int ms, String id){if(speech!=null)speech.silence(ms,id);}
        @JavascriptInterface public void endMedia(){if(speech!=null)speech.endMedia();}
        @JavascriptInterface public void installLocalVoices(){if(speech!=null)speech.installLocalVoices();}
        @JavascriptInterface public boolean speechReady(){return speech==null?false:speech.speechReady();}
        @JavascriptInterface public String availableVoices(){return speech==null?"[]":speech.availableVoices();}
        @JavascriptInterface public void speak(String text,String id,String voice,double rate){if(speech!=null)speech.speak(text,id,voice,rate);}
        @JavascriptInterface public void cancel(){if(speech!=null)speech.cancel();}

        // Local package-specific SQLite starts clean; no production DB imported.
    }
    @Override public void onBackPressed() {
        if(view==null){super.onBackPressed();return;}
        view.evaluateJavascript("(function(){var x=document.getElementById('sheet');if(x&&!x.hidden){var y=document.getElementById('close');if(y){y.click();return true;}}return false;})();",result->{if(!"true".equals(result))finish();});
    }
    @Override protected void onPause(){if(speech!=null)speech.pause();if(!ReaderService.hasSession()&&view!=null)view.onPause();super.onPause();}
    @Override protected void onResume(){super.onResume();if(view!=null){view.onResume();view.evaluateJavascript("window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{type:'voices',id:''}}));window.dispatchEvent(new Event('bh-native-resume'));",null);}if(speech!=null)speech.resume();}
    @Override protected void onDestroy(){destroyed=true;if(secureDriveTransfer!=null){secureDriveTransfer.close();secureDriveTransfer=null;}if(secureDriveCatalog!=null){secureDriveCatalog.close();secureDriveCatalog=null;}if(secureRoomMusic!=null){secureRoomMusic.close();secureRoomMusic=null;}if(secureSpeech!=null){secureSpeech.close();secureSpeech=null;}if(secureUpdates!=null){secureUpdates.close();secureUpdates=null;}if(updates!=null){updates.close();updates=null;}if(speech!=null){speech.close();speech=null;}if(drive!=null){drive.close();drive=null;}if(picker!=null){picker.close();picker=null;}if(view!=null){view.removeJavascriptInterface("BookhavenAndroid");view.destroy();view=null;}super.onDestroy();}
}
