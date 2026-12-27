package org.brick.bookhaven.labbridge;
public final class FrameAdmissionTest {
 static void check(boolean v,String m){if(!v)throw new AssertionError(m);}
 public static void main(String[] args){
   String o=FrameAdmission.ORIGIN;
   check(FrameAdmission.caller(true,true,true,true,o),"authorized main frame");
   check(!FrameAdmission.caller(true,true,true,false,o),"same-origin child");
   check(!FrameAdmission.caller(true,true,true,true,FrameAdmission.WRONG_ORIGIN),"wrong origin");
   check(!FrameAdmission.caller(true,true,true,true,o+".invalid"),"suffix spoof");
   check(!FrameAdmission.caller(true,true,true,true,"null"),"opaque origin");
   check(!FrameAdmission.caller(false,true,true,true,o),"missing feature");
   check(!FrameAdmission.caller(true,false,true,true,o),"inactive");
   check(!FrameAdmission.caller(true,true,false,true,o),"foreign WebView");
   check(FrameAdmission.generation("fresh","fresh")&&!FrameAdmission.generation("fresh","stale"),"generation");
   check(!FrameAdmission.generation(null,"fresh"),"revoked");
   check(FrameAdmission.id("ok-1")&&!FrameAdmission.id("x y"),"bounded id");
   System.out.println("PASS FrameAdmission synthetic policy");
 }
}
