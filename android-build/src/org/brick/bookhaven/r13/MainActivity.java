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

    private ReadingPositionStore readingDb;
    private final NativeReadingBridge readingPositionBridge=new NativeReadingBridge(()->trustedBridgeCall()?readingDb:null);
    private volatile boolean trustedDownloadBridge;
    private volatile NativeDriveController drive;
    private volatile boolean destroyed;


    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        UpdateFinishedReceiver.homeOpened(this);
        readingDb=new ReadingPositionStore(this);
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
        view.addJavascriptInterface(speech.new LocalSpeech(), "BookhavenLocalSpeech");
        view.addJavascriptInterface(new LegacySpeech(), "BookhavenAndroid");
        updates=new UpdateController(this,j->{if(view!=null&&trustedDownloadBridge)view.evaluateJavascript("window.dispatchEvent(new CustomEvent('bh-private-update',{detail:"+j.toString()+"}))",null);});
        view.addJavascriptInterface(new UpdateBridge(()->trustedBridgeCall()?updates:null),"BookhavenUpdates");
        drive=new NativeDriveController(this,this::trustedDrivePage,this::trustedBridgeCall,js->{if(view!=null&&trustedDrivePage())view.evaluateJavascript(js,null);});
        OfflineRequestRouter offlineRequests=drive.router(ORIGIN);
        view.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest req) {
                return offlineRequests.respond(req);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req) {
                return !isLocal(req.getUrl()) || (req.isForMainFrame() && !isPageRoute(req.getUrl().getPath()));
            }
            @Override public void onPageStarted(WebView w, String url, android.graphics.Bitmap icon) {Uri page=Uri.parse(url==null?"":url);trustedDownloadBridge=isLocal(page)&&isPageRoute(page.getPath());speech.pageChanged();}
            @Override public void onPageFinished(WebView w, String url) {
                Uri page=Uri.parse(url==null?"":url);trustedDownloadBridge=isLocal(page)&&isPageRoute(page.getPath());
                if (url != null && url.startsWith(ORIGIN + "/")) speech.installSpeechShim();
            }
        });
        picker=new NativeDocumentPicker(this,this::trustedDrivePage);
        view.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams params) {
                return picker.open(cb,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
            }
        });
        speech.initialize();
        view.loadUrl(HOME);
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
        @JavascriptInterface public void connectOriginalLibrary(){if(drive!=null)drive.connectOriginalLibrary();}
        @JavascriptInterface public void connectOriginalLibraryV2(){if(drive!=null)drive.connectOriginalLibraryV2();}
        @JavascriptInterface public void refreshOriginalLibrary(){if(drive!=null)drive.refreshOriginalLibrary();}
        @JavascriptInterface public void disconnectOriginalLibrary(){if(drive!=null)drive.disconnectOriginalLibrary();}
        @JavascriptInterface public String downloadNetworkState(){return drive==null?"unknown":drive.downloadNetworkState();}
        @JavascriptInterface public long availableDownloadBytes(){return drive==null?0L:drive.availableDownloadBytes();}
        @JavascriptInterface public void setOriginalWifiOnly(boolean enabled){if(drive!=null)drive.setOriginalWifiOnly(enabled);}
        @JavascriptInterface public void refreshOriginalLibraryV2(String folder,String cursor){if(drive!=null)drive.refreshOriginalLibraryV2(folder,cursor);}
        @JavascriptInterface public void cancelOriginalLibraryV2(){if(drive!=null)drive.cancelOriginalLibraryV2();}
        @JavascriptInterface public void importOriginalBook(String id,String format,String modifiedTime,long size){if(drive!=null)drive.importOriginalBook(id,format,modifiedTime,size);}
        @JavascriptInterface public void previewOriginalPdf(String id){if(drive!=null)drive.previewOriginalPdf(id);}
        @JavascriptInterface public void previewOriginalPdfExplicit(String id){if(drive!=null)drive.previewOriginalPdfExplicit(id);}
        @JavascriptInterface public void cancelOriginalPreview(){if(drive!=null)drive.cancelOriginalPreview();}
        @JavascriptInterface public void importOriginalPdf(String id){if(drive!=null)drive.importOriginalPdf(id);}
        @JavascriptInterface public void exportPassageWav(String text,String voiceURI,String title){if(speech!=null)speech.exportPassageWav(text,voiceURI,title);}
        @JavascriptInterface public boolean saveReadingPosition(String id,int page,int block,boolean narrating,long time,int structureVersion){
            return readingPositionBridge.save(id,page,block,narrating,time,structureVersion);
        }
        @JavascriptInterface public String readingPositions(){return readingPositionBridge.read();}
        @JavascriptInterface public void forgetReadingPosition(String id){readingPositionBridge.forget(id);}
        @JavascriptInterface public void mediaState(String id, String title, int page, int total, String chapter,
                String art, boolean playing, boolean previous, boolean next){if(speech!=null)speech.mediaState(id,title,page,total,chapter,art,playing,previous,next);}
        @JavascriptInterface public void silence(int ms, String id){if(speech!=null)speech.silence(ms,id);}
        @JavascriptInterface public void endMedia(){if(speech!=null)speech.endMedia();}
        @JavascriptInterface public void setRoomMusic(String track,double gain,boolean enabled){if(speech!=null)speech.setRoomMusic(track,gain,enabled);}
        @JavascriptInterface public String roomMusicState(){return speech==null?"{}":speech.roomMusicState();}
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
    @Override protected void onDestroy(){destroyed=true;if(updates!=null){updates.close();updates=null;}if(speech!=null){speech.close();speech=null;}if(drive!=null){drive.close();drive=null;}if(readingDb!=null){readingDb.close();readingDb=null;}if(picker!=null){picker.close();picker=null;}if(view!=null){view.removeJavascriptInterface("BookhavenUpdates");view.removeJavascriptInterface("BookhavenLocalSpeech");view.removeJavascriptInterface("BookhavenAndroid");view.destroy();view=null;}super.onDestroy();}
}
