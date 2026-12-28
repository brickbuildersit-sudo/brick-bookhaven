package org.brick.bookhaven.r13;

import org.json.*;

/** One typed foreground speech contract, used by both isolated host compositions. */
final class ForegroundSpeechDispatch {
    interface SpeechPort {
        void speak(String text,String id,String voice,double rate);
        void localSpeak(String text,String voice,String id);
        void cancel();
        void localStop();
        void silence(int millis,String id);
    }
    static boolean handles(String op){
        return "localSpeak".equals(op)||"localStop".equals(op)||"speak".equals(op)||"cancel".equals(op)||"silence".equals(op);
    }
    static Object invoke(String op,JSONArray a,SpeechPort speech){
        switch(op){
            case "localSpeak": arity(a,3);speech.localSpeak(nonempty(a,0,4000),str(a,1,256),pattern(a,2,"bookhaven-[0-9]{1,12}",24));break;
            case "localStop": arity(a,0);speech.localStop();break;
            case "speak": arity(a,4);speech.speak(nonempty(a,0,4000),speechId(a,1),nonempty(a,2,256),number(a,3,0.5,2));break;
            case "cancel": arity(a,0);speech.cancel();break;
            case "silence": arity(a,2);speech.silence(integer(a,0,0,1500),speechId(a,1));break;
            default:throw new IllegalArgumentException("speech operation");
        }
        return JSONObject.NULL;
    }
    private static String speechId(JSONArray a,int i){return pattern(a,i,"(bh|kids)-[0-9]{1,12}",17);}
    private static String nonempty(JSONArray a,int i,int max){String s=str(a,i,max);if(s.isEmpty())throw new IllegalArgumentException("empty");return s;}
    private static String pattern(JSONArray a,int i,String regex,int max){String s=str(a,i,max);if(!s.matches(regex))throw new IllegalArgumentException("pattern");return s;}
    private static void arity(JSONArray a,int n){if(a.length()!=n)throw new IllegalArgumentException("arity");}
    private static String str(JSONArray a,int i,int max){Object v=a.opt(i);if(!(v instanceof String)||((String)v).length()>max)throw new IllegalArgumentException("string");return (String)v;}
    private static double number(JSONArray a,int i,double low,double high){Object v=a.opt(i);if(!(v instanceof Number))throw new IllegalArgumentException("number");double n=((Number)v).doubleValue();if(!Double.isFinite(n)||n<low||n>high)throw new IllegalArgumentException("range");return n;}
    private static long whole(JSONArray a,int i,long low,long high){double n=number(a,i,low,high);if(n!=Math.rint(n))throw new IllegalArgumentException("integer");return (long)n;}
    private static int integer(JSONArray a,int i,int low,int high){return (int)whole(a,i,low,high);}
}
