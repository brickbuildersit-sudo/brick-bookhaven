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
import android.content.Context;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.IOException;
import java.io.InputStream;
import java.io.File;
import java.util.UUID;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
/** Confidential Drive session, catalog and short-lived download capabilities. UI host supplies authorization and dispatch. */
final class NativeDriveController {
    private final Activity activity;
    private final java.util.function.BooleanSupplier trusted;
    private final java.util.function.BooleanSupplier bridgeTrusted;
    private final java.util.function.Consumer<JSONObject> emit;
    private final android.os.Handler handler=new android.os.Handler(android.os.Looper.getMainLooper());
    private volatile boolean destroyed;
    NativeDriveController(Activity activity,java.util.function.BooleanSupplier trusted,java.util.function.BooleanSupplier bridgeTrusted,java.util.function.Consumer<JSONObject> emit){
        this.activity=activity;this.trusted=trusted;this.bridgeTrusted=bridgeTrusted;this.emit=emit;
    }
    OfflineRequestRouter router(String origin){return new OfflineRequestRouter(activity.getAssets(),origin);}
    private SecureDriveWindowChannel windowChannel;
    private ProductNativeAdmission catalogAdmission;
    void bindCatalogAdmission(ProductNativeAdmission admission){this.catalogAdmission=java.util.Objects.requireNonNull(admission);}
    void bindWindowChannel(SecureDriveWindowChannel channel){windowChannel=channel;}
    ProductDriveWindowSession claimWindow(String handle,int generation)throws IOException{requireCatalogHost();if(catalogAdmission!=null)throw new IOException("NATIVE_CATALOG_REQUIRED");if(generation!=transferGeneration||generation!=driveGeneration)throw new IOException("STALE_GRANT");DriveReadGrant grant=driveFiles.remove(handle);if(grant==null)throw new IOException("NO_GRANT");InputStream body=grant.open(()->driveGeneration,()->destroyed);try{return new ProductDriveWindowSession(handle,generation,grant.size,body,()->grant.current(()->driveGeneration,()->destroyed));}catch(RuntimeException e){body.close();throw e;}}
    void close(){dismissCatalogPrompt();destroyed=true;driveGeneration++;driveTitles=Collections.emptyMap();clearDriveV2();clearDriveFiles();driveExecutor.execute(originalDrive::clear);driveExecutor.shutdown();}
    private final OriginalDriveClient originalDrive=new OriginalDriveClient();
    private final ExecutorService driveExecutor=Executors.newSingleThreadExecutor();
    private final Map<String,DriveReadGrant> driveFiles=new ConcurrentHashMap<>();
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
    private boolean driveV2Operation,driveCatalogOperation,driveAuthOperation;
    private AlertDialog catalogPrompt;
    private volatile boolean driveWifiOnly;
    private android.net.ConnectivityManager downloadManager(){return (android.net.ConnectivityManager)activity.getSystemService(Context.CONNECTIVITY_SERVICE);}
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
    
