package org.brick.bookhaven.r13;

import android.app.Activity;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.net.Uri;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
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
    static final int SAVE_WAV=6002;
    NativeSpeechController(MainActivity activity,java.util.function.BooleanSupplier trusted,java.util.function.BooleanSupplier bridgeTrusted){
        this.activity=activity;this.trusted=trusted;this.bridgeTrusted=bridgeTrusted;
        roomMusic=new RoomMusicController(new AndroidRoomMusic(activity));
    }
    void initialize(){
        tts = new TextToSpeech(activity, status -> {
            ttsReady = !closed && tts != null && status == TextToSpeech.SUCCESS;
            if (!ttsReady) return;
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { if(!isExportId(id))notifySpeech(id,"start"); }
                @Override public void onDone(String id) { if(isExportId(id))activity.runOnUiThread(()->completeSynthesis(id));else notifySpeech(id,"end"); }
                @Override public void onError(String id) { if(isExportId(id))activity.runOnUiThread(()->failExport(id,"El motor no logró generar audio."));else notifySpeech(id,"error"); }
                @Override public void onError(String id,int error) { if(isExportId(id))activity.runOnUiThread(()->failExport(id,"El motor no logró generar audio."));else notifySpeech(id,"error"); }
                @Override public void onRangeStart(String id,int start,int end,int frame) { notifyReaderRange(id,start); }
                @Override public void onStop(String id,boolean interrupted) {if(id!=null&&(id.startsWith("local-")||id.startsWith("reader-")))notifySpeech(id,"stop"); /* Legacy explicit cancellation is not speech completion. */ }
            });
            
        });
    }
    void pageChanged(){if(tts!=null)tts.stop();ReaderService.clear(activity);if(exportFile!=null&&!exportSaving)finishExport("cancelled","Exportación cancelada al cambiar de pantalla.");}
    void pause(){releaseSecureSpeech();if(roomMusic!=null)roomMusic.foreground(false);if(!ReaderService.hasSession()){if(tts!=null)tts.stop();if(exportFile!=null&&!exportSaving)finishExport("cancelled","Exportación cancelada al salir de la aplicación.");}}
    void resume(){if(roomMusic!=null&&secureRoomMusic!=null&&secureRoomMusic.active())roomMusic.foreground(true);}
    void close(){if(secureSpeech!=null){secureSpeech.close();secureSpeech=null;}closed=true;ttsReady=false;if(roomMusic!=null){roomMusic.close();roomMusic=null;}if(exportFile!=null)finishExport("cancelled","Exportación cancelada.");ReaderService.clear(activity);if(tts!=null){tts.stop();tts.shutdown();tts=null;}}
    void result(int result,Intent data){if(exportFile!=null&&exportSaving){Uri uri=(result==Activity.RESULT_OK&&data!=null)?data.getData():null;if(uri==null||!"content".equals(uri.getScheme()))finishExport("cancelled","Exportación cancelada.");else saveValidatedWav(uri);}}
    void transport(String command){if(activity.isFinishing())return;if(("pause".equals(command)||"stop".equals(command))&&tts!=null){releaseSecureSpeech();tts.stop();}if(readerSpeech!=null)readerSpeech.transportEvent(command);}
    private volatile File exportFile;
    private String exportId;
    private String exportTitle;
    private boolean exportSaving;
    private final android.os.Handler exportHandler=new android.os.Handler(android.os.Looper.getMainLooper());
    private Runnable exportTimeout;
    private volatile TextToSpeech tts;
    private volatile boolean closed;
    private volatile boolean ttsReady;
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
    private JSONArray localVoiceList() {
            if(!bridgeTrusted.getAsBoolean())return new JSONArray();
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
            return result;
        }
    private SecureSpeechChannel secureSpeech;
    void bindSecureSpeech(SecureSpeechChannel channel){secureSpeech=channel;}
    JSONArray secureLocalVoices(){return localVoiceList();}
    boolean secureLocalSpeak(String text,String voice,String id){
        // Never disrupt an existing book narration or WAV export from a decorative action.
        if(closed||!trusted.getAsBoolean()||exportFile!=null||ReaderService.hasSession()||readerSpeechActive()||tts==null||tts.isSpeaking())return false;
        Voice selected=localVoice(voice);if(selected==null||!selected.getName().equals(voice)||text==null||text.trim().isEmpty()||text.length()>4000)return false;
        if(tts.setVoice(selected)!=TextToSpeech.SUCCESS)return false;
        tts.setSpeechRate(.95f);return tts.speak(text,TextToSpeech.QUEUE_FLUSH,null,id)==TextToSpeech.SUCCESS;
    }
    boolean secureLocalStop(){return tts!=null&&tts.stop()==TextToSpeech.SUCCESS;}
    private boolean releaseSecureSpeech(){return secureSpeech==null||secureSpeech.releaseForOtherCapability();}
    private SecureReaderSpeechChannel readerSpeech;
    void bindReaderSpeech(SecureReaderSpeechChannel channel){readerSpeech=channel;}
    private boolean readerSpeechActive(){return readerSpeech!=null&&readerSpeech.speaking();}
    JSONObject readerVoiceStatus()throws org.json.JSONException{if(!trusted.getAsBoolean())throw new IllegalStateException("reader host");return new JSONObject().put("ready",ttsReady).put("voices",SecureSpeechChannel.validatedVoices(localVoiceList()));}
    boolean typedReaderSpeak(String text,String voice,float rate,String id){
        if(closed||!trusted.getAsBoolean()||exportFile!=null||!releaseSecureSpeech()||tts==null)return false;
        Voice selected=localVoice(voice);if(selected==null||!selected.getName().equals(voice)||tts.setVoice(selected)!=TextToSpeech.SUCCESS)return false;
        tts.setSpeechRate(rate);return tts.speak(text,TextToSpeech.QUEUE_FLUSH,null,id)==TextToSpeech.SUCCESS;
    }
    boolean typedReaderSilence(int ms,String id){return !closed&&trusted.getAsBoolean()&&exportFile==null&&releaseSecureSpeech()&&tts!=null&&ttsReady&&tts.playSilentUtterance(ms,TextToSpeech.QUEUE_ADD,id)==TextToSpeech.SUCCESS;}
    boolean typedReaderStop(){return tts!=null&&tts.stop()==TextToSpeech.SUCCESS;}
    void typedReaderMedia(ProductReaderMediaProtocol.Request r){if(!trusted.getAsBoolean())throw new IllegalStateException("reader media");if(r.playing||ReaderService.hasSession())ReaderService.update(activity,r.title,Math.min(r.page,r.total),r.total,r.chapter,null,r.playing,r.previous,r.next);}
    void typedEndMedia(){ReaderService.clear(activity);}
    boolean typedInstallVoice(){if(!trusted.getAsBoolean())return false;try{activity.startActivity(new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA));return true;}catch(ActivityNotFoundException e){try{activity.startActivity(new Intent("com.android.settings.TTS_SETTINGS"));return true;}catch(ActivityNotFoundException ignored){return false;}}}
    void typedExportWav(String text,String voice,String title){beginWavExport(text,voice,title);}
    void revokeReaderExport(){if(exportFile!=null){if(!exportSaving&&tts!=null)tts.stop();finishExport("cancelled","Exportación cancelada.");}}



    private static String bounded(String text, int size) {
        return text == null ? "" : text.substring(0, Math.min(size, text.length()));
    }

    private boolean isExportId(String id){return id!=null&&id.startsWith("export-");}
    private void exportEvent(String state,String message){

        if(readerSpeech!=null)readerSpeech.wavEvent(state,message);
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
                if(out!=null&&f==exportFile){byte[] buf=new byte[8192];for(int n;(n=in.read(buf))!=-1;){if(f!=exportFile)throw new IOException("export revoked");out.write(buf,0,n);}out.flush();ok=f==exportFile;}
            }catch(Exception e){ok=false;}
            final boolean saved=ok;
            activity.runOnUiThread(()->{
                if(f!=exportFile)return;
                finishExport(saved?"saved":"error",saved?"WAV guardado en el destino elegido.":"No se pudo escribir el WAV en el destino elegido.");
            });
        },"bookhaven-wav-save").start();
    }

        private void beginWavExport(String text,String voiceURI,String title){
            if(!trusted.getAsBoolean())return;
            if(exportFile!=null){exportEvent("error","Ya hay una exportación en curso.");return;}
            if(!releaseSecureSpeech()||ReaderService.hasSession()||(tts!=null&&tts.isSpeaking())){exportEvent("error","Detén la narración antes de exportar.");return;}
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

    private SecureRoomMusicChannel secureRoomMusic;
    void bindSecureRoomMusic(SecureRoomMusicChannel channel){secureRoomMusic=channel;roomMusic.observe(()->{try{if(secureRoomMusic!=null)secureRoomMusic.event(roomMusicSnapshot());}catch(org.json.JSONException ignored){}});}
    void secureRoomMusicConfigure(String track,float gain,boolean enabled){
        if(!trusted.getAsBoolean()||roomMusic==null)throw new IllegalStateException("ROOM_MUSIC_DENIED");roomMusic.configure(track,gain,enabled);
    }
    void revokeRoomMusic(){if(roomMusic!=null)roomMusic.foreground(false);}
    private JSONObject roomMusicSnapshot()throws org.json.JSONException{RoomMusicController m=roomMusic;if(m==null)throw new IllegalStateException("ROOM_MUSIC_CLOSED");return new JSONObject().put("track",m.track()).put("phase",m.phase()).put("target",m.target()).put("applied",m.applied()).put("native",true).put("paused",!"playing".equals(m.phase()));}
    JSONObject secureRoomMusicStatus()throws org.json.JSONException{if(!trusted.getAsBoolean())throw new IllegalStateException("ROOM_MUSIC_DENIED");return roomMusicSnapshot();}
    private void notifyReaderRange(String id,int offset){if(id!=null&&id.startsWith("reader-"))activity.runOnUiThread(()->{if(readerSpeech!=null)readerSpeech.callback(id,"range",offset);});}
    private void notifySpeech(String id,String event){activity.runOnUiThread(()->{if(id==null)return;if(id.startsWith("reader-")&&readerSpeech!=null)readerSpeech.callback(id,event,0);else if(id.startsWith("local-")&&secureSpeech!=null)secureSpeech.callback(id,event);});}
}
