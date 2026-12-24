package org.brick.bookhaven.r13;
import java.util.*;
public class RoomMusicControllerTest {
 static final class Mock implements RoomMusicController.Player {
   Runnable ready,error; boolean released,playing;float gain;final String id;
   Mock(String id){this.id=id;}
   public void prepare(Runnable r,Runnable e){ready=r;error=e;}
   public void setVolume(float g){if(released)throw new AssertionError("released");gain=g;}
   public void start(){assert !released;playing=true;}
   public void pause(){playing=false;}
   public void release(){released=true;playing=false;}
 }
 static final class Backend implements RoomMusicController.Backend {
   final ArrayList<Mock> all=new ArrayList<>();
   public RoomMusicController.Player open(String t){Mock m=new Mock(t);all.add(m);return m;}
   public void ramp(RoomMusicController.Player p,float from,float to,Runnable done){p.setVolume(to);done.run();}
   public void cancelRamp(){}
 }
 public static void main(String[] args){
   Backend b=new Backend();RoomMusicController c=new RoomMusicController(b);
   c.configure("herbs",.28f,true);assert b.all.size()==1;Mock a=b.all.get(0);assert c.phase().equals("preparing");a.ready.run();assert a.playing&&a.gain==.28f;
   c.configure("snow",.28f,true);assert a.released;Mock s=b.all.get(1);a.ready.run();assert !a.playing;s.ready.run();assert s.playing;
   c.configure("snow",.0364f,true);assert s.gain==.0364f&&b.all.size()==2;
   c.configure("snow",.28f,true);assert s.gain==.28f;
   c.configure("snow",0f,false);assert !s.playing;assert c.phase().equals("paused");
   c.configure("snow",.28f,true);assert s.playing&&b.all.size()==2;
   c.foreground(false);assert !s.playing;c.foreground(true);assert s.playing;
   c.configure("unknown",1f,true);assert s.playing&&b.all.size()==2;
   c.configure("herbs",.28f,true);Mock h=b.all.get(2);assert s.released; c.foreground(false);h.ready.run();assert !h.playing;c.foreground(true);assert h.playing;
   h.error.run();assert h.released&&c.phase().equals("error");
   c.configure("herbs",.28f,true);Mock retry=b.all.get(3);retry.ready.run();assert retry.playing;c.close();assert retry.released;
   System.out.println("PASS native controller: startup, async switch, stale callbacks, duck/recover, independent stop, foreground, invalid track, error + retry, release");
 }
}
