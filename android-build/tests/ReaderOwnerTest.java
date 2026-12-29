package org.brick.bookhaven.r13;
import java.util.*;
final class ReaderOwnerTest {
 static String NAV="00000000-0000-0000-0000-000000000000";
 static void ok(boolean b){if(!b)throw new AssertionError();}
 static class Engine implements ReaderUtteranceOwner.Engine{String id;int calls,stops;boolean stop=true;public boolean speak(String t,String v,float r,String i){id=i;calls++;return true;}public boolean silence(int m,String i){id=i;calls++;return true;}public boolean stop(){stops++;return stop;}}
 static String req(long id,String op,String args){return "{\"nav\":\""+NAV+"\",\"id\":"+id+",\"op\":\""+op+"\",\"args\":"+args+"}";}
 public static void main(String[]x){Engine e=new Engine();List<String> events=new ArrayList<>();ReaderUtteranceOwner o=new ReaderUtteranceOwner(NAV,e,(a,b,t,c)->events.add(a+":"+b+":"+t+":"+c));
 ok(o.speak(1,1,"test","voice",1000));String first=e.id;ok(!o.cancel(2));ok(!o.speak(2,2,"x","v",1000));o.callback(first,"range",2);ok(events.isEmpty());o.callback(first,"start",0);o.callback(first,"start",0);o.callback(first,"range",5);o.callback(first,"range",3);ok(events.size()==2);e.stop=false;ok(!o.cancel(1));ok(o.active());e.stop=true;ok(o.cancel(1));ok(!o.active());o.callback(first,"end",0);ok(events.size()==2);ok(o.speak(2,3,"next","voice",500));String second=e.id;o.callback(first,"start",0);o.callback(second,"start",0);o.callback(second,"end",0);ok(!o.active());ok(!o.silence(1,4,200));ok(o.silence(2,4,200));String sil=e.id;o.callback(second,"end",0);o.callback(sil,"end",0);ok(events.size()==5);o.close();ok(!o.speak(2,5,"x","v",1000));
 for(String s:new String[]{req(1,"status","[]"),req(2,"cancel","[1]"),req(3,"silence","[1,1500]"),req(4,"speak","[1,\"dGVzdA\",\"dm9pY2U\",1000]")})ok(ProductReaderSpeechProtocol.parse(s,NAV,0)!=null);
 for(String s:new String[]{req(1,"cancel","[0]"),req(2,"silence","[1,1501]"),req(3,"speak","[1,\"dGVzdA\",\"dm9pY2U\",2001]"),req(4,"speak","[1,\"dGVzdA=\",\"dm9pY2U\",1000]"),req(5,"cancel","[1,2]"),req(6,"cancel","[9007199254740992]"),req(7,"cancel","[1]").replace("\"id\":7","\"id\":7,\"id\":8")})ok(ProductReaderSpeechProtocol.parse(s,NAV,0)==null);
 ok(ProductReaderSpeechProtocol.parse(req(9,"status","[]"),NAV,9)==null);ok(ProductReaderSpeechProtocol.parse(req(9,"status","[]"),"other",0)==null);
 for(String s:new String[]{req(1,"endMedia","[1]"),req(2,"installVoice","[1]"),req(3,"exportWav","[1,\"dGVzdA\",\"dm9pY2U\",\"dGl0bGU\"]"),req(4,"mediaState","[1,\"dGl0bGU\",0,10,\"\",true,false,true]")})ok(ProductReaderMediaProtocol.parse(s,NAV,0)!=null);
 for(String s:new String[]{req(1,"endMedia","[0]"),req(2,"installVoice","[1,\"url\"]"),req(3,"exportWav","[1,\"dGVzdA\",\"\",\"\"]"),req(4,"mediaState","[1,\"dGl0bGU\",0,0,\"\",true,false,true]"),req(5,"mediaState","[1,\"dGl0bGU\",-1,10,\"\",true,false,true]"),req(6,"exportWav","[1,\"dGVzdA\",\"dm9pY2U\",\"\",\"/tmp\"]")})ok(ProductReaderMediaProtocol.parse(s,NAV,0)==null);
 System.out.println("PASS exact owner isolation, failed stop, stale/duplicate/oversize callbacks, typed speech/media finite positive/negative, no path/URI");
 }
}
