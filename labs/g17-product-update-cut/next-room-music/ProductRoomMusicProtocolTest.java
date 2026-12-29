package org.brick.bookhaven.r13;
public class ProductRoomMusicProtocolTest {
 static final String NAV="12345678-1234-abcd-1234-123456789abc";
 static String r(long id,String op,String args){return "{\"nav\":\""+NAV+"\",\"id\":"+id+",\"op\":\""+op+"\",\"args\":["+args+"]}";}
 static void test(String raw,long prior,boolean expected){if((ProductRoomMusicProtocol.parse(raw,NAV,prior)!=null)!=expected)throw new AssertionError(raw);}
 public static void main(String[] args){test(r(1,"status",""),0,true);test(r(2,"configure","\"herbs\",1234,true"),1,true);test(r(3,"configure","\"snow\",0,false"),2,true);test(r(4,"configure","\"snow\",10000,true"),3,true);
 for(String bad:new String[]{"\"snow\",10001,true","\"snow\",-1,true","\"snow\",NaN,true","\"snow\",0.1,true","\"snow\",01,true","\"snow\",1,\"true\"","\"https://invalid.example/song\",1,true","\"snow\",1,true,5",""})test(r(2,"configure",bad),1,false);
 test(r(2,"status","\"snow\",0,true"),1,false);test(r(2,"status",""),2,false);test(r(2,"status","").replace(NAV,NAV.replace('a','f')),1,false);test(r(2,"status","").replace("\"id\":2","\"id\":2,\"id\":3"),1,false);test(r(9007199254740992L,"status",""),1,false);System.out.println("PASS room music canonical protocol 4 positive / 14 negative (JVM only)");}
}
