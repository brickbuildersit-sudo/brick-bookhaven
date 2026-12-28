package org.brick.bookhaven.r13;
import org.json.JSONArray;
/** Real JVM org.json dependency, no Android TTS hardware claim. */
public final class ForegroundSpeechDispatchTest {
 static final class Port implements ForegroundSpeechDispatch.SpeechPort {
    int count;String id;
    public void speak(String t,String i,String v,double r){count++;id=i;}
    public void localSpeak(String t,String v,String i){count++;id=i;}
    public void cancel(){count++;}
    public void localStop(){count++;}
    public void silence(int ms,String i){count++;id=i;}
 }
 static void check(boolean condition){if(!condition)throw new AssertionError();}
 static void deny(Port p,String op,String args){int n=p.count;try{ForegroundSpeechDispatch.invoke(op,new JSONArray(args),p);throw new AssertionError("Accepted "+op);}catch(IllegalArgumentException expected){}check(p.count==n);}
 public static void main(String[] args){
    Port p=new Port();
    ForegroundSpeechDispatch.invoke("speak",new JSONArray("[\"hello\",\"bh-1\",\"local\",1.0]"),p);
    ForegroundSpeechDispatch.invoke("silence",new JSONArray("[1500,\"bh-2\"]"),p);
    ForegroundSpeechDispatch.invoke("cancel",new JSONArray("[]"),p);check(p.count==3&&p.id.equals("bh-2"));
    deny(p,"speak","[\"hello\",\"foreign\",\"local\",1]");deny(p,"speak","[\"hello\",\"bh-3\",\"local\",9]");
    deny(p,"silence","[1501,\"bh-4\"]");deny(p,"silence","[1.5,\"bh-4\"]");deny(p,"cancel","[true]");
    deny(p,"localSpeak","[\"a\",\"v\",\"bh-1\"]");deny(p,"libraryRead","[]");deny(p,"updateInstall","[]");
    check(!ForegroundSpeechDispatch.handles("librarySnapshot")&&!ForegroundSpeechDispatch.handles("updateInstall"));
    System.out.println("PASS foreground dispatcher positive and 8 deny no-effect cases");
 }
}
