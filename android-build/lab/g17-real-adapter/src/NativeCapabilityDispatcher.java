package org.brick.bookhaven.r13;

import org.json.*;

/** Actual native controllers, not dummy results. Remote/update/media actions intentionally absent in cut 1. */
final class NativeCapabilityDispatcher {
    private final MainActivity.LegacySpeech legacy;
    private final NativeSpeechController.LocalSpeech speech;
    private final UpdateBridge updates;
    NativeCapabilityDispatcher(MainActivity.LegacySpeech legacy,NativeSpeechController.LocalSpeech speech,UpdateBridge updates){
        this.legacy=legacy;this.speech=speech;this.updates=updates;
    }
    Object invoke(String op,JSONArray a)throws JSONException {
        switch(op){
            case "snapshot": arity(a,0);return snapshot();
            case "saveReadingPosition": return save(a);
            case "forgetReadingPosition": arity(a,1);legacy.forgetReadingPosition(str(a,0,160));return legacy.readingPositions();
            case "localSpeak": arity(a,3);speech.speak(str(a,0,12000),str(a,1,256),str(a,2,160));return JSONObject.NULL;
            case "localStop": arity(a,0);speech.stop();return JSONObject.NULL;
            case "speak": arity(a,4);legacy.speak(str(a,0,12000),str(a,1,160),str(a,2,256),number(a,3,0.25,4));return JSONObject.NULL;
            case "cancel": arity(a,0);legacy.cancel();return JSONObject.NULL;
            default: throw new IllegalArgumentException("operation");
        }
    }
    private JSONObject snapshot()throws JSONException{
        return new JSONObject().put("readingPositions",legacy.readingPositions())
           .put("speechReady",legacy.speechReady()).put("availableVoices",legacy.availableVoices())
           .put("voices",speech.voices()).put("roomMusicState",legacy.roomMusicState())
           .put("updateStatus",updates.status());
    }
    private JSONObject save(JSONArray a)throws JSONException{
        arity(a,6);
        boolean saved=legacy.saveReadingPosition(str(a,0,160),integer(a,1,0,2147483647),integer(a,2,0,2147483647),bool(a,3),
            whole(a,4,0,9007199254740991L),integer(a,5,0,2147483647));
        // ReadingPositionStore may keep a newer row: return authoritative read, never optimistic success.
        return new JSONObject().put("saved",saved).put("readingPositions",legacy.readingPositions());
    }
    private static void arity(JSONArray a,int n){if(a.length()!=n)throw new IllegalArgumentException("arity");}
    private static String str(JSONArray a,int i,int max){Object v=a.opt(i);if(!(v instanceof String)||((String)v).length()>max)throw new IllegalArgumentException("string");return (String)v;}
    private static boolean bool(JSONArray a,int i){Object v=a.opt(i);if(!(v instanceof Boolean))throw new IllegalArgumentException("bool");return (Boolean)v;}
    private static double number(JSONArray a,int i,double low,double high){Object v=a.opt(i);if(!(v instanceof Number))throw new IllegalArgumentException("number");double n=((Number)v).doubleValue();if(!Double.isFinite(n)||n<low||n>high)throw new IllegalArgumentException("range");return n;}
    private static long whole(JSONArray a,int i,long low,long high){double n=number(a,i,low,high);if(n!=Math.rint(n))throw new IllegalArgumentException("integer");return (long)n;}
    private static int integer(JSONArray a,int i,int low,int high){return (int)whole(a,i,low,high);}
}
