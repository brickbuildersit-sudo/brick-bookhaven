package org.brick.bookhaven.r13;
import java.util.regex.Matcher;import java.util.regex.Pattern;
/** Transport-only commands. Native membership, consent, generation and available bytes remain authoritative. */
final class ProductDriveTransferProtocol {
 private static final String PREFIX="\\{\"nav\":\"([0-9a-f-]{36})\",\"id\":([1-9][0-9]{0,15}),\"op\":\"";
 private static final Pattern SNAP=Pattern.compile(PREFIX+"constraints\",\"args\":\\[\\]\\}");
 private static final Pattern START=Pattern.compile(PREFIX+"start\",\"args\":\\[\"([A-Za-z0-9_-]{1,512})\",\"(pdf|epub|cbz|cbr|txt)\",\"([A-Za-z0-9_.:-]{1,80})\",(0|[1-9][0-9]{0,11}),(true|false),(true|false)\\]\\}");
 private static final Pattern CANCEL=Pattern.compile(PREFIX+"cancel\",\"args\":\\[(0|[1-9][0-9]{0,9})\\]\\}");
 static final class Request{
  final long id,size;final int generation;final String op,book,format,version;final boolean wifiOnly,allowMobile;
  Request(long i,String o,String b,String f,String v,long s,boolean w,boolean m,int g){id=i;op=o;book=b;format=f;version=v;size=s;wifiOnly=w;allowMobile=m;generation=g;}
 }
 private static boolean validId(Matcher m,String nav,long prior){return nav.equals(m.group(1))&&Long.parseLong(m.group(2))>prior&&Long.parseLong(m.group(2))<=9007199254740991L;}
 private static boolean validStart(String id,String format,String version,long size,boolean wifiOnly,boolean allowMobile){return !(wifiOnly&&allowMobile||size>120L*1024*1024||("legacy-v1".equals(version)?(!"pdf".equals(format)||size!=0||!id.matches("[a-z0-9][a-z0-9-]{0,47}")):size<1));}
 static Request parse(String raw,String nav,long prior){
  if(raw==null||nav==null||raw.length()>800)return null;Matcher m=SNAP.matcher(raw);
  if(m.matches()&&validId(m,nav,prior))return new Request(Long.parseLong(m.group(2)),"constraints",null,null,null,0,false,false,0);
  m=START.matcher(raw);
  if(m.matches()&&validId(m,nav,prior)){
   long s=Long.parseLong(m.group(6));boolean w=Boolean.parseBoolean(m.group(7)),a=Boolean.parseBoolean(m.group(8));String f=m.group(4),v=m.group(5);
   if(!validStart(m.group(3),f,v,s,w,a))return null;
   return new Request(Long.parseLong(m.group(2)),"start",m.group(3),f,v,s,w,a,0);
  }
  m=CANCEL.matcher(raw);
  if(m.matches()&&validId(m,nav,prior)&&Long.parseLong(m.group(3))<=Integer.MAX_VALUE)return new Request(Long.parseLong(m.group(2)),"cancel",null,null,null,0,false,false,Integer.parseInt(m.group(3)));
  return null;
 }
}
