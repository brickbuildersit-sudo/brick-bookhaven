package org.brick.bookhaven.r13;
import android.app.Activity;
import android.os.*;
import android.widget.*;
import org.json.*;
import java.util.*;

/** Native-only functional subprobe: actual controllers, local generated tone,
 * caller-owned commands, no WebView, no accounts, no network or installer. */
public final class G12ProbeActivity extends Activity {
    private final Handler h=new Handler(Looper.getMainLooper());
    private TextView report;
    private NativeSpeechController speech;
    private RoomMusicController music;
    private AndroidRoomMusic backend;
    private UpdateController update;
    private boolean closed;
    private String voiceId="";
    private final StringBuilder ledger=new StringBuilder();
    private void line(String s){if(closed)return;ledger.append(s).append('\n');report.setText(ledger.toString());android.util.Log.i("BH_G12_PORT",s);}
    private void button(LinearLayout box,String label,Runnable r){Button b=new Button(this);b.setText(label);b.setOnClickListener(v->{try{r.run();}catch(Exception x){line(label+" FAIL "+x.getClass().getSimpleName());}});box.addView(b);}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        ScrollView scroll=new ScrollView(this);LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);scroll.addView(box);setContentView(scroll);
        report=new TextView(this);box.addView(report);
        if(!"org.brick.bookhaven.g12portprobe".equals(getPackageName())){line("BAD_PACKAGE");return;}
        FixtureUpdateTransport.init(this);backend=new AndroidRoomMusic(this);music=new RoomMusicController(backend);
        speech=new NativeSpeechController(this,()->!closed,()->!closed,this::speechEvent);speech.initialize();
        update=new UpdateController(this,this::updateEvent);
        button(box,"Music sequence (synthetic tone)",()->{music.configure("herbs",.4f,true);waitGain("room",.4f,true,()->{
            music.configure("herbs",.052f,true);waitGain("duck",.052f,true,()->{
                music.configure("herbs",.4f,true);waitGain("restore",.4f,true,()->{
                    music.configure("herbs",0,false);waitGain("mute",0,false,()->{
                        music.configure("snow",.4f,true);waitGain("track_change",.4f,true,()->{});
                    });
                });
            });
        });});
        button(box,"Speak offline Spanish",()->startSpeech("es"));button(box,"Speak offline English",()->startSpeech("en"));
        button(box,"Stop and restore gain",()->{speech.cancel();music.configure("herbs",.4f,true);waitGain("stop_restore",.4f,true,()->{});});
        button(box,"Link fixture (G12-fixture-only)",()->update.link());
        button(box,"Check",()->update.check(true));button(box,"Download fixture",()->update.download());button(box,"Cancel",()->update.cancel());
        for(FixtureUpdateTransport.Mode m:FixtureUpdateTransport.Mode.values())button(box,"Fixture "+m.name(),()->{FixtureUpdateTransport.mode=m;line("fixture_mode="+m.name());});
        line("G12_PORT_PROBE_READY");line("No installer: use only synthetic update data and native controllers");
    }
    private void waitGain(String name,float target,boolean active,Runnable next){
        long deadline=SystemClock.uptimeMillis()+6000L;
        h.post(new Runnable(){@Override public void run(){
            if(closed)return;float gain=backend.probeGain;
            if(Math.abs(gain-target)<0.002f&&(active?"playing".equals(music.phase()):"paused".equals(music.phase()))){
                line("music_"+name+" PASS applied_gain="+gain+" track="+music.track()+" phase="+music.phase());next.run();
            }else if(SystemClock.uptimeMillis()>=deadline)line("music_"+name+" FAIL phase="+music.phase()+" target="+target+" observed="+gain);
            else h.postDelayed(this,50);
        }});
    }
    private void startSpeech(String lang){
        try{
            if(!speech.speechReady()){line("tts_"+lang+" NOT_RUN no_ready_installed_engine");return;}
            JSONArray v=new JSONArray(speech.availableVoices());JSONObject chosen=null;
            for(int i=0;i<v.length();i++){
                JSONObject voice=v.getJSONObject(i);String tag=voice.optString("lang");
                if(!tag.startsWith(lang)||!voice.optBoolean("localService"))continue;
                if(lang.equals("es")&&!tag.matches("es-(419|AR|BO|CL|CO|CR|CU|DO|EC|GT|HN|MX|NI|PA|PE|PR|PY|SV|US|UY|VE)(-.*)?"))continue;
                if(chosen==null||tag.equals("es-CL")||(!tag.equals("es-ES")&&chosen.optString("lang").equals("es-ES")))chosen=voice;
            }
            if(chosen==null){line("tts_"+lang+" NOT_RUN no_offline_voice");return;}
            String tag=chosen.optString("lang");
            if(lang.equals("es")&&!tag.matches("es-(419|AR|BO|CL|CO|CR|CU|DO|EC|GT|HN|MX|NI|PA|PE|PR|PY|SV|US|UY|VE)(-.*)?")){line("tts_es NOT_RUN no_LatAm_locale");return;}
            voiceId="bh-"+SystemClock.uptimeMillis();
            music.configure("herbs",.4f,true);
            line("tts_requested language="+tag);
            speech.speak(lang.equals("es")?"Prueba sintética de lectura. La biblioteca está preparada.":"Synthetic reading test. The library is ready.",voiceId,chosen.getString("voiceURI"),.95);
        }catch(Exception e){line("tts_"+lang+" FAIL "+e.getClass().getSimpleName());}
    }
    private void speechEvent(String name,Object value){
        if(closed||!"bh-native-tts".equals(name)||!(value instanceof JSONObject))return;
        JSONObject detail=(JSONObject)value;
        if(!voiceId.equals(detail.optString("id"))||voiceId.isEmpty())return;
        String state=detail.optString("type");
        if("start".equals(state)){line("tts_start observed");music.configure("herbs",.052f,true);waitGain("during_speech",.052f,true,()->{});}
        if("end".equals(state)||"error".equals(state)){line("tts_"+state+" observed");music.configure("herbs",.4f,true);waitGain("after_speech",.4f,true,()->{});voiceId="";}
    }
    private void updateEvent(JSONObject state){
        if(closed)return;String value=state.optString("state");
        line("update_state="+value+" linked="+state.optBoolean("linked")+" installed="+state.optInt("installedCode"));
        if("ready".equals(value)){java.io.File f=new java.io.File(getCacheDir(),"bookhaven-update.apk");JSONObject release=state.optJSONObject("release");line("update_verified_ready="+(release!=null&&f.isFile()&&f.length()==release.optLong("bytes"))+" (installation NOT_RUN)");}
    }
    @Override protected void onPause(){if(music!=null)music.foreground(false);if(speech!=null)speech.pause();super.onPause();}
    @Override protected void onResume(){super.onResume();if(music!=null)music.foreground(true);if(speech!=null)speech.resume();}
    @Override protected void onDestroy(){closed=true;h.removeCallbacksAndMessages(null);if(speech!=null)speech.close();if(music!=null)music.close();if(update!=null)update.close();super.onDestroy();}
}
