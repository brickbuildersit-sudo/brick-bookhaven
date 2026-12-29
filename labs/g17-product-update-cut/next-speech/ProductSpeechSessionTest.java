package org.brick.bookhaven.r13;
import java.util.ArrayList;
import java.util.List;
public final class ProductSpeechSessionTest {
 public static void main(String[] args){
  List<String> events=new ArrayList<>();class Engine implements ProductSpeechSession.Engine {String id;boolean ok=true;boolean stopOk=true;int stops;public boolean speak(String t,String v,String i){id=i;return ok;}public boolean stop(){stops++;return stopOk;}};
  Engine e=new Engine();ProductSpeechSession s=new ProductSpeechSession("12345678-1234-abcd-1234-123456789abc",e,(i,t)->events.add(i+":"+t));
  check(s.speak(1,"a",""));String first=e.id;s.callback(first,"start");s.callback(first,"start");s.callback("old","end");check(events.size()==1);
  check(s.speak(2,"b",""));String second=e.id;s.callback(first,"end");s.callback(second,"start");s.callback(second,"end");s.callback(second,"end");check(events.toString().equals("[1:start, 1:stop, 2:start, 2:end]"));
  e.ok=false;check(!s.speak(3,"c",""));check(events.get(events.size()-1).equals("3:error"));e.ok=true;
  check(s.speak(4,"d",""));String fourth=e.id;check(s.releaseForOtherCapability());s.callback(fourth,"stop");check(events.get(events.size()-1).equals("4:stop"));
  check(s.speak(5,"e",""));e.stopOk=false;check(!s.speak(6,"f",""));check(events.get(events.size()-1).equals("5:error"));int beforeRetry=e.stops;check(!s.stop());check(e.stops==beforeRetry+1);check(!s.releaseForOtherCapability());e.stopOk=true;
  check(s.speak(7,"g",""));String seventh=e.id;int before=events.size();s.close();s.callback(seventh,"end");check(!s.speak(8,"h",""));check(!s.stop());check(events.size()==before);
  System.out.println("PASS speech session (replace/cancel/deny/old IDs/duplicate events/other capability/close; no Android)");
 }
 private static void check(boolean ok){if(!ok)throw new AssertionError();}
}
