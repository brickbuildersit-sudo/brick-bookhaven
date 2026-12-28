package org.brick.bookhaven.r13;
import org.json.*;
public final class ForegroundUpdateCapabilitiesTest {
 static final class State implements ForegroundUpdateCapabilities.Port {
  int checks,closed;public String status(){return "{\"state\":\"unlinked\"}";}public void check(boolean manual){checks++;}public void close(){closed++;}
 }
 static void deny(ForegroundUpdateCapabilities c,String op,String args){try{c.invoke(op,new JSONArray(args));throw new AssertionError("Accepted "+op);}catch(IllegalArgumentException expected){}}
 public static void main(String[] args){
  State s=new State();ForegroundUpdateCapabilities c=new ForegroundUpdateCapabilities(s);
  if(!c.invoke("updateStatus",new JSONArray("[]")).equals(s.status()))throw new AssertionError();
  c.invoke("updateCheck",new JSONArray("[true]"));
  deny(c,"updateCheck","[1]");deny(c,"updateStatus","[false]");deny(c,"updateLink","[]");deny(c,"updateDownload","[]");deny(c,"updateInstall","[]");deny(c,"updateCancel","[]");
  if(s.checks!=1||c.handles("updateInstall"))throw new AssertionError();c.close();if(s.closed!=1)throw new AssertionError();
  System.out.println("PASS update status/check, six negative no-effect capabilities");
 }
}
