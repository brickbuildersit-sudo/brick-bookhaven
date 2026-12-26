package org.brick.bookhaven.r13;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.net.Uri;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.IOException;
import java.io.InputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.OutputStream;
import java.util.UUID;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Set;
/** Native speech engine, media session, local audio and WAV export lifecycle. */
final class NativeSpeechController {
    private final MainActivity activity;
    private final java.util.function.BooleanSupplier trusted,bridgeTrusted;
    private final java.util.function.Consumer<String> dispatch;
    static final int SAVE_WAV=6002;
    NativeSpeechController(MainActivity activity,java.util.function.BooleanSupplier trusted,java.util.function.BooleanSupplier bridgeTrusted,java.util.function.Consumer<String> dispatch){
        this.activity=activity;this.trusted=trusted;this.bridgeTrusted=bridgeTrusted;this.dispatch=dispatch;
        roomMusic=new RoomMusicController(new AndroidRoomMusic(activity));
    }
    private void emit(String javascript,Object ignored){if(trusted.getAsBoolean())dispatch.accept(javascript);}
    void initialize(){
        tts = new TextToSpeech(activity, status -> {
            ttsReady = !closed && tts != null && status == TextToSpeech.SUCCESS;
            if (!ttsReady) return;
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { if(!isExportId(id))notifySpeech(id,"start"); }
                @Override public void onDone(String id) { if(isExportId(id))activity.runOnUiThread(()->completeSynthesis(id));else notifySpeech(id,"end"); }
                @Override public void onError(String id) { if(isExportId(id))activity.runOnUiThread(()->failExport(id,"El motor no logró generar audio."));else notifySpeech(id,"error"); }
                @Override public void onError(String id,int error) { if(isExportId(id))activity.runOnUiThread(()->failExport(id,"El motor no logró generar audio."));else notifySpeech(id,"error"); }
                @Override public void onRangeStart(String id,int start,int end,int frame) { notifyLegacyRange(id,start); }
                @Override public void onStop(String id,boolean interrupted) { /* Explicit cancellation is not speech completion. */ }
            });
            activity.runOnUiThread(() -> { emit("window.__bookhavenVoicesChanged&&window.__bookhavenVoicesChanged();window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{type:'voices',id:''}}))",null); });
        });
    }
    void pageChanged(){if(tts!=null)tts.stop();ReaderService.clear(activity);if(exportFile!=null&&!exportSaving)finishExport("cancelled","Exportación cancelada al cambiar de pantalla.");}
    void pause(){if(roomMusic!=null)roomMusic.foreground(false);if(!ReaderService.hasSession()){if(tts!=null)tts.stop();if(exportFile!=null&&!exportSaving)finishExport("cancelled","Exportación cancelada al salir de la aplicación.");}}
    void resume(){if(roomMusic!=null)roomMusic.foreground(true);}
    void close(){closed=true;ttsReady=false;if(roomMusic!=null){roomMusic.close();roomMusic=null;}if(exportFile!=null)finishExport("cancelled","Exportación cancelada.");ReaderService.clear(activity);if(tts!=null){tts.stop();tts.shutdown();tts=null;}}
    void result(int result,Intent data){if(exportFile!=null&&exportSaving){Uri uri=(result==Activity.RESULT_OK&&data!=null)?data.getData():null;if(uri==null||!"content".equals(uri.getScheme()))finishExport("cancelled","Exportación cancelada.");else saveValidatedWav(uri);}}
    void transport(String command){if(activity.isFinishing())return;if(("pause".equals(command)||"stop".equals(command))&&tts!=null)tts.stop();emit("window.dispatchEvent(new CustomEvent('bh-media-control',{detail:"+JSONObject.quote(command)+"}))",null);}
    private File exportFile;
    private String exportId;
    private String exportTitle;
    private boolean exportSaving;
    private final android.os.Handler exportHandler=new android.os.Handler(android.os.Looper.getMainLooper());
    private Runnable exportTimeout;
    private volatile TextToSpeech tts;
    private volatile boolean closed;
    private volatile boolean ttsReady;
    private String coverRef="";
    private Bitmap mediaCover;
    private volatile RoomMusicController roomMusic;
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
            if(!bridgeTrusted.getAsBoolean())return "[]";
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
            activity.runOnUiThread(() -> {
                if(closed||!trusted.getAsBoolean())return;
                if(exportFile!=null){notifySpeech(id,"error");return;}
                Voice selected=localVoice(voice);
                if(selected==null||text==null||text.isEmpty()||text.length()>4000) {notifySpeech(id,"error");return;}
                if(tts.setVoice(selected)!=TextToSpeech.SUCCESS){notifySpeech(id,"error");return;}tts.setSpeechRate(0.95f);
                int rc=tts.speak(text,TextToSpeech.QUEUE_FLUSH,null,id);
                if(rc!=TextToSpeech.SUCCESS)notifySpeech(id,"error");
            });
        }
        @JavascriptInterface public void stop() {activity.runOnUiThread(()->{if(trusted.getAsBoolean()&&tts!=null)tts.stop();});}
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

    private boolean isExportId(String id){return id!=null&&id.startsWith("export-");}
    private void exportEvent(String state,String message){

        emit("window.dispatchEvent(new CustomEvent('bh-wav-export',{detail:{state:"+JSONObject.quote(state)+",message:"+JSONObject.quote(message)+"}}))",null);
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
        try{activity.startActivityForResult(save,SAVE_WAV);}
        catch(ActivityNotFoundException e){finishExport("error","No hay selector de destino disponible.");}
    }
    private void saveValidatedWav(Uri uri){
        File f=exportFile;
        if(!WavValidator.valid(f)){finishExport("error","El WAV temporal ya no es válido.");return;}
        // Bounded file (16 MB), copy off the UI thread to SAF's explicitly chosen destination.
        new Thread(()->{
            boolean ok=false;
            try(InputStream in=new FileInputStream(f);OutputStream out=activity.getContentResolver().openOutputStream(uri,"w")){
                if(out!=null){byte[] buf=new byte[8192];for(int n;(n=in.read(buf))!=-1;)out.write(buf,0,n);out.flush();ok=true;}
            }catch(Exception e){ok=false;}
            final boolean saved=ok;
            activity.runOnUiThread(()->{
                if(f!=exportFile)return;
                finishExport(saved?"saved":"error",saved?"WAV guardado en el destino elegido.":"No se pudo escribir el WAV en el destino elegido.");
            });
        },"bookhaven-wav-save").start();
    }

        public void exportPassageWav(String text,String voiceURI,String title){
            activity.runOnUiThread(()->beginWavExport(text,voiceURI,title));
        }
        private void beginWavExport(String text,String voiceURI,String title){
            if(!trusted.getAsBoolean())return;
            if(exportFile!=null){exportEvent("error","Ya hay una exportación en curso.");return;}
            if(ReaderService.hasSession()||(tts!=null&&tts.isSpeaking())){exportEvent("error","Detén la narración antes de exportar.");return;}
            Voice selected=localVoice(voiceURI);
            if(!validWavPassage(selected,voiceURI,text)){
                exportEvent("error","Selecciona una voz sin conexión y un pasaje de hasta 3000 caracteres.");return;
            }
            if(tts.setVoice(selected)!=TextToSpeech.SUCCESS){exportEvent("error","No se pudo activar la voz local.");return;}
            tts.setSpeechRate(0.95f);
            exportId="export-"+UUID.randomUUID().toString();
            try{exportFile=File.createTempFile("bookhaven-speech-", ".wav",activity.getCacheDir());}
            catch(IOException e){finishExport("error","No se pudo crear el archivo temporal.");return;}
            configureWavExport(title);
            String id=exportId;
            exportEvent("synthesizing","Generando WAV con la voz local.");
            if(tts.synthesizeToFile(text,new Bundle(),exportFile,id)!=TextToSpeech.SUCCESS)failExport(id,"El motor no pudo iniciar la síntesis.");
        }
        private static boolean validWavPassage(Voice selected,String voiceURI,String text){
            return selected!=null&&selected.getName().equals(voiceURI)&&text!=null&&!text.trim().isEmpty()&&
                text.length()<=Math.min(3000,TextToSpeech.getMaxSpeechInputLength());
        }
        private void configureWavExport(String title){
            exportTitle=bounded(title,64).replaceAll("[^A-Za-z0-9áéíóúÁÉÍÓÚñÑ _-]","_").trim();
            if(exportTitle.isEmpty())exportTitle="Bookhaven-pasaje";
            String id=exportId;
            exportTimeout=()->{if(id.equals(exportId)&&!exportSaving){tts.stop();failExport(id,"La síntesis local excedió el tiempo permitido.");}};
            exportHandler.postDelayed(exportTimeout,120000);
        }

        public void mediaState(String id, String title, int page, int total, String chapter,
                String art, boolean playing, boolean previous, boolean next) {
            if (title == null) return;
            activity.runOnUiThread(() -> {
                if (trusted.getAsBoolean() && (playing || ReaderService.hasSession())) {
                    ReaderService.update(activity, bounded(title,140), Math.max(0,page),
                        Math.max(1,total), bounded(chapter,75), loadMediaCover(art == null ? "" : art), playing, previous, next);
                }
            });
        }
        public void silence(int ms, String id) {
            activity.runOnUiThread(() -> {
                if (!trusted.getAsBoolean())return;
                if (exportFile!=null || id==null || !id.matches("(bh|kids)-[0-9]{1,12}") || activity.isFinishing() || tts == null ||
                    tts.playSilentUtterance(Math.max(0, Math.min(1500,ms)),TextToSpeech.QUEUE_ADD,id) != TextToSpeech.SUCCESS)
                    notifySpeech(id,"error");
            });
        }
        public void endMedia() {
            activity.runOnUiThread(() -> {if(trusted.getAsBoolean())ReaderService.clear(activity);});
        }

        public void setRoomMusic(String track,double gain,boolean enabled) {
            if(!Double.isFinite(gain)||!("herbs".equals(track)||"snow".equals(track)))return;
            activity.runOnUiThread(()->{if(trusted.getAsBoolean()&&roomMusic!=null)roomMusic.configure(track,(float)gain,enabled);});
        }
        public String roomMusicState() {
            RoomMusicController m=roomMusic;if(!bridgeTrusted.getAsBoolean()||m==null)return "{}";
            try{return new JSONObject().put("track",m.track()).put("phase",m.phase()).put("target",m.target()).put("native",true).put("paused",!"playing".equals(m.phase())).toString();}catch(Exception e){return "{}";}
        }
        public void installLocalVoices() {
            activity.runOnUiThread(()->{if(!trusted.getAsBoolean())return;
                try {activity.startActivity(new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA));}
                catch(ActivityNotFoundException e){try{activity.startActivity(new Intent("com.android.settings.TTS_SETTINGS"));}catch(ActivityNotFoundException ignored){Toast.makeText(activity,"Abre Ajustes de texto a voz de Android e instala el idioma.",Toast.LENGTH_LONG).show();}}
            });
        }
        public boolean speechReady() { return bridgeTrusted.getAsBoolean()&&ttsReady; }
        public String availableVoices() { return new LocalSpeech().voices(); }
        public void speak(String text,String id,String voice,double rate) {
            if(id==null || !id.matches("(bh|kids)-[0-9]{1,12}"))return;
            activity.runOnUiThread(()->{
                if(!trusted.getAsBoolean())return;
                if(exportFile!=null){notifySpeech(id,"error");return;}
                Voice selected=localVoice(voice);
                if(selected==null || !selected.getName().equals(voice) || text==null || text.isEmpty() || text.length()>4000 || !Double.isFinite(rate)) {notifySpeech(id,"error");return;}
                if(tts.setVoice(selected)!=TextToSpeech.SUCCESS){notifySpeech(id,"error");return;}tts.setSpeechRate((float)Math.max(.5,Math.min(2,rate)));
                int rc=tts.speak(text,TextToSpeech.QUEUE_FLUSH,null,id);
                if(rc!=TextToSpeech.SUCCESS)notifySpeech(id,"error");
            });
        }
        public void cancel() { new LocalSpeech().stop(); }
    private void notifyLegacyRange(String id,int offset) {
        if(id==null || !id.matches("(bh|kids)-[0-9]{1,12}"))return;
        activity.runOnUiThread(()->{
            emit("window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id:"+JSONObject.quote(id)+",type:'range',offset:"+offset+"}}))",null);
        });
    }
    private void notifySpeech(String id,String event) {
        activity.runOnUiThread(()->{
            if(id==null)return;
            if(id.matches("(bh|kids)-[0-9]{1,12}")){
                emit("window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id:"+JSONObject.quote(id)+",type:"+JSONObject.quote(event)+"}}))",null);
            }else{
                emit("window.__bookhavenSpeechEvent&&window.__bookhavenSpeechEvent("+JSONObject.quote(id)+","+JSONObject.quote(event)+")",null);
            }
        });
    }
    void installSpeechShim() {
        // Match the application's existing browser speech API with a native, offline-only adapter.
        emit("(function(){if(window.__bookhavenSpeechInstalled)return;const native=window.BookhavenLocalSpeech;if(!native)return;const q=new Map();let last=0;class LocalUtterance{constructor(text){this.text=text;this.voice=null;this.lang='es-CL';this.onend=null;this.onerror=null;this.onstart=null;}}const synth={onvoiceschanged:null,getVoices:()=>JSON.parse(native.voices()),speak(u){const id='bookhaven-'+(++last);q.set(id,u);native.speak(String(u.text||''),u.voice&&u.voice.name||'',id);},cancel(){q.clear();native.stop();}};try{Object.defineProperty(window,'speechSynthesis',{value:synth,configurable:true});Object.defineProperty(window,'SpeechSynthesisUtterance',{value:LocalUtterance,configurable:true});window.__bookhavenSpeechInstalled=true;}catch(err){console.warn('Local speech adapter unavailable',err);return;}window.__bookhavenSpeechEvent=(id,event)=>{const u=q.get(id);if(!u)return;if(event==='start')u.onstart&&u.onstart({});else if(event==='error'){q.delete(id);u.onerror&&u.onerror({error:'offline-voice-unavailable'});}else{q.delete(id);u.onend&&u.onend({});}};window.__bookhavenVoicesChanged=()=>{if(synth.onvoiceschanged)synth.onvoiceschanged({});};})();",null);
    }

}
