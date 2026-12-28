package org.brick.bookhaven.r13;

import org.json.*;

/** No storage or Drive authority here; foreground-only speech shares the
 * exact typed dispatcher from the existing native capability lab. */
final class ForegroundGameCapabilities implements ForegroundSpeechDispatch.SpeechPort {
    private final NativeSpeechController speech;
    ForegroundGameCapabilities(NativeSpeechController controller){speech=controller;}
    boolean handles(String op){return "voiceSnapshot".equals(op)||ForegroundSpeechDispatch.handles(op);}
    Object invoke(String op,JSONArray args)throws JSONException{
        if("voiceSnapshot".equals(op)){
            if(args.length()!=0)throw new IllegalArgumentException("arity");
            String voices=speech.availableVoices();
            if(voices.length()>65536||new JSONArray(voices).length()>512)throw new IllegalArgumentException("voice snapshot bound");
            return new JSONObject().put("speechReady",speech.speechReady()).put("availableVoices",voices);
        }
        return ForegroundSpeechDispatch.invoke(op,args,this);
    }
    public void speak(String t,String i,String v,double r){speech.speak(t,i,v,r);}
    public void localSpeak(String t,String v,String i){speech.new LocalSpeech().speak(t,v,i);}
    public void cancel(){speech.cancel();}
    public void localStop(){speech.new LocalSpeech().stop();}
    public void silence(int ms,String i){speech.silence(ms,i);}
    void close(){speech.close();}
}