    private boolean driveBusy,drivePrompt,drivePreview;
    private void clearDriveFiles(){
        if(windowChannel!=null)windowChannel.revoke();
        if(catalogAdmission!=null)catalogAdmission.discardOrigin("drive");
        for(DriveReadGrant grant:driveFiles.values())grant.discard();driveFiles.clear();
    }
    private void driveEvent(String state,String message,JSONObject fields){
        if(!trusted.getAsBoolean())return;
        try{
            JSONObject data=fields==null?new JSONObject():fields;
            data.put("state",state);data.put("message",message);data.put("generation",driveGeneration);
            emit.accept(data);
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
        activity.runOnUiThread(()->{if(generation!=driveGeneration||destroyed)return;driveBusy=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;
            if(code.equals("SESSION_REQUIRED")||code.startsWith("AUTH_")){driveGeneration++;driveTitles=Collections.emptyMap();clearDriveV2();clearDriveFiles();}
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
            activity.runOnUiThread(()->{if(generation!=driveGeneration||destroyed)return;driveBusy=false;
                try{JSONObject fields=new JSONObject();fields.put("books",books);
                    if(login)driveEvent("connected","Sesión de biblioteca original verificada.",null);
                    driveEvent("catalog","Biblioteca original conectada.",fields);
                }catch(Exception ignored){}
            });
        }catch(Exception e){if(login)originalDrive.clear();driveError(generation,e);}
    }
    private void dismissCatalogPrompt(){AlertDialog current=catalogPrompt;catalogPrompt=null;if(current!=null)current.dismiss();drivePrompt=false;}
    private void requireCatalogHost(){if(destroyed||!trusted.getAsBoolean())throw new IllegalStateException("DRIVE_CATALOG_CLOSED");}
    void typedConnectCatalog(){requireCatalogHost();if(driveBusy||drivePrompt)throw new IllegalStateException("DRIVE_BUSY");openOriginalPrompt(true);}
    void typedCatalogPage(String folder,String cursor){requireCatalogHost();if(folder==null||cursor==null||(!folder.isEmpty()&&!driveV2Folders.contains(folder))||(!cursor.isEmpty()&&!folder.equals(driveV2Cursors.get(cursor)))||driveBusy&&!drivePreview)throw new IllegalStateException("DRIVE_PAGE_DENIED");refreshOriginalLibraryV2(folder,cursor);}
    void typedDisconnectCatalog(){requireCatalogHost();dismissCatalogPrompt();disconnectOriginalLibrary();}
    void typedCancelCatalog(){requireCatalogHost();if(driveBusy&&!driveCatalogOperation)throw new IllegalStateException("CATALOG_CANCEL_WRONG_KIND");if(drivePrompt){dismissCatalogPrompt();return;}if(driveCatalogOperation){boolean auth=driveAuthOperation;driveGeneration++;driveBusy=false;drivePreview=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;clearDriveFiles();if(auth){driveExecutor.execute(originalDrive::clear);driveTitles=Collections.emptyMap();clearDriveV2();driveEvent("disconnected","Conexión cancelada; vuelve a conectar.",null);}}}
    void revokeCatalogDocument(){if(destroyed)return;dismissCatalogPrompt();driveGeneration++;driveBusy=false;drivePreview=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;driveTitles=Collections.emptyMap();clearDriveV2();clearDriveFiles();driveExecutor.execute(originalDrive::clear);}
    private void openOriginalPrompt(boolean v2){
        if(!trusted.getAsBoolean()||driveBusy||drivePrompt)return;
        EditText field=new EditText(activity);
        field.setSingleLine(true);
        field.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        field.setFilters(new InputFilter[]{new InputFilter.LengthFilter(256)});
        if(Build.VERSION.SDK_INT>=26)field.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        field.setHint("Clave original de Bookhaven");
        drivePrompt=true;final int promptGeneration=driveGeneration;
        final boolean[] submitted={false};
        AlertDialog dialog=new AlertDialog.Builder(activity)
            .setTitle("Conectar biblioteca original")
            .setMessage("Introduce tu clave existente. Se envía únicamente al servidor original de Bookhaven mediante HTTPS. No se guarda ni se comparte con la interfaz.")
            .setView(field).setNegativeButton("Cancelar",(d,w)->field.getText().clear())
            .setPositiveButton("Conectar",(d,w)->{
                submitted[0]=true;
                submitCatalogPrompt(field,promptGeneration,v2);
            }).create();
        catalogPrompt=dialog;dialog.setOnDismissListener(d->{field.getText().clear();boolean owns=catalogPrompt==dialog;if(owns){catalogPrompt=null;drivePrompt=false;}if(owns&&!submitted[0]&&promptGeneration==driveGeneration)driveEvent("error","Conexión cancelada; no se envió la clave.",null);});
        dialog.show();if(dialog.getWindow()!=null)dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }
    private void submitCatalogPrompt(EditText field,int promptGeneration,boolean v2){
                android.text.Editable value=field.getText();
                char[] password=new char[value.length()];value.getChars(0,value.length(),password,0);value.clear();
                 if(destroyed||promptGeneration!=driveGeneration||!trusted.getAsBoolean()){Arrays.fill(password,'\0');return;}
                if(password.length<12||password.length>256){Arrays.fill(password,'\0');driveEvent("error","Introduce una clave de entre 12 y 256 caracteres.",null);return;}
                int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=false;driveCatalogOperation=true;driveAuthOperation=true;driveTitles=Collections.emptyMap();clearDriveV2();clearDriveFiles();driveEvent("connecting","Conectando con la biblioteca original…",null);
                driveExecutor.execute(()->{
                    try{
                        originalDrive.login(password);
                        if(v2)activity.runOnUiThread(()->{
                            if(generation!=driveGeneration||destroyed)return;
                            driveBusy=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;
                            driveEvent("connected","Sesión original autenticada; solicitando catálogo.",null);
                        });
                        else queryCatalog(generation,true);
                    }
                    catch(Exception e){originalDrive.clear();driveError(generation,e);}
                    finally{Arrays.fill(password,'\0');}
                });
    }
        public void connectOriginalLibrary(){activity.runOnUiThread(()->openOriginalPrompt(false));}
        public void connectOriginalLibraryV2(){activity.runOnUiThread(()->openOriginalPrompt(true));}
        public void refreshOriginalLibrary(){
            activity.runOnUiThread(()->{
                if(!trusted.getAsBoolean()||driveBusy)return;int generation=++driveGeneration;driveBusy=true;drivePreview=false;clearDriveFiles();
                driveEvent("connecting","Actualizando catálogo…",null);
                driveExecutor.execute(()->queryCatalog(generation,false));
            });
        }
        public void disconnectOriginalLibrary(){
            activity.runOnUiThread(()->{
                if(!trusted.getAsBoolean())return;int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;driveTitles=Collections.emptyMap();clearDriveV2();clearDriveFiles();
                driveExecutor.execute(()->{originalDrive.logout();activity.runOnUiThread(()->{if(generation!=driveGeneration||destroyed)return;driveBusy=false;driveTitles=Collections.emptyMap();driveEvent("disconnected","Sesión original cerrada; los libros importados permanecen locales.",null);});});
            });
        }
    private int transferGeneration=-1;
    JSONObject typedTransferConstraints(){
        requireCatalogHost();
        try{return new JSONObject().put("network",networkState()).put("bytes",Math.min(9007199254740991L,activity.getCacheDir().getUsableSpace()));}
        catch(org.json.JSONException invalid){throw new IllegalStateException("TRANSFER_CONSTRAINTS",invalid);}
    }
    int typedTransferStart(String id,String format,String version,long size,boolean wifiOnly,boolean allowMobile){
        requireCatalogHost();
        if(driveBusy||drivePrompt||driveGeneration==Integer.MAX_VALUE)throw new IllegalStateException("TRANSFER_BUSY");
        boolean legacy="legacy-v1".equals(version);
        if(catalogAdmission!=null&&legacy)throw new IllegalStateException("NATIVE_LEGACY_UNSUPPORTED");
        requireTransferMembership(id,format,version,size,legacy);
        String network=networkState();
        if(!"wifi".equals(network)&&(!"other".equals(network)||wifiOnly||!allowMobile))throw new IllegalStateException("TRANSFER_NETWORK_CONSENT");
        // Bind a Wi-Fi admission to Wi-Fi even if default transport changes before native open.
        driveWifiOnly="wifi".equals(network)||wifiOnly;
        int previous=driveGeneration;
        if(legacy)importOriginalPdf(id);else importOriginalBook(id,format,version,size);
        if(driveGeneration==previous||!driveV2Operation||driveCatalogOperation)throw new IllegalStateException("TRANSFER_NOT_ADMITTED");
        return transferGeneration=driveGeneration;
    }
    private void requireTransferMembership(String id,String format,String version,long size,boolean legacy){
        if(legacy){
            if(!"pdf".equals(format)||size!=0||!OriginalDriveClient.validId(id)||!driveTitles.containsKey(id))throw new IllegalStateException("TRANSFER_MEMBERSHIP");
        }else{
            DriveV2Book b=driveV2Books.get(id);
            if(b==null||!b.importable||!b.format.equals(format)||!b.version.equals(version)||b.size!=size||size<1||size>OriginalDriveClient.capFor(format)||size>activity.getCacheDir().getUsableSpace())throw new IllegalStateException("TRANSFER_MEMBERSHIP");
        }
    }
    void typedTransferCancel(int generation){
        requireCatalogHost();
        if(generation!=transferGeneration||generation!=driveGeneration||driveCatalogOperation||driveAuthOperation)throw new IllegalStateException("TRANSFER_CANCEL_DENIED");
        revokeTransferDocument();
    }
    void revokeTransferDocument(){
        if(transferGeneration<0||transferGeneration!=driveGeneration)return;
        transferGeneration=-1;driveGeneration++;driveBusy=false;drivePreview=false;driveV2Operation=false;clearDriveFiles();
    }
        public String downloadNetworkState(){return bridgeTrusted.getAsBoolean()&&!destroyed?networkState():"unknown";}
        public long availableDownloadBytes(){return bridgeTrusted.getAsBoolean()&&!destroyed?activity.getCacheDir().getUsableSpace():0L;}
        public void setOriginalWifiOnly(boolean enabled){activity.runOnUiThread(()->{if(trusted.getAsBoolean())driveWifiOnly=enabled;});}
        public void refreshOriginalLibraryV2(String folder,String cursor){
            activity.runOnUiThread(()->{
                if(!trusted.getAsBoolean())return;
                if(folder==null||cursor==null||(!folder.isEmpty()&&!driveV2Folders.contains(folder))||
                    (!cursor.isEmpty()&&!folder.equals(driveV2Cursors.get(cursor)))){driveEvent("error","Carpeta o página no autorizada.",null);return;}
                if(driveBusy&&!drivePreview){driveEvent("error","Otra operación en curso.",null);return;}
                int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=true;driveCatalogOperation=true;driveAuthOperation=false;clearDriveFiles();
                if(folder.isEmpty()&&cursor.isEmpty())clearDriveV2();
                driveExecutor.execute(()->retrieveCatalogV2(generation,folder,cursor));
            });
        }
        private static final class CatalogPage {
            final JSONArray folders=new JSONArray(), books=new JSONArray();
            final Map<String,DriveV2Book> nextBooks=new HashMap<>();
            final Set<String> nextFolders=new HashSet<>();
            String next;
        }
        private void retrieveCatalogV2(int generation,String folder,String cursor){
            try{
                CatalogPage page=parseCatalogV2(originalDrive.catalogV2(folder,cursor));
                activity.runOnUiThread(()->publishCatalogV2(generation,folder,cursor,page));
            }catch(Exception e){
                if(folder.isEmpty()&&cursor.isEmpty()&&"V2_UNSUPPORTED".equals(e.getMessage()))retrieveLegacyCatalog(generation);
                else driveError(generation,e);
            }
        }
        private static CatalogPage parseCatalogV2(byte[] bytes)throws Exception{
            JSONObject data=new JSONObject(new String(bytes,StandardCharsets.UTF_8));
            JSONArray fs=data.getJSONArray("folders"),bs=data.getJSONArray("books");
            if(fs.length()+bs.length()>50)throw new IOException("INVALID_CATALOG");
            CatalogPage page=new CatalogPage();
            for(int n=0;n<fs.length();n++)parseCatalogFolder(page,fs.getJSONObject(n));
            for(int n=0;n<bs.length();n++)parseCatalogBook(page,bs.getJSONObject(n));
            page.next=data.isNull("nextCursor")?"":data.getString("nextCursor");
            if(!page.next.isEmpty()&&!OriginalDriveClient.v2Cursor(page.next))throw new IOException("INVALID_CATALOG");
            return page;
        }
        private static void parseCatalogFolder(CatalogPage page,JSONObject b)throws Exception{
            String id=b.getString("id"),title=safeCatalogText(b.getString("title"),160);
            if(!OriginalDriveClient.v2Id(id)||title.isEmpty()||!page.nextFolders.add(id))throw new IOException("INVALID_CATALOG");
            page.folders.put(new JSONObject().put("id",id).put("title",title));
        }
        private static void parseCatalogBook(CatalogPage page,JSONObject b)throws Exception{
            String id=b.getString("id"),title=safeCatalogText(b.getString("title"),160),format=b.getString("format"),version=b.getString("modifiedTime"),theme=safeCatalogText(b.optString("theme",""),80);
            long bytes=b.getLong("size");
            if(!OriginalDriveClient.v2Id(id)||title.isEmpty()||!OriginalDriveClient.v2Version(version)||bytes<=0||bytes>9007199254740991L||(!"cbr".equals(format)&&OriginalDriveClient.mimeFor(format)==null)||page.nextBooks.containsKey(id))throw new IOException("INVALID_CATALOG");
            boolean importable=b.optBoolean("importable",true)&&OriginalDriveClient.capFor(format)>=bytes;
            page.nextBooks.put(id,new DriveV2Book(id,title,format,version,bytes,importable));
            JSONObject item=new JSONObject().put("id",id).put("title",title).put("format",format).put("modifiedTime",version).put("size",bytes).put("theme",theme).put("importable",importable);
            String legacyId=b.optString("legacyId","");
            if("pdf".equals(format)&&legacyId.matches("[a-f0-9]{40}"))item.put("legacyId",legacyId);
            page.books.put(item);
        }
        private void publishCatalogV2(int generation,String folder,String cursor,CatalogPage page){
            if(generation!=driveGeneration||destroyed)return;
            driveBusy=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;
            if(driveV2Books.size()+page.nextBooks.size()>20000||driveV2Folders.size()+page.nextFolders.size()>20000||driveV2Cursors.size()>20000){driveEvent("error","Catálogo supera el límite local.",null);return;}
            driveV2Books.putAll(page.nextBooks);driveV2Folders.addAll(page.nextFolders);
            if(!page.next.isEmpty())driveV2Cursors.put(page.next,folder);
            try{driveEvent("catalogV2","Página del catálogo recibida.",new JSONObject().put("folder",folder).put("cursor",cursor).put("folders",page.folders).put("books",page.books).put("nextCursor",page.next.isEmpty()?JSONObject.NULL:page.next));}catch(Exception ignored){}
        }
        private void retrieveLegacyCatalog(int generation){
            try{
                JSONArray legacy=parseOriginalCatalog(originalDrive.catalog(),generation);
                activity.runOnUiThread(()->{
                    if(generation!=driveGeneration||destroyed)return;
                    driveBusy=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;clearDriveV2();
                    try{driveEvent("catalogLegacy","El servidor actual solo admite el catálogo PDF anterior.",
                        new JSONObject().put("books",legacy).put("legacyFallback",true));}catch(Exception ignored){}
                });
            }catch(Exception auth){originalDrive.clear();driveError(generation,new IOException("SESSION_REQUIRED"));}
        }
        public void cancelOriginalLibraryV2(){activity.runOnUiThread(()->{
            if(!trusted.getAsBoolean()||!driveV2Operation||driveCatalogOperation)return;driveGeneration++;driveBusy=false;drivePreview=false;driveV2Operation=false;clearDriveFiles();
        });}
        public void importOriginalBook(String id,String format,String modifiedTime,long size){
            activity.runOnUiThread(()->{
                if(!trusted.getAsBoolean())return;DriveV2Book book=id==null?null:driveV2Books.get(id);
                if(book==null||!book.importable||!book.format.equals(format)||!book.version.equals(modifiedTime)||book.size!=size||OriginalDriveClient.capFor(format)<size){
                    driveEvent("error","Archivo no autorizado, formato no habilitado o tamaño superior al límite local.",null);return;
                }
                if(driveBusy&&!drivePreview){driveEvent("error","Otra operación en curso.",null);return;}
                if(size>activity.getCacheDir().getUsableSpace()){driveEvent("error","No hay espacio suficiente.",null);return;}
                final android.net.Network wifi;try{wifi=wifiDownloadNetwork(driveWifiOnly);}catch(IOException e){driveEvent("error","La descarga requiere Wi-Fi.",null);return;}
                int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=true;clearDriveFiles();driveEvent("importing","Descargando archivo seleccionado por rangos…",null);
                driveExecutor.execute(()->downloadOriginalBook(generation,book,wifi,id,format,modifiedTime,size));
            });
        }
        private void downloadOriginalBook(int generation,DriveV2Book book,android.net.Network wifi,String id,String format,String modifiedTime,long size){
            File file=null;
            try{
                bindDownloadNetwork(wifi);
                file=File.createTempFile("bookhaven-drive-","."+format,activity.getCacheDir());
                originalDrive.downloadV2(id,format,modifiedTime,size,file,()->generation!=driveGeneration||destroyed||!wifiStillAvailable(wifi));
                File ready=file;
                if(catalogAdmission==null)activity.runOnUiThread(()->publishImportedBook(generation,ready,book,id,format,size));
                else publishNativeReceipt(generation,ready,book,id,format,size);
            }catch(Exception e){if(file!=null)file.delete();driveError(generation,e);}
            finally{OriginalDriveClient.setScopedConnection(null);}
        }
        private void publishNativeReceipt(int generation,File ready,DriveV2Book book,String id,String format,long size)throws Exception{
            ProductNativeAdmission admission=catalogAdmission;if(admission==null)throw new IOException("Native catalog unavailable");
            String metadata=new JSONObject().put("driveId",id).put("driveIds",new JSONArray().put(id)).put("driveModifiedTime",book.version).toString();
            UUID receipt=admission.issue("drive",generation,ready,book.title,format,size,Collections.singletonList(id),Collections.emptyList(),metadata,()->!destroyed&&generation==driveGeneration&&bridgeTrusted.getAsBoolean());
            handler.postDelayed(()->admission.discard(receipt),120000);
            activity.runOnUiThread(()->{
                if(destroyed||generation!=driveGeneration||!bridgeTrusted.getAsBoolean()){admission.discard(receipt);return;}
                driveBusy=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;
                try{driveEvent("importReady","Archivo recibido. Importando copia local…",new JSONObject().put("id",id).put("title",book.title).put("format",format).put("size",size).put("handle",receipt.toString().replace("-","")));}
                catch(Exception failure){admission.discard(receipt);}
            });
        }
        private void publishImportedBook(int generation,File ready,DriveV2Book book,String id,String format,long size){
            if(generation!=driveGeneration||destroyed){ready.delete();return;}
            driveBusy=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;
            String token=UUID.randomUUID().toString().replace("-","");DriveReadGrant grant=new DriveReadGrant(ready,generation,120000);driveFiles.put(token,grant);
            handler.postDelayed(()->{driveFiles.remove(token,grant);grant.discard();},120000);
            try{driveEvent("importReady","Archivo recibido. Importando copia local…",new JSONObject().put("id",id).put("title",book.title).put("format",format).put("size",size).put("handle",token));}
            catch(Exception e){driveFiles.remove(token);ready.delete();}
        }
        public void importOriginalPdf(String id){
            activity.runOnUiThread(()->{
                if(!trusted.getAsBoolean()||!OriginalDriveClient.validId(id))return;
                if(driveBusy&&!drivePreview){driveEvent("error","Hay otra operación de biblioteca en curso. Reintenta al finalizar.",null);return;}
                String title=driveTitles.get(id);
                if(title==null){driveEvent("error","El libro no pertenece al catálogo autorizado de esta sesión.",null);return;}
                final android.net.Network wifi;try{wifi=wifiDownloadNetwork(driveWifiOnly);}catch(IOException e){driveEvent("error","La descarga requiere Wi-Fi.",null);return;}
                int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=true;clearDriveFiles();driveEvent("importing","Descargando el PDF seleccionado…",null);
                driveExecutor.execute(()->{
                    File file=null;
                    try{
                        file=File.createTempFile("bookhaven-drive-", ".pdf",activity.getCacheDir());
                        bindDownloadNetwork(wifi);originalDrive.pdf(id,file,()->generation!=driveGeneration||destroyed||!wifiStillAvailable(wifi));File ready=file;
                        activity.runOnUiThread(()->{
                            if(generation!=driveGeneration||destroyed){ready.delete();return;}
                            driveBusy=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;String token=UUID.randomUUID().toString().replace("-","");
                            DriveReadGrant grant=new DriveReadGrant(ready,generation,120000);driveFiles.put(token,grant);
            handler.postDelayed(()->{driveFiles.remove(token,grant);grant.discard();},120000);
                            try{JSONObject fields=new JSONObject();fields.put("id",id);fields.put("title",title);fields.put("handle",token);driveEvent("importReady","PDF recibido. Importando la copia local…",fields);}
                            catch(Exception e){driveFiles.remove(token);ready.delete();}
                        });
                    }catch(Exception e){if(file!=null)file.delete();driveError(generation,e);}finally{OriginalDriveClient.setScopedConnection(null);}
                });
            });
        }
}
