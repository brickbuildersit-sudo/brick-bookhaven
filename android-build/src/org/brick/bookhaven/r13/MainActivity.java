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
    private SecureReaderSpeechChannel secureReaderSpeech;
    private SecureRoomMusicChannel secureRoomMusic;
    private SecureDriveCatalogChannel secureDriveCatalog;
    private SecureDriveTransferChannel secureDriveTransfer;
    private SecureDriveWindowChannel secureDriveWindow;
    private ProductCatalogChannel catalogChannel;
    private ProductNativeAdmission catalogAdmission;
    private ProductCatalogPicker catalogPicker;
    private ProductCoverAdmission catalogCovers;
    private ProductNavigationEpoch navigation;private boolean nativeCatalogRequired;
    private FrameLayout productRoot;

    private volatile boolean trustedDownloadBridge;
    private volatile NativeDriveController drive;
    private volatile boolean destroyed;


    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        try{nativeCatalogRequired=readCatalogMode();}catch(Exception denied){showLaunchFailure();return;}
        UpdateFinishedReceiver.homeOpened(this);
        speech=new NativeSpeechController(this,this::trustedDrivePage,this::trustedBridgeCall);
        File[] stale=getCacheDir().listFiles();if(stale!=null)for(File f:stale)if(f.getName().startsWith("bookhaven-drive-")||f.getName().startsWith("bookhaven-speech-"))f.delete();
        Window window = getWindow();
        window.setStatusBarColor(0xff17100e);
        window.setNavigationBarColor(0xff17100e);
        view = new WebView(this);
        view.setBackgroundColor(0xff17100e);
        // Original app's insets strategy: target35 enforces edge-to-edge on
        // Android 15. Keep bottom playback/navigation controls above system bars.
        if (Build.VERSION.SDK_INT>=30) window.setDecorFitsSystemWindows(false);
        FrameLayout frame=new FrameLayout(this);productRoot=frame;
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

        updates=new UpdateController(this,j->{if(secureUpdates!=null)secureUpdates.event(j);});
        secureUpdates=new SecureUpdateChannel(view,new SecureUpdateChannel.Port(){
            private UpdateController authorized(){if(!trustedBridgeCall()||updates==null)throw new IllegalStateException("UPDATE_HOST_CLOSED");return updates;}
            public String status(){return authorized().status();}
            public void check(boolean manual){authorized().check(manual);}
            public void link(){authorized().link();}
            public void download(){authorized().download();}
            public void cancel(){authorized().cancel();}
            public void install(){authorized().install();}
        },nativeCatalogRequired);
        navigation=new ProductNavigationEpoch(secureUpdates.url());
        secureUpdates.install(false); // No legacy fallback on missing AndroidX feature.
        secureSpeech=new SecureSpeechChannel(view,secureUpdates.url(),new SecureSpeechChannel.Port(){
            public org.json.JSONArray voices()throws org.json.JSONException{return speech.secureLocalVoices();}
            public boolean speak(String text,String voice,String id){return speech.secureLocalSpeak(text,voice,id);}
            public boolean stop(){return speech.secureLocalStop();}
        });
        speech.bindSecureSpeech(secureSpeech);secureSpeech.install();
        secureReaderSpeech=new SecureReaderSpeechChannel(view,secureUpdates.url(),new SecureReaderSpeechChannel.Port(){
            public org.json.JSONObject status()throws org.json.JSONException{return speech.readerVoiceStatus();}
            public boolean speak(String text,String voice,float rate,String id){return speech.typedReaderSpeak(text,voice,rate,id);}
            public boolean silence(int ms,String id){return speech.typedReaderSilence(ms,id);}
            public boolean stop(){return speech.typedReaderStop();}
            public void media(ProductReaderMediaProtocol.Request r){speech.typedReaderMedia(r);}
            public void endMedia(){speech.typedEndMedia();}
            public boolean installVoice(){return speech.typedInstallVoice();}
            public void exportWav(String text,String voice,String title){speech.typedExportWav(text,voice,title);}
            public void revokeExport(){speech.revokeReaderExport();}
        });speech.bindReaderSpeech(secureReaderSpeech);secureReaderSpeech.install();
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
        if(nativeCatalogRequired){
            ProductNativeAdmission admission=new ProductNativeAdmission(this::trustedBridgeCall,new ProductCbrPreparer(this));catalogAdmission=admission;drive.bindCatalogAdmission(admission);
            java.util.UUID nonce=java.util.UUID.fromString(Uri.parse(secureUpdates.url()).getQueryParameter("updateNav"));
            ProductCoverAdmission covers=new ProductCoverAdmission(this::trustedBridgeCall);catalogCovers=covers;
            ProductMigrationConsent consent=new ProductMigrationConsent(this,nonce,this::trustedBridgeCall);
            catalogPicker=new ProductCatalogPicker(this,admission,covers,this::trustedBridgeCall);
            DeferredCatalogHost catalog=new DeferredCatalogHost(()->createCatalogHost(nonce,admission,covers,consent),catalogPicker,consent);
            catalogChannel=new ProductCatalogChannel(view,secureUpdates.url(),catalog);
            if(!catalogChannel.install()){retireMessageChannels();showLaunchFailure();return;}
        }else{
            secureDriveWindow=new SecureDriveWindowChannel(view,secureUpdates.url(),drive::claimWindow);drive.bindWindowChannel(secureDriveWindow);secureDriveWindow.install();
        }
        OfflineRequestRouter offlineRequests=drive.router(ORIGIN);
        view.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest req) {
                return offlineRequests.respond(req);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req) {
                return !isLocal(req.getUrl()) || (req.isForMainFrame() && !navigation.allows(req.getUrl().toString()));
            }
            @Override public void onPageStarted(WebView w,String url,android.graphics.Bitmap icon){startDocument(w,url);}
            @Override public void onPageFinished(WebView w,String url){trustedDownloadBridge=navigation!=null&&navigation.trusted(url);}

        });
        picker=new NativeDocumentPicker(this,this::trustedDrivePage);
        view.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if(nativeCatalogRequired){cb.onReceiveValue(null);return true;}
                return picker.open(cb,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
            }
        });
        speech.initialize();
        view.loadUrl(secureUpdates.url());
    }

    private static boolean isLocal(Uri uri) {
        return uri != null && WebAssetPolicy.isLocal(uri.getScheme(),uri.getHost(),uri.getUserInfo(),uri.getPort());
    }

    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grantResults){
        super.onRequestPermissionsResult(request,permissions,grantResults);
        if(request==UpdateController.UPDATE_NOTIFICATION_REQUEST&&updates!=null&&!destroyed)updates.install();
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request==ProductCatalogPicker.REQUEST&&catalogPicker!=null){catalogPicker.result(result,data);return;}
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
        return navigation!=null&&navigation.trusted(view.getUrl());
    }
    @Override public void onBackPressed() {
        if(view==null||!trustedDrivePage()){super.onBackPressed();return;}
        view.evaluateJavascript("(function(){var x=document.getElementById('sheet');if(x&&!x.hidden){var y=document.getElementById('close');if(y){y.click();return true;}}return false;})();",result->{if(!"true".equals(result))finish();});
    }
    @Override protected void onPause(){if(catalogPicker!=null)catalogPicker.pause();if(speech!=null)speech.pause();if(!ReaderService.hasSession()&&view!=null)view.onPause();super.onPause();}
    @Override protected void onResume(){super.onResume();if(view!=null){view.onResume();if(catalogPicker!=null)catalogPicker.resume();if(trustedDrivePage())view.evaluateJavascript("window.dispatchEvent(new Event('bh-native-resume'));",null);}if(speech!=null)speech.resume();}
    private lab.bookhaven.logical.ProductCatalogHost createCatalogHost(java.util.UUID nonce,ProductNativeAdmission admission,ProductCoverAdmission covers,ProductMigrationConsent consent)throws Exception{
        lab.bookhaven.logical.ProductCatalogHost host=lab.bookhaven.logical.ProductCatalogHost.create(this,nonce,this::trustedBridgeCall,admission,lab.bookhaven.AndroidCatalog.availableSpace(getNoBackupFilesDir().toPath()));
        host.permitFreshCandidateEmpty(document->nativeCatalogRequired&&nonce.equals(document)&&trustedBridgeCall());
        host.permitMigration((document,export,browser)->nativeCatalogRequired&&consent.authorized(document,export,browser));
        host.enableMutations();host.enableCoverAdmission(covers);
        return host;
    }
    private boolean readCatalogMode()throws Exception{
        android.content.pm.ApplicationInfo info=getPackageManager().getApplicationInfo(getPackageName(),android.content.pm.PackageManager.GET_META_DATA);
        Bundle meta=info.metaData;return ProductCatalogMode.required(getPackageName(),meta==null?null:meta.getString(ProductCatalogMode.KEY),meta==null?null:meta.getString(ProductCatalogMode.PACKAGE_KEY));
    }
    private void showLaunchFailure(){android.widget.TextView text=new android.widget.TextView(this);text.setText("No se pudo iniciar BookHaven de forma segura.");text.setTextColor(0xffe8c88e);text.setBackgroundColor(0xff17100e);text.setTextSize(18);text.setGravity(android.view.Gravity.CENTER);setContentView(text);}
    private void startDocument(WebView w,String url){
        ProductNavigationEpoch.Start decision=navigation.start(url);
        if(decision!=ProductNavigationEpoch.Start.FIRST){
            trustedDownloadBridge=false;retireMessageChannels();w.stopLoading();
            if(decision==ProductNavigationEpoch.Start.RELOAD){if(!w.post(()->{if(!destroyed&&!isFinishing())recreate();}))showLaunchFailure();}else showLaunchFailure();return;
        }
        trustedDownloadBridge=true;secureUpdates.started(url);secureSpeech.started(url);secureReaderSpeech.started(url);secureRoomMusic.started(url);secureDriveCatalog.started(url);secureDriveTransfer.started(url);if(secureDriveWindow!=null)secureDriveWindow.started(url);if(catalogChannel!=null)catalogChannel.started(url);speech.pageChanged();
    }
    private void retireMessageChannels(){
        if(navigation!=null)navigation.retire();trustedDownloadBridge=false;
        if(catalogChannel!=null){catalogChannel.close();catalogChannel=null;}
        if(catalogPicker!=null){catalogPicker.revoke();catalogPicker=null;}
        if(catalogAdmission!=null){catalogAdmission.close();catalogAdmission=null;}
        if(catalogCovers!=null){catalogCovers.close();catalogCovers=null;}
        if(secureDriveWindow!=null){secureDriveWindow.close();secureDriveWindow=null;}
        if(secureReaderSpeech!=null){secureReaderSpeech.close();secureReaderSpeech=null;}
        if(secureDriveTransfer!=null){secureDriveTransfer.close();secureDriveTransfer=null;}
        if(secureDriveCatalog!=null){secureDriveCatalog.close();secureDriveCatalog=null;}
        if(secureRoomMusic!=null){secureRoomMusic.close();secureRoomMusic=null;}
        if(secureSpeech!=null){secureSpeech.close();secureSpeech=null;}
        if(secureUpdates!=null){secureUpdates.close();secureUpdates=null;}
        if(updates!=null){updates.close();updates=null;}
    }
    @Override protected void onDestroy(){destroyed=true;retireMessageChannels();if(updates!=null){updates.close();updates=null;}if(speech!=null){speech.close();speech=null;}if(drive!=null){drive.close();drive=null;}if(picker!=null){picker.close();picker=null;}if(view!=null){view.destroy();view=null;}productRoot=null;super.onDestroy();}
}
