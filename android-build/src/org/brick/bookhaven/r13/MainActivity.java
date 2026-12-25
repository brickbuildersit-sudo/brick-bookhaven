package org.brick.bookhaven.r13;

import android.app.Activity;
import android.app.AlertDialog;
import android.widget.EditText;
import android.text.InputType;
import android.text.InputFilter;
import android.view.WindowManager;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ConcurrentHashMap;
import java.util.Collections;
import java.util.Arrays;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.content.res.AssetFileDescriptor;
import android.net.Uri;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.view.Window;
import android.view.WindowInsets;
import android.os.Build;
import android.graphics.Insets;
import android.widget.FrameLayout;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.OutputStream;
import java.util.UUID;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String HOME = ORIGIN + "/prototype/index.html";
    private static final int PICK_FILE = 6001;
    private static final int SAVE_WAV = 6002;
    private File exportFile;
    private String exportId;
    private String exportTitle;
    private boolean exportSaving;
    private final android.os.Handler exportHandler=new android.os.Handler(android.os.Looper.getMainLooper());
    private Runnable exportTimeout;
    private WebView view;
    private UpdateController updates;
    private ValueCallback<Uri[]> chooser;
    private TextToSpeech tts;
    private volatile boolean ttsReady;
    private ReadingDb readingDb;
    private String coverRef="";
    private Bitmap mediaCover;
    private final OriginalDriveClient originalDrive=new OriginalDriveClient();
    private final ExecutorService driveExecutor=Executors.newSingleThreadExecutor();
    private final Map<String,File> driveFiles=new ConcurrentHashMap<>();
    private volatile Map<String,String> driveTitles=Collections.emptyMap();
    private volatile int driveGeneration;
    private static final class DriveV2Book {
        final String id,title,format,version; final long size; final boolean importable;
        DriveV2Book(String id,String title,String format,String version,long size,boolean importable){this.id=id;this.title=title;this.format=format;this.version=version;this.size=size;this.importable=importable;}
    }
    private final Map<String,DriveV2Book> driveV2Books=new ConcurrentHashMap<>();
    private final Set<String> driveV2Folders=ConcurrentHashMap.newKeySet();
    private final Map<String,String> driveV2Cursors=new ConcurrentHashMap<>();
    private void clearDriveV2(){driveV2Books.clear();driveV2Folders.clear();driveV2Cursors.clear();}
    private boolean driveV2Operation;
    private volatile boolean driveWifiOnly;
    private volatile boolean trustedDownloadBridge;
    private android.net.ConnectivityManager downloadManager(){return (android.net.ConnectivityManager)getSystemService(CONNECTIVITY_SERVICE);}
    private String networkState(){
        try{android.net.ConnectivityManager cm=downloadManager();if(cm==null)return "unknown";android.net.Network network=cm.getActiveNetwork();if(network==null)return "offline";
            android.net.NetworkCapabilities caps=cm.getNetworkCapabilities(network);if(caps==null)return "unknown";
            return caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI)?"wifi":"other";
        }catch(RuntimeException e){return "unknown";}
    }
    private android.net.Network wifiDownloadNetwork(boolean enabled)throws IOException{
        if(!enabled)return null;
        try{android.net.ConnectivityManager cm=downloadManager();android.net.Network network=cm==null?null:cm.getActiveNetwork();
            android.net.NetworkCapabilities caps=network==null?null:cm.getNetworkCapabilities(network);
            if(caps!=null&&caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI))return network;
        }catch(RuntimeException ignored){}
        throw new IOException("WIFI_REQUIRED");
    }
    private boolean wifiStillAvailable(android.net.Network network){
        if(network==null)return true;
        try{android.net.ConnectivityManager cm=downloadManager();android.net.NetworkCapabilities caps=cm.getNetworkCapabilities(network);
            return network.equals(cm.getActiveNetwork())&&caps!=null&&caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI);
        }catch(RuntimeException e){return false;}
    }
    private void bindDownloadNetwork(android.net.Network network){
        if(network==null)return;
        OriginalDriveClient.setScopedConnection(url->{if(!wifiStillAvailable(network))throw new IOException("WIFI_REQUIRED");return network.openConnection(url);});
    }
    static final class PreviewRange {
        final String id;final long total;final int generation;long consumed=0;int requests=0;
        PreviewRange(String id,long total,int generation){this.id=id;this.total=total;this.generation=generation;}
        synchronized boolean reserve(long n){if(n<=0||n>OriginalDriveClient.MAX_RANGE||requests>=256||consumed+n>64L*1024*1024)return false;requests++;consumed+=n;return true;}
    }
    private final Map<String,PreviewRange> driveRanges=new ConcurrentHashMap<>();
    private boolean driveBusy,drivePrompt,drivePreview;
    private volatile boolean destroyed;
    private volatile RoomMusicController roomMusic;


    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        UpdateFinishedReceiver.homeOpened(this);
        readingDb=new ReadingDb(this);
        roomMusic=new RoomMusicController(new AndroidRoomMusic(this));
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
        view.addJavascriptInterface(new LocalSpeech(), "BookhavenLocalSpeech");
        view.addJavascriptInterface(new LegacySpeech(), "BookhavenAndroid");
        updates=new UpdateController(this,j->{if(view!=null&&trustedDownloadBridge)view.evaluateJavascript("window.dispatchEvent(new CustomEvent('bh-private-update',{detail:"+j.toString()+"}))",null);});
        view.addJavascriptInterface(new UpdateBridge(),"BookhavenUpdates");
        view.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest req) {
                return assetResponse(req);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req) {
                return !isLocal(req.getUrl()) || (req.isForMainFrame() && !isPageRoute(req.getUrl().getPath()));
            }
            @Override public void onPageStarted(WebView w, String url, android.graphics.Bitmap icon) {Uri page=Uri.parse(url==null?"":url);trustedDownloadBridge=isLocal(page)&&isPageRoute(page.getPath());if(tts!=null)tts.stop();ReaderService.clear(MainActivity.this);if(exportFile!=null&&!exportSaving)finishExport("cancelled","Exportación cancelada al cambiar de pantalla.");}
            @Override public void onPageFinished(WebView w, String url) {
                Uri page=Uri.parse(url==null?"":url);trustedDownloadBridge=isLocal(page)&&isPageRoute(page.getPath());
                if (url != null && url.startsWith(ORIGIN + "/")) installSpeechShim();
            }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = cb;
                Intent open = BookDocumentPicker.create(params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(open, PICK_FILE); }
                catch (ActivityNotFoundException unavailable) {
                    chooser = null; cb.onReceiveValue(null);
                    Toast.makeText(MainActivity.this,"No hay selector de documentos disponible.",Toast.LENGTH_LONG).show();
                }
                return true;
            }
        });
        tts = new TextToSpeech(this, status -> {
            ttsReady = status == TextToSpeech.SUCCESS;
            if (!ttsReady) return;
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { if(!isExportId(id))notifySpeech(id,"start"); }
                @Override public void onDone(String id) { if(isExportId(id))runOnUiThread(()->completeSynthesis(id));else notifySpeech(id,"end"); }
                @Override public void onError(String id) { if(isExportId(id))runOnUiThread(()->failExport(id,"El motor no logró generar audio."));else notifySpeech(id,"error"); }
                @Override public void onError(String id,int error) { if(isExportId(id))runOnUiThread(()->failExport(id,"El motor no logró generar audio."));else notifySpeech(id,"error"); }
                @Override public void onRangeStart(String id,int start,int end,int frame) { notifyLegacyRange(id,start); }
                @Override public void onStop(String id,boolean interrupted) { /* Explicit cancellation is not speech completion. */ }
            });
            runOnUiThread(() -> { if(view != null) view.evaluateJavascript("window.__bookhavenVoicesChanged&&window.__bookhavenVoicesChanged();window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{type:'voices',id:''}}))",null); });
        });
        view.loadUrl(HOME);
    }

    private static boolean isLocal(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getHost()) && uri.getUserInfo()==null && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private static boolean isPageRoute(String path) {
        return path==null || path.equals("/") || path.equals("/prototype/") || path.equals("/prototype/index.html");
    }
    private void clearDriveFiles(){
        for(File f:driveFiles.values())f.delete();driveFiles.clear();driveRanges.clear();
    }
    private WebResourceResponse driveFileResponse(WebResourceRequest req,String path){
        if(req.isForMainFrame()||!path.matches("/__native_drive/[a-f0-9]{32}")||req.getUrl().getQuery()!=null)return error(404,"Not Found");
        if(req.getRequestHeaders().keySet().stream().anyMatch(k->"range".equalsIgnoreCase(k)))return error(416,"Range Not Satisfiable");
        File file=driveFiles.remove(path.substring("/__native_drive/".length()));
        if(file==null)return error(404,"Not Found");
        try{
            Map<String,String> headers=new HashMap<>();
            headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");
            headers.put("Content-Length",Long.toString(file.length()));
            InputStream stream=new FilterInputStream(new FileInputStream(file)){
                @Override public void close()throws IOException{try{super.close();}finally{file.delete();}}
            };
            String fileName=file.getName();int dot=fileName.lastIndexOf('.');
            String mime=OriginalDriveClient.mimeFor(dot<0?"":fileName.substring(dot+1));
            if(mime==null){stream.close();return error(404,"Not Found");}
            return new WebResourceResponse(mime,null,200,"OK",headers,stream);
        }catch(IOException e){file.delete();return error(404,"Not Found");}
    }
    private WebResourceResponse driveRangeResponse(WebResourceRequest req,String path){
        if(req.isForMainFrame()||req.getUrl().getQuery()!=null||
            !path.matches("/__native_drive_range/[a-f0-9]{32}/[0-9]{1,10}/[0-9]{1,10}"))return error(404,"Not Found");
        String[] parts=path.split("/");
        PreviewRange entry=driveRanges.get(parts[2]);
        if(entry==null||entry.generation!=driveGeneration||destroyed)return error(404,"Not Found");
        try{
            long start=Long.parseLong(parts[3]),end=Long.parseLong(parts[4]);
            if(start<0||end>entry.total||!entry.reserve(end-start))return error(416,"Range Not Satisfiable");
            OriginalDriveClient.RangePart range=originalDrive.pdfRange(entry.id,start,end,entry.total);
            if(entry.generation!=driveGeneration||destroyed)return error(404,"Cancelled");
            Map<String,String> headers=new HashMap<>();
            headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");
            headers.put("Content-Length",Integer.toString(range.bytes.length));
            return new WebResourceResponse("application/octet-stream",null,200,"OK",headers,new ByteArrayInputStream(range.bytes));
        }catch(Exception ex){return error(502,"Range unavailable");}
    }
    private WebResourceResponse assetResponse(WebResourceRequest req) {
        Uri uri=req.getUrl();
        if (!isLocal(uri)) return error(403,"Forbidden");
        if (!"GET".equalsIgnoreCase(req.getMethod())) return error(405,"Method Not Allowed");
        String path = uri.getPath();
        if (path == null || path.equals("/") || path.equals("/prototype/")) path = "/prototype/index.html";
        // The native bridge is available only to bundled WebView navigation. Reject traversal.
        if (!path.startsWith("/") || path.contains("\\") || path.contains("..") || path.indexOf(0)>=0) return error(403,"Forbidden");
        if(path.startsWith("/__native_drive_range/"))return driveRangeResponse(req,path);
        if(path.startsWith("/__native_drive/"))return driveFileResponse(req,path);
        String rel = path.substring(1);
        if (!rel.startsWith("prototype/") && !rel.startsWith("assets/") && !rel.startsWith("motion-assets/") && !rel.startsWith("flow-assets/") && !rel.startsWith("flow-animations/")) return error(404,"Not Found");
        String mime=mime(rel);
        Map<String,String> headers=new HashMap<>();
        headers.put("X-Content-Type-Options","nosniff");
        headers.put("Cache-Control","no-store");
        headers.put("Access-Control-Allow-Origin",ORIGIN);
        headers.put("Content-Security-Policy","default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'");
        try {
            String range = null;
            for(Map.Entry<String,String> e:req.getRequestHeaders().entrySet()) if ("range".equalsIgnoreCase(e.getKey())) range=e.getValue();
            if(range!=null && range.matches("bytes=[0-9]*-[0-9]*")) {
                long size; InputStream in;
                try(AssetFileDescriptor afd=getAssets().openFd(rel)) {
                    size=afd.getLength();
                } catch(IOException compressed) {
                    try (InputStream all=getAssets().open(rel)) {
                        byte[] data=readAll(all,64*1024*1024);
                        size=data.length;
                        return rangeResponse(new ByteArrayInputStream(data),range,size,mime,headers);
                    }
                }
                in=getAssets().open(rel);
                return rangeResponse(in,range,size,mime,headers);
            }
            return new WebResourceResponse(mime,text(mime)?"UTF-8":null,200,"OK",headers,getAssets().open(rel));
        } catch(Exception miss) {
            return error(404,"Not Found");
        }
    }

    private WebResourceResponse rangeResponse(InputStream in,String range,long size,String mime,Map<String,String> headers) throws IOException {
        String[] r=range.substring(6).split("-",-1);
        long start=r[0].isEmpty()?Math.max(0,size-Long.parseLong(r[1])):Long.parseLong(r[0]);
        long end=r[1].isEmpty()||r[0].isEmpty()?size-1:Math.min(size-1,Long.parseLong(r[1]));
        if(start<0||end<start||start>=size) { in.close(); return error(416,"Range Not Satisfiable"); }
        long left=start; while(left>0) {long n=in.skip(left);if(n<=0){if(in.read()<0)break;n=1;}left-=n;}
        final long bytes=end-start+1;
        InputStream bounded=new FilterInputStream(in) {
            long remaining=bytes;
            @Override public int read() throws IOException {if(remaining<=0)return -1;int n=super.read();if(n>=0)remaining--;return n;}
            @Override public int read(byte[] b,int off,int len)throws IOException {if(remaining<=0)return -1;int n=super.read(b,off,(int)Math.min(remaining,len));if(n>0)remaining-=n;return n;}
        };
        headers.put("Content-Range","bytes "+start+"-"+end+"/"+size);headers.put("Content-Length",Long.toString(bytes));headers.put("Accept-Ranges","bytes");
        return new WebResourceResponse(mime,null,206,"Partial Content",headers,bounded);
    }

    private static byte[] readAll(InputStream stream,int max)throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] b=new byte[8192];
        for(int n;(n=stream.read(b))!=-1;) {if(out.size()+n>max)throw new IOException("asset too large");out.write(b,0,n);}
        return out.toByteArray();
    }

    private static boolean text(String mime){return mime.startsWith("text/")||mime.equals("application/javascript")||mime.equals("application/json")||mime.equals("image/svg+xml");}
    private static String mime(String file) {
        String ext=MimeTypeMap.getFileExtensionFromUrl(file).toLowerCase(Locale.ROOT);
        switch(ext) {
            case "mjs": case "js": return "application/javascript";
            case "json": return "application/json";
            case "wasm": return "application/wasm";
            case "bcmap": case "pfb": case "icc": return "application/octet-stream";
            case "ttf": return "font/ttf";
            case "woff": return "font/woff";
            case "woff2": return "font/woff2";
            case "webp": return "image/webp";
            case "svg": return "image/svg+xml";
            case "epub": return "application/epub+zip";
            case "cbz": return "application/vnd.comicbook+zip";
            case "cbr": return "application/vnd.comicbook-rar";
            case "mp4": return "video/mp4";
            case "webm": return "video/webm";
            case "ogg": return "audio/ogg";
            default:
                String mime=MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                return mime==null?"application/octet-stream":mime;
        }
    }
    private static WebResourceResponse error(int code,String reason){
        return new WebResourceResponse("text/plain","UTF-8",code,reason,new HashMap<>(),new ByteArrayInputStream(reason.getBytes(StandardCharsets.UTF_8)));
    }

    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grantResults){
        super.onRequestPermissionsResult(request,permissions,grantResults);
        if(request==UpdateController.UPDATE_NOTIFICATION_REQUEST&&updates!=null&&!destroyed)updates.install();
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request==SAVE_WAV){
            if(exportFile!=null&&exportSaving){
                Uri uri=(result==RESULT_OK&&data!=null)?data.getData():null;
                if(uri==null||!"content".equals(uri.getScheme()))finishExport("cancelled","Exportación cancelada.");
                else saveValidatedWav(uri);
            }
            return;
        }
        if(request==PICK_FILE && chooser!=null) {
            Uri[] picked=WebChromeClient.FileChooserParams.parseResult(result,data);
            if(result==RESULT_OK && data!=null && data.getClipData()!=null) {
                int n=data.getClipData().getItemCount();picked=new Uri[n];
                for(int i=0;i<n;i++)picked[i]=data.getClipData().getItemAt(i).getUri();
            }
            if (picked!=null) {
                ArrayList<Uri> explicit=new ArrayList<>();
                for(Uri candidate:picked)if(candidate!=null && "content".equals(candidate.getScheme()))explicit.add(candidate);
                picked=explicit.isEmpty()?null:explicit.toArray(new Uri[0]);
            }
            chooser.onReceiveValue(picked);chooser=null;
        }
    }

    static boolean isInstalledLocalVoice(Voice v) {
        return v!=null && v.getLocale()!=null && !v.getLocale().getLanguage().isEmpty()
            && !v.isNetworkConnectionRequired() && (v.getFeatures()==null || !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED));
    }
    private Voice localVoice(String name) {
        if(!ttsReady||tts==null)return null;
        Set<Voice> voices=tts.getVoices();if(voices==null)return null;
        Voice fallback=null;
        for(Voice v:voices) {
            if(!isInstalledLocalVoice(v))continue;
            if(v.getName().equals(name))return v;
            if("es".equals(v.getLocale().getLanguage()) && (fallback==null||(!fallback.getLocale().getCountry().equals("CL")&&v.getLocale().getCountry().equals("CL"))))fallback=v;
        }
        return (name==null||name.isEmpty())?fallback:null;
    }
    public final class LocalSpeech {
        @JavascriptInterface public String voices() {
            JSONArray result = new JSONArray();
            if(ttsReady&&tts!=null) {
                Set<Voice> vs=tts.getVoices();
                ArrayList<Voice> ordered=new ArrayList<>();
                if(vs!=null)for(Voice v:vs)if(isInstalledLocalVoice(v))ordered.add(v);
                ordered.sort(Comparator.comparingInt((Voice v)->"CL".equals(v.getLocale().getCountry())?0:1).thenComparing(v->v.getLocale().toLanguageTag()).thenComparing(Voice::getName));
                for(Voice v:ordered) {
                    try {JSONObject j=new JSONObject();j.put("name",v.getName());j.put("voiceURI",v.getName());j.put("lang",v.getLocale().toLanguageTag());j.put("localService",true);result.put(j);}catch(Exception ignored){}
                }
            }
            return result.toString();
        }
        @JavascriptInterface public void speak(String text,String voice,String id) {
            runOnUiThread(() -> {
                if(exportFile!=null){notifySpeech(id,"error");return;}
                Voice selected=localVoice(voice);
                if(selected==null||text==null||text.isEmpty()||text.length()>4000) {notifySpeech(id,"error");return;}
                if(tts.setVoice(selected)!=TextToSpeech.SUCCESS){notifySpeech(id,"error");return;}tts.setSpeechRate(0.95f);
                int rc=tts.speak(text,TextToSpeech.QUEUE_FLUSH,null,id);
                if(rc!=TextToSpeech.SUCCESS)notifySpeech(id,"error");
            });
        }
        @JavascriptInterface public void stop() {runOnUiThread(()->{if(tts!=null)tts.stop();});}
    }

    private static String bounded(String text, int size) {
        return text == null ? "" : text.substring(0, Math.min(size, text.length()));
    }

    private Bitmap loadMediaCover(String src) {
        if (src.equals(coverRef)) return mediaCover;
        coverRef = src; mediaCover = null;
        try {
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inSampleSize = 2;
            if (src.length() <= 500000 && (src.startsWith("data:image/jpeg;base64,") ||
                       src.startsWith("data:image/png;base64,") || src.startsWith("data:image/webp;base64,"))) {
                byte[] bytes = Base64.decode(src.substring(src.indexOf(',') + 1), Base64.DEFAULT);
                options.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
                if (options.outWidth > 0 && options.outHeight > 0) {
                    options.inSampleSize = Math.max(1, Integer.highestOneBit(Math.max(options.outWidth, options.outHeight) / 320));
                    options.inJustDecodeBounds = false;
                    mediaCover = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
                }
            }
        } catch (Exception ignored) { /* neutral cover supplied by system */ }
        return mediaCover;
    }

    private static final class ReadingDb extends SQLiteOpenHelper {
        ReadingDb(Context context) { super(context, "bookhaven-reading.db", null, 2); }
        @Override public void onCreate(SQLiteDatabase db) {
            db.execSQL("CREATE TABLE position (book TEXT PRIMARY KEY, page INTEGER NOT NULL, block INTEGER NOT NULL, narrating INTEGER NOT NULL, updatedAt INTEGER NOT NULL, structureVersion INTEGER NOT NULL DEFAULT 0)");
        }
        @Override public void onUpgrade(SQLiteDatabase db, int previous, int next) {
            if (previous < 2) db.execSQL("ALTER TABLE position ADD COLUMN structureVersion INTEGER NOT NULL DEFAULT 0");
        }
    }

    void handleTransport(String command) {
        if (view==null || isFinishing()) return;
        if(("pause".equals(command)||"stop".equals(command))&&tts!=null)tts.stop();
        view.evaluateJavascript("window.dispatchEvent(new CustomEvent('bh-media-control',{detail:"+JSONObject.quote(command)+"}))",null);
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if(ReaderService.OPEN.equals(intent.getAction()))handleTransport("open");
    }

    private boolean isExportId(String id){return id!=null&&id.startsWith("export-");}
    private void exportEvent(String state,String message){
        if(view==null)return;
        view.evaluateJavascript("window.dispatchEvent(new CustomEvent('bh-wav-export',{detail:{state:"+JSONObject.quote(state)+",message:"+JSONObject.quote(message)+"}}))",null);
    }
    private void finishExport(String state,String message){
        if(exportTimeout!=null){exportHandler.removeCallbacks(exportTimeout);exportTimeout=null;}
        if(exportFile!=null){exportFile.delete();exportFile=null;}
        exportId=null;exportTitle=null;exportSaving=false;
        exportEvent(state,message);
    }
    private void failExport(String id,String message){if(id!=null&&id.equals(exportId))finishExport("error",message);}
    private void completeSynthesis(String id){
        if(id==null||!id.equals(exportId)||exportSaving)return;
        if(exportTimeout!=null){exportHandler.removeCallbacks(exportTimeout);exportTimeout=null;}
        if(!WavValidator.valid(exportFile)){finishExport("error","El motor no devolvió un WAV PCM válido de hasta 16 MB.");return;}
        exportSaving=true;
        Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT);
        save.addCategory(Intent.CATEGORY_OPENABLE);save.setType("audio/wav");
        save.putExtra(Intent.EXTRA_TITLE,exportTitle+".wav");
        save.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        exportEvent("saving","Audio generado. Elige dónde guardar el WAV.");
        try{startActivityForResult(save,SAVE_WAV);}
        catch(ActivityNotFoundException e){finishExport("error","No hay selector de destino disponible.");}
    }
    private void saveValidatedWav(Uri uri){
        File f=exportFile;
        if(!WavValidator.valid(f)){finishExport("error","El WAV temporal ya no es válido.");return;}
        // Bounded file (16 MB), copy off the UI thread to SAF's explicitly chosen destination.
        new Thread(()->{
            boolean ok=false;
            try(InputStream in=new FileInputStream(f);OutputStream out=getContentResolver().openOutputStream(uri,"w")){
                if(out!=null){byte[] buf=new byte[8192];for(int n;(n=in.read(buf))!=-1;)out.write(buf,0,n);out.flush();ok=true;}
            }catch(Exception e){ok=false;}
            final boolean saved=ok;
            runOnUiThread(()->{
                if(f!=exportFile)return;
                finishExport(saved?"saved":"error",saved?"WAV guardado en el destino elegido.":"No se pudo escribir el WAV en el destino elegido.");
            });
        },"bookhaven-wav-save").start();
    }

    private boolean trustedDrivePage(){
        if(view==null||isFinishing()||destroyed)return false;
        Uri location=Uri.parse(view.getUrl()==null?"":view.getUrl());
        return isLocal(location)&&isPageRoute(location.getPath());
    }
    private void driveEvent(String state,String message,JSONObject fields){
        if(!trustedDrivePage())return;
        try{
            JSONObject data=fields==null?new JSONObject():fields;
            data.put("state",state);data.put("message",message);
            view.evaluateJavascript("window.dispatchEvent(new CustomEvent('bh-original-library',{detail:"+data.toString()+"}))",null);
        }catch(Exception ignored){}
    }
    private void driveError(int generation,Exception error){
        String code=error.getMessage()==null?"":error.getMessage();
        String message="No se pudo acceder a la biblioteca original. Comprueba la conexión e inténtalo de nuevo.";
        if(code.equals("AUTH_NOT_RELEASED_OR_DENIED")||code.startsWith("AUTH_"))message="La clave no fue aceptada o la biblioteca aún no está habilitada. No se abrió una sesión.";
        else if(code.equals("INVALID_PASSWORD_LENGTH"))message="Introduce una clave de entre 12 y 256 caracteres.";
        else if(code.equals("SESSION_REQUIRED"))message="La sesión de la biblioteca venció o no está autorizada. Vuelve a conectar.";
        else if(code.equals("TOO_LARGE"))message="El archivo supera el límite de importación admitido para su formato.";
        else if(code.equals("INVALID_PDF")||code.equals("UNEXPECTED_CONTENT"))message="La biblioteca no devolvió un archivo válido para el formato solicitado.";
        final String result=message;
        runOnUiThread(()->{if(generation!=driveGeneration||destroyed)return;driveBusy=false;driveV2Operation=false;
            if(code.equals("SESSION_REQUIRED")||code.startsWith("AUTH_")){driveTitles=Collections.emptyMap();clearDriveV2();}
            driveEvent(code.equals("SESSION_REQUIRED")?"disconnected":"error",result,null);
        });
    }
    private static String safeCatalogText(String value,int cap){
        if(value==null)return "";
        return value.replaceAll("[\\p{Cc}\\p{Cf}]","").trim().substring(0,Math.min(cap,value.replaceAll("[\\p{Cc}\\p{Cf}]","").trim().length()));
    }
    private JSONArray parseOriginalCatalog(byte[] bytes,int generation)throws Exception{
        JSONArray incoming=new JSONObject(new String(bytes,StandardCharsets.UTF_8)).getJSONArray("books");
        if(incoming.length()>200)throw new IOException("CATALOG_TOO_LARGE");
        JSONArray sanitized=new JSONArray();Map<String,String> accepted=new HashMap<>();
        for(int i=0;i<incoming.length();i++){
            JSONObject b=incoming.getJSONObject(i);
            String id=b.getString("id"),title=safeCatalogText(b.getString("title"),160),theme=safeCatalogText(b.getString("theme"),80);
            if(!OriginalDriveClient.validId(id)||title.isEmpty()||accepted.containsKey(id))throw new IOException("INVALID_CATALOG");
            accepted.put(id,title);
            JSONObject item=new JSONObject();item.put("id",id);item.put("title",title);item.put("theme",theme);sanitized.put(item);
        }
        if(generation==driveGeneration&&!destroyed)driveTitles=Collections.unmodifiableMap(accepted);
        return sanitized;
    }
    private void queryCatalog(int generation,boolean login){
        try{
            JSONArray books=parseOriginalCatalog(originalDrive.catalog(),generation);
            runOnUiThread(()->{if(generation!=driveGeneration||destroyed)return;driveBusy=false;
                try{JSONObject fields=new JSONObject();fields.put("books",books);
                    if(login)driveEvent("connected","Sesión de biblioteca original verificada.",null);
                    driveEvent("catalog","Biblioteca original conectada.",fields);
                }catch(Exception ignored){}
            });
        }catch(Exception e){if(login)originalDrive.clear();driveError(generation,e);}
    }
    private void openOriginalPrompt(boolean v2){
        if(!trustedDrivePage()||driveBusy||drivePrompt)return;
        EditText field=new EditText(this);
        field.setSingleLine(true);
        field.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        field.setFilters(new InputFilter[]{new InputFilter.LengthFilter(256)});
        if(Build.VERSION.SDK_INT>=26)field.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        field.setHint("Clave original de Bookhaven");
        drivePrompt=true;
        final boolean[] submitted={false};
        AlertDialog dialog=new AlertDialog.Builder(this)
            .setTitle("Conectar biblioteca original")
            .setMessage("Introduce tu clave existente. Se envía únicamente al servidor original de Bookhaven mediante HTTPS. No se guarda ni se comparte con la interfaz.")
            .setView(field).setNegativeButton("Cancelar",(d,w)->field.getText().clear())
            .setPositiveButton("Conectar",(d,w)->{
                submitted[0]=true;
                android.text.Editable value=field.getText();
                char[] password=new char[value.length()];value.getChars(0,value.length(),password,0);value.clear();
                if(password.length<12||password.length>256){Arrays.fill(password,'\0');driveEvent("error","Introduce una clave de entre 12 y 256 caracteres.",null);return;}
                int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=false;driveTitles=Collections.emptyMap();clearDriveV2();clearDriveFiles();driveEvent("connecting","Conectando con la biblioteca original…",null);
                driveExecutor.execute(()->{
                    try{
                        originalDrive.login(password);
                        if(v2)runOnUiThread(()->{
                            if(generation!=driveGeneration||destroyed)return;
                            driveBusy=false;driveV2Operation=false;
                            driveEvent("connected","Sesión original autenticada; solicitando catálogo.",null);
                        });
                        else queryCatalog(generation,true);
                    }
                    catch(Exception e){originalDrive.clear();driveError(generation,e);}
                    finally{Arrays.fill(password,'\0');}
                });
            }).create();
        dialog.setOnDismissListener(d->{field.getText().clear();drivePrompt=false;if(!submitted[0])driveEvent("error","Conexión cancelada; no se envió la clave.",null);});
        dialog.show();if(dialog.getWindow()!=null)dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }
    public final class UpdateBridge {
        @JavascriptInterface public String status(){return trustedDownloadBridge&&!destroyed&&updates!=null?updates.status():"{}";}
        @JavascriptInterface public void check(boolean manual){if(trustedDownloadBridge&&!destroyed&&updates!=null)updates.check(manual);}
        @JavascriptInterface public void link(){if(trustedDownloadBridge&&!destroyed&&updates!=null)updates.link();}
        @JavascriptInterface public void download(){if(trustedDownloadBridge&&!destroyed&&updates!=null)updates.download();}
        @JavascriptInterface public void cancel(){if(trustedDownloadBridge&&!destroyed&&updates!=null)updates.cancel();}
        @JavascriptInterface public void install(){if(trustedDownloadBridge&&!destroyed&&updates!=null)updates.install();}
    }
    public final class LegacySpeech {
        @JavascriptInterface public void connectOriginalLibrary(){runOnUiThread(()->openOriginalPrompt(false));}
        @JavascriptInterface public void connectOriginalLibraryV2(){runOnUiThread(()->openOriginalPrompt(true));}
        @JavascriptInterface public void refreshOriginalLibrary(){
            runOnUiThread(()->{
                if(!trustedDrivePage()||driveBusy)return;int generation=++driveGeneration;driveBusy=true;drivePreview=false;clearDriveFiles();
                driveEvent("connecting","Actualizando catálogo…",null);
                driveExecutor.execute(()->queryCatalog(generation,false));
            });
        }
        @JavascriptInterface public void disconnectOriginalLibrary(){
            runOnUiThread(()->{
                if(!trustedDrivePage())return;int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=false;driveTitles=Collections.emptyMap();clearDriveV2();clearDriveFiles();
                driveExecutor.execute(()->{originalDrive.logout();runOnUiThread(()->{if(generation!=driveGeneration||destroyed)return;driveBusy=false;driveTitles=Collections.emptyMap();driveEvent("disconnected","Sesión original cerrada; los libros importados permanecen locales.",null);});});
            });
        }
        @JavascriptInterface public String downloadNetworkState(){return trustedDownloadBridge&&!destroyed?networkState():"unknown";}
        @JavascriptInterface public long availableDownloadBytes(){return trustedDownloadBridge&&!destroyed?getCacheDir().getUsableSpace():0L;}
        @JavascriptInterface public void setOriginalWifiOnly(boolean enabled){runOnUiThread(()->{if(trustedDrivePage())driveWifiOnly=enabled;});}
        @JavascriptInterface public void refreshOriginalLibraryV2(String folder,String cursor){
            runOnUiThread(()->{
                if(!trustedDrivePage())return;
                if(folder==null||cursor==null||(!folder.isEmpty()&&!driveV2Folders.contains(folder))||
                    (!cursor.isEmpty()&&!folder.equals(driveV2Cursors.get(cursor)))){driveEvent("error","Carpeta o página no autorizada.",null);return;}
                if(driveBusy&&!drivePreview){driveEvent("error","Otra operación en curso.",null);return;}
                int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=true;clearDriveFiles();
                if(folder.isEmpty()&&cursor.isEmpty())clearDriveV2();
                driveExecutor.execute(()->{
                    try{
                        JSONObject data=new JSONObject(new String(originalDrive.catalogV2(folder,cursor),StandardCharsets.UTF_8));
                        JSONArray fs=data.getJSONArray("folders"),bs=data.getJSONArray("books");
                        if(fs.length()+bs.length()>50)throw new IOException("INVALID_CATALOG");
                        JSONArray folders=new JSONArray(),books=new JSONArray();
                        Map<String,DriveV2Book> nextBooks=new HashMap<>();Set<String> nextFolders=new HashSet<>();
                        for(int n=0;n<fs.length();n++){JSONObject b=fs.getJSONObject(n);String id=b.getString("id"),title=safeCatalogText(b.getString("title"),160);
                            if(!OriginalDriveClient.v2Id(id)||title.isEmpty()||!nextFolders.add(id))throw new IOException("INVALID_CATALOG");
                            folders.put(new JSONObject().put("id",id).put("title",title));}
                        for(int n=0;n<bs.length();n++){JSONObject b=bs.getJSONObject(n);String id=b.getString("id"),title=safeCatalogText(b.getString("title"),160),format=b.getString("format"),version=b.getString("modifiedTime"),theme=safeCatalogText(b.optString("theme",""),80);long bytes=b.getLong("size");
                            if(!OriginalDriveClient.v2Id(id)||title.isEmpty()||!OriginalDriveClient.v2Version(version)||bytes<=0||bytes>9007199254740991L||(!"cbr".equals(format)&&OriginalDriveClient.mimeFor(format)==null)||nextBooks.containsKey(id))throw new IOException("INVALID_CATALOG");
                            boolean importable=b.optBoolean("importable",true)&&OriginalDriveClient.capFor(format)>=bytes;
                            nextBooks.put(id,new DriveV2Book(id,title,format,version,bytes,importable));
                            JSONObject item=new JSONObject().put("id",id).put("title",title).put("format",format).put("modifiedTime",version).put("size",bytes).put("theme",theme).put("importable",importable);
                            String legacyId=b.optString("legacyId","");
                            if("pdf".equals(format)&&legacyId.matches("[a-f0-9]{40}"))item.put("legacyId",legacyId);
                            books.put(item);}
                        String next=data.isNull("nextCursor")?"":data.getString("nextCursor");
                        if(!next.isEmpty()&&!OriginalDriveClient.v2Cursor(next))throw new IOException("INVALID_CATALOG");
                        runOnUiThread(()->{if(generation!=driveGeneration||destroyed)return;driveBusy=false;driveV2Operation=false;
                            if(driveV2Books.size()+nextBooks.size()>20000||driveV2Folders.size()+nextFolders.size()>20000||driveV2Cursors.size()>20000){driveEvent("error","Catálogo supera el límite local.",null);return;}
                            driveV2Books.putAll(nextBooks);driveV2Folders.addAll(nextFolders);if(!next.isEmpty())driveV2Cursors.put(next,folder);
                            try{driveEvent("catalogV2","Página del catálogo recibida.",new JSONObject().put("folder",folder).put("folders",folders).put("books",books).put("nextCursor",next.isEmpty()?JSONObject.NULL:next));}catch(Exception ignored){}
                        });
                    }catch(Exception e){
                        if(folder.isEmpty()&&cursor.isEmpty()&&"V2_UNSUPPORTED".equals(e.getMessage())){
                            try{
                                JSONArray legacy=parseOriginalCatalog(originalDrive.catalog(),generation);
                                runOnUiThread(()->{
                                    if(generation!=driveGeneration||destroyed)return;
                                    driveBusy=false;driveV2Operation=false;clearDriveV2();
                                    try{driveEvent("catalogLegacy","El servidor actual solo admite el catálogo PDF anterior.",
                                        new JSONObject().put("books",legacy).put("legacyFallback",true));}catch(Exception ignored){}
                                });
                            }catch(Exception auth){originalDrive.clear();driveError(generation,new IOException("SESSION_REQUIRED"));}
                        }else driveError(generation,e);
                    }
                });
            });
        }
        @JavascriptInterface public void cancelOriginalLibraryV2(){runOnUiThread(()->{
            if(!trustedDrivePage()||!driveV2Operation)return;driveGeneration++;driveBusy=false;drivePreview=false;driveV2Operation=false;clearDriveFiles();
        });}
        @JavascriptInterface public void importOriginalBook(String id,String format,String modifiedTime,long size){
            runOnUiThread(()->{
                if(!trustedDrivePage())return;DriveV2Book book=id==null?null:driveV2Books.get(id);
                if(book==null||!book.importable||!book.format.equals(format)||!book.version.equals(modifiedTime)||book.size!=size||OriginalDriveClient.capFor(format)<size){
                    driveEvent("error","Archivo no autorizado, formato no habilitado o tamaño superior al límite local.",null);return;
                }
                if(driveBusy&&!drivePreview){driveEvent("error","Otra operación en curso.",null);return;}
                if(size>getCacheDir().getUsableSpace()){driveEvent("error","No hay espacio suficiente.",null);return;}
                final android.net.Network wifi;try{wifi=wifiDownloadNetwork(driveWifiOnly);}catch(IOException e){driveEvent("error","La descarga requiere Wi-Fi.",null);return;}
                int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=true;clearDriveFiles();driveEvent("importing","Descargando archivo seleccionado por rangos…",null);
                driveExecutor.execute(()->{File file=null;
                    try{bindDownloadNetwork(wifi);file=File.createTempFile("bookhaven-drive-","."+format,getCacheDir());originalDrive.downloadV2(id,format,modifiedTime,size,file,()->generation!=driveGeneration||destroyed||!wifiStillAvailable(wifi));File ready=file;
                        runOnUiThread(()->{if(generation!=driveGeneration||destroyed){ready.delete();return;}driveBusy=false;driveV2Operation=false;
                            String token=UUID.randomUUID().toString().replace("-","");driveFiles.put(token,ready);
                            exportHandler.postDelayed(()->{File expired=driveFiles.remove(token);if(expired!=null)expired.delete();else ready.delete();},120000);
                            try{driveEvent("importReady","Archivo recibido. Importando copia local…",new JSONObject().put("id",id).put("title",book.title).put("format",format).put("size",size).put("url","/__native_drive/"+token));}
                            catch(Exception e){driveFiles.remove(token);ready.delete();}
                        });
                    }catch(Exception e){if(file!=null)file.delete();driveError(generation,e);}finally{OriginalDriveClient.setScopedConnection(null);}
                });
            });
        }
        @JavascriptInterface public void previewOriginalPdf(String id){previewOriginal(id,false);}
        @JavascriptInterface public void previewOriginalPdfExplicit(String id){previewOriginal(id,true);}
        private void previewOriginal(String id,boolean explicit){
            runOnUiThread(()->{
                if(!trustedDrivePage())return;
                if(driveBusy||!OriginalDriveClient.validId(id)||!driveTitles.containsKey(id)){
                    try{JSONObject fields=new JSONObject();fields.put("id",id);driveEvent("previewError","Vista previa no disponible en esta sesión.",fields);}catch(Exception ignored){}
                    return;
                }
                int generation=++driveGeneration;driveBusy=true;drivePreview=true;clearDriveFiles();
                String title=driveTitles.get(id);
                driveExecutor.execute(()->{
                    File file=null;
                    try{
                        // A range probe returns metadata without downloading the whole book.
                        try{
                            OriginalDriveClient.RangePart probe=originalDrive.pdfRange(id,0,16,0);
                            if(probe.bytes.length<5||!new String(probe.bytes,StandardCharsets.US_ASCII).startsWith("%PDF-"))throw new IOException("INVALID_PDF");
                            runOnUiThread(()->{
                                if(generation!=driveGeneration||destroyed)return;
                                driveBusy=false;String token=UUID.randomUUID().toString().replace("-","");
                                PreviewRange entry=new PreviewRange(id,probe.total,generation);
                                driveRanges.put(token,entry);
                                exportHandler.postDelayed(()->driveRanges.remove(token,entry),120000);
                                try{JSONObject fields=new JSONObject();fields.put("id",id);fields.put("url","/__native_drive_range/"+token);
                                    fields.put("size",probe.total);driveEvent("rangeReady","Cargando cubiertas por segmentos.",fields);}
                                catch(Exception e){driveRanges.remove(token);}
                            });
                            return;
                        }catch(IOException rangeError){
                            if("SESSION_REQUIRED".equals(rangeError.getMessage()))throw rangeError;
                            // For servers that ignore ranges, retain a bounded full preview.
                            if(generation!=driveGeneration||destroyed)return;
                        }
                        file=File.createTempFile("bookhaven-drive-preview-", ".pdf",getCacheDir());
                        originalDrive.previewPdf(id,file,()->generation!=driveGeneration||destroyed,explicit);File ready=file;
                        runOnUiThread(()->{
                            if(generation!=driveGeneration||destroyed){ready.delete();return;}
                            driveBusy=false;String token=UUID.randomUUID().toString().replace("-","");
                            driveFiles.put(token,ready);
                            exportHandler.postDelayed(()->{File expired=driveFiles.remove(token);if(expired!=null)expired.delete();else ready.delete();},30000);
                            try{JSONObject fields=new JSONObject();fields.put("id",id);fields.put("title",title);fields.put("url","/__native_drive/"+token);driveEvent("previewReady","Vista previa temporal.",fields);}
                            catch(Exception e){driveFiles.remove(token);ready.delete();}
                        });
                    }catch(Exception e){
                        if(file!=null)file.delete();
                        String code=e.getMessage()==null?"":e.getMessage();
                        runOnUiThread(()->{
                            if(generation!=driveGeneration||destroyed)return;driveBusy=false;drivePreview=false;
                            try{JSONObject fields=new JSONObject();fields.put("id",id);
                                driveEvent("previewError",code.equals("PREVIEW_TOO_LARGE")?"El PDF supera 64 MiB y el servidor no admitió segmentos.":"Vista previa temporal no disponible.",fields);
                            }catch(Exception ignored){}
                            if(code.equals("SESSION_REQUIRED")){driveTitles=Collections.emptyMap();driveEvent("disconnected","La sesión de biblioteca venció. Vuelve a conectar.",null);}
                        });
                    }
                });
            });
        }
        @JavascriptInterface public void cancelOriginalPreview(){
            runOnUiThread(()->{
                if(!trustedDrivePage()||!drivePreview)return;
                driveGeneration++;driveBusy=false;drivePreview=false;clearDriveFiles();
            });
        }
        @JavascriptInterface public void importOriginalPdf(String id){
            runOnUiThread(()->{
                if(!trustedDrivePage()||!OriginalDriveClient.validId(id))return;
                if(driveBusy&&!drivePreview){driveEvent("error","Hay otra operación de biblioteca en curso. Reintenta al finalizar.",null);return;}
                String title=driveTitles.get(id);
                if(title==null){driveEvent("error","El libro no pertenece al catálogo autorizado de esta sesión.",null);return;}
                final android.net.Network wifi;try{wifi=wifiDownloadNetwork(driveWifiOnly);}catch(IOException e){driveEvent("error","La descarga requiere Wi-Fi.",null);return;}
                int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=true;clearDriveFiles();driveEvent("importing","Descargando el PDF seleccionado…",null);
                driveExecutor.execute(()->{
                    File file=null;
                    try{
                        file=File.createTempFile("bookhaven-drive-", ".pdf",getCacheDir());
                        bindDownloadNetwork(wifi);originalDrive.pdf(id,file,()->generation!=driveGeneration||destroyed||!wifiStillAvailable(wifi));File ready=file;
                        runOnUiThread(()->{
                            if(generation!=driveGeneration||destroyed){ready.delete();return;}
                            driveBusy=false;driveV2Operation=false;String token=UUID.randomUUID().toString().replace("-","");
                            driveFiles.put(token,ready);
                            exportHandler.postDelayed(()->{File expired=driveFiles.remove(token);if(expired!=null)expired.delete();else ready.delete();},120000);
                            try{JSONObject fields=new JSONObject();fields.put("id",id);fields.put("title",title);fields.put("url","/__native_drive/"+token);driveEvent("importReady","PDF recibido. Importando la copia local…",fields);}
                            catch(Exception e){driveFiles.remove(token);ready.delete();}
                        });
                    }catch(Exception e){if(file!=null)file.delete();driveError(generation,e);}finally{OriginalDriveClient.setScopedConnection(null);}
                });
            });
        }

        @JavascriptInterface public void exportPassageWav(String text,String voiceURI,String title){
            runOnUiThread(()->{
                if(view==null||isFinishing())return;
                Uri location=Uri.parse(view.getUrl()==null?"":view.getUrl());
                if(!isLocal(location)||!isPageRoute(location.getPath()))return;
                if(exportFile!=null){exportEvent("error","Ya hay una exportación en curso.");return;}
                if(ReaderService.hasSession()||(tts!=null&&tts.isSpeaking())){exportEvent("error","Detén la narración antes de exportar.");return;}
                Voice selected=localVoice(voiceURI);
                if(selected==null||!selected.getName().equals(voiceURI)||text==null||text.trim().isEmpty()||
                    text.length()>Math.min(3000,TextToSpeech.getMaxSpeechInputLength())){
                    exportEvent("error","Selecciona una voz sin conexión y un pasaje de hasta 3000 caracteres.");return;
                }
                if(tts.setVoice(selected)!=TextToSpeech.SUCCESS){exportEvent("error","No se pudo activar la voz local.");return;}
                tts.setSpeechRate(0.95f);
                exportId="export-"+UUID.randomUUID().toString();
                try{exportFile=File.createTempFile("bookhaven-speech-", ".wav",getCacheDir());}
                catch(IOException e){finishExport("error","No se pudo crear el archivo temporal.");return;}
                exportTitle=bounded(title,64).replaceAll("[^A-Za-z0-9áéíóúÁÉÍÓÚñÑ _-]","_").trim();
                if(exportTitle.isEmpty())exportTitle="Bookhaven-pasaje";
                String id=exportId;
                exportTimeout=()->{if(id.equals(exportId)&&!exportSaving){tts.stop();failExport(id,"La síntesis local excedió el tiempo permitido.");}};
                exportHandler.postDelayed(exportTimeout,120000);
                exportEvent("synthesizing","Generando WAV con la voz local.");
                if(tts.synthesizeToFile(text,new Bundle(),exportFile,id)!=TextToSpeech.SUCCESS)failExport(id,"El motor no pudo iniciar la síntesis.");
            });
        }

        @JavascriptInterface public boolean saveReadingPosition(String id, int page, int block, boolean narrating, long time, int structureVersion) {
            if (isFinishing() || id == null || id.isEmpty() || id.length() > 160 || page < 0 || block < 0 || time<0 || time>System.currentTimeMillis()+60000L) return false;
            try {
                ContentValues row = new ContentValues();
                row.put("book", id);
                row.put("page", page);
                row.put("block", block);
                row.put("narrating", narrating ? 1 : 0);
                row.put("updatedAt", time);
                row.put("structureVersion", Math.max(0, structureVersion));
                SQLiteDatabase db=readingDb.getWritableDatabase();
                db.beginTransaction();
                try {
                    try(Cursor existing=db.query("position",new String[]{"updatedAt"},"book=?",new String[]{id},null,null,null)){
                        if(existing.moveToFirst() && existing.getLong(0)>time){db.setTransactionSuccessful();return true;}
                    }
                    boolean saved=db.insertWithOnConflict("position",null,row,SQLiteDatabase.CONFLICT_REPLACE)!=-1;
                    if(saved)db.setTransactionSuccessful();
                    return saved;
                }finally{db.endTransaction();}
            } catch (Exception e) { return false; }
        }
        @JavascriptInterface public String readingPositions() {
            JSONObject result = new JSONObject();
            if (isFinishing()) return "{}";
            try (Cursor rows = readingDb.getReadableDatabase().query("position",
                    new String[]{"book", "page", "block", "narrating", "updatedAt", "structureVersion"}, null, null, null, null, null)) {
                while (rows.moveToNext()) {
                    JSONObject row = new JSONObject();
                    row.put("page", rows.getInt(1)); row.put("block", rows.getInt(2));
                    row.put("narrating", rows.getInt(3) != 0); row.put("updatedAt", rows.getLong(4));
                    row.put("structureVersion", rows.getInt(5));
                    result.put(rows.getString(0), row);
                }
            } catch (Exception ignored) { }
            return result.toString();
        }
        @JavascriptInterface public void forgetReadingPosition(String id) {
            if (!isFinishing() && id != null) try { readingDb.getWritableDatabase().delete("position", "book = ?", new String[]{id}); } catch (Exception ignored) { }
        }
        @JavascriptInterface public void mediaState(String id, String title, int page, int total, String chapter,
                String art, boolean playing, boolean previous, boolean next) {
            if (title == null) return;
            runOnUiThread(() -> {
                if (!isFinishing() && (playing || ReaderService.hasSession())) {
                    ReaderService.update(MainActivity.this, bounded(title,140), Math.max(0,page),
                        Math.max(1,total), bounded(chapter,75), loadMediaCover(art == null ? "" : art), playing, previous, next);
                }
            });
        }
        @JavascriptInterface public void silence(int ms, String id) {
            runOnUiThread(() -> {
                if (exportFile!=null || id==null || !id.matches("(bh|kids)-[0-9]{1,12}") || isFinishing() || tts == null ||
                    tts.playSilentUtterance(Math.max(0, Math.min(1500,ms)),TextToSpeech.QUEUE_ADD,id) != TextToSpeech.SUCCESS)
                    notifySpeech(id,"error");
            });
        }
        @JavascriptInterface public void endMedia() {
            runOnUiThread(() -> ReaderService.clear(MainActivity.this));
        }

        @JavascriptInterface public void setRoomMusic(String track,double gain,boolean enabled) {
            if(!Double.isFinite(gain)||!("herbs".equals(track)||"snow".equals(track)))return;
            runOnUiThread(()->{if(!destroyed&&roomMusic!=null&&view!=null&&isLocal(Uri.parse(view.getUrl()==null?"":view.getUrl())))roomMusic.configure(track,(float)gain,enabled);});
        }
        @JavascriptInterface public String roomMusicState() {
            RoomMusicController m=roomMusic;if(m==null)return "{}";
            try{return new JSONObject().put("track",m.track()).put("phase",m.phase()).put("target",m.target()).put("native",true).put("paused",!"playing".equals(m.phase())).toString();}catch(Exception e){return "{}";}
        }
        @JavascriptInterface public void installLocalVoices() {
            runOnUiThread(()->{if(destroyed||isFinishing())return;
                try {startActivity(new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA));}
                catch(ActivityNotFoundException e){try{startActivity(new Intent("com.android.settings.TTS_SETTINGS"));}catch(ActivityNotFoundException ignored){Toast.makeText(MainActivity.this,"Abre Ajustes de texto a voz de Android e instala el idioma.",Toast.LENGTH_LONG).show();}}
            });
        }
        @JavascriptInterface public boolean speechReady() { return ttsReady; }
        @JavascriptInterface public String availableVoices() { return new LocalSpeech().voices(); }
        @JavascriptInterface public void speak(String text,String id,String voice,double rate) {
            if(id==null || !id.matches("(bh|kids)-[0-9]{1,12}"))return;
            runOnUiThread(()->{
                if(exportFile!=null){notifySpeech(id,"error");return;}
                Voice selected=localVoice(voice);
                if(selected==null || !selected.getName().equals(voice) || text==null || text.isEmpty() || text.length()>4000 || !Double.isFinite(rate)) {notifySpeech(id,"error");return;}
                if(tts.setVoice(selected)!=TextToSpeech.SUCCESS){notifySpeech(id,"error");return;}tts.setSpeechRate((float)Math.max(.5,Math.min(2,rate)));
                int rc=tts.speak(text,TextToSpeech.QUEUE_FLUSH,null,id);
                if(rc!=TextToSpeech.SUCCESS)notifySpeech(id,"error");
            });
        }
        @JavascriptInterface public void cancel() { new LocalSpeech().stop(); }

        // Local package-specific SQLite starts clean; no production DB imported.
    }
    private void notifyLegacyRange(String id,int offset) {
        if(id==null || !id.matches("(bh|kids)-[0-9]{1,12}"))return;
        runOnUiThread(()->{
            if(view!=null)view.evaluateJavascript("window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id:"+JSONObject.quote(id)+",type:'range',offset:"+offset+"}}))",null);
        });
    }
    private void notifySpeech(String id,String event) {
        runOnUiThread(()->{
            if(view==null||id==null)return;
            if(id.matches("(bh|kids)-[0-9]{1,12}")){
                view.evaluateJavascript("window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id:"+JSONObject.quote(id)+",type:"+JSONObject.quote(event)+"}}))",null);
            }else{
                view.evaluateJavascript("window.__bookhavenSpeechEvent&&window.__bookhavenSpeechEvent("+JSONObject.quote(id)+","+JSONObject.quote(event)+")",null);
            }
        });
    }
    private void installSpeechShim() {
        // Match the application's existing browser speech API with a native, offline-only adapter.
        view.evaluateJavascript("(function(){if(window.__bookhavenSpeechInstalled)return;const native=window.BookhavenLocalSpeech;if(!native)return;const q=new Map();let last=0;class LocalUtterance{constructor(text){this.text=text;this.voice=null;this.lang='es-CL';this.onend=null;this.onerror=null;this.onstart=null;}}const synth={onvoiceschanged:null,getVoices:()=>JSON.parse(native.voices()),speak(u){const id='bookhaven-'+(++last);q.set(id,u);native.speak(String(u.text||''),u.voice&&u.voice.name||'',id);},cancel(){q.clear();native.stop();}};try{Object.defineProperty(window,'speechSynthesis',{value:synth,configurable:true});Object.defineProperty(window,'SpeechSynthesisUtterance',{value:LocalUtterance,configurable:true});window.__bookhavenSpeechInstalled=true;}catch(err){console.warn('Local speech adapter unavailable',err);return;}window.__bookhavenSpeechEvent=(id,event)=>{const u=q.get(id);if(!u)return;if(event==='start')u.onstart&&u.onstart({});else if(event==='error'){q.delete(id);u.onerror&&u.onerror({error:'offline-voice-unavailable'});}else{q.delete(id);u.onend&&u.onend({});}};window.__bookhavenVoicesChanged=()=>{if(synth.onvoiceschanged)synth.onvoiceschanged({});};})();",null);
    }

    @Override public void onBackPressed() {
        if(view==null){super.onBackPressed();return;}
        view.evaluateJavascript("(function(){var x=document.getElementById('sheet');if(x&&!x.hidden){var y=document.getElementById('close');if(y){y.click();return true;}}return false;})();",result->{if(!"true".equals(result))finish();});
    }
    @Override protected void onPause(){if(roomMusic!=null)roomMusic.foreground(false);if(!ReaderService.hasSession()){if(view!=null)view.onPause();if(tts!=null)tts.stop();if(exportFile!=null&&!exportSaving)finishExport("cancelled","Exportación cancelada al salir de la aplicación.");}super.onPause();}
    @Override protected void onResume(){super.onResume();if(view!=null){view.onResume();view.evaluateJavascript("window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{type:'voices',id:''}}));window.dispatchEvent(new Event('bh-native-resume'));",null);}if(roomMusic!=null)roomMusic.foreground(true);}
    @Override protected void onDestroy(){destroyed=true;if(updates!=null){updates.close();updates=null;}if(roomMusic!=null){roomMusic.close();roomMusic=null;}driveGeneration++;driveTitles=Collections.emptyMap();clearDriveFiles();driveExecutor.execute(originalDrive::clear);driveExecutor.shutdown();if(exportFile!=null)finishExport("cancelled","Exportación cancelada.");ReaderService.clear(this);if(readingDb!=null){readingDb.close();readingDb=null;}if(chooser!=null){chooser.onReceiveValue(null);chooser=null;}if(tts!=null){tts.stop();tts.shutdown();tts=null;}if(view!=null){view.removeJavascriptInterface("BookhavenUpdates");view.removeJavascriptInterface("BookhavenLocalSpeech");view.removeJavascriptInterface("BookhavenAndroid");view.destroy();view=null;}super.onDestroy();}
}
