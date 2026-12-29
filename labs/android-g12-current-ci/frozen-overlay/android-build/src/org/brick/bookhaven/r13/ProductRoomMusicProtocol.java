package org.brick.bookhaven.r13;
import java.util.regex.Pattern;
import java.util.regex.Matcher;
/** Canonical wire gains are fixed-point 0..10000; no NaN, coercion, URLs or arbitrary track. */
final class ProductRoomMusicProtocol {
 private static final Pattern R=Pattern.compile("\\{\"nav\":\"([0-9a-f-]{36})\",\"id\":([1-9][0-9]{0,15}),\"op\":\"(status|configure)\",\"args\":\\[(?:\"(herbs|snow)\",(0|[1-9][0-9]{0,4}),(true|false))?\\]\\}");
 static final class Request {final long id;final String op,track;final float gain;final boolean enabled;Request(long n,String o,String t,float g,boolean e){id=n;op=o;track=t;gain=g;enabled=e;}}
 static Request parse(String s,String nav,long prior){if(s==null||s.length()>192||nav==null)return null;Matcher m=R.matcher(s);if(!m.matches()||!nav.equals(m.group(1)))return null;long n=Long.parseLong(m.group(2));String op=m.group(3),track=m.group(4);if(n<=prior||n>9007199254740991L||("configure".equals(op)!=(track!=null)))return null;int gain=track==null?0:Integer.parseInt(m.group(5));if(gain>10000)return null;return new Request(n,op,track,gain/10000f,"true".equals(m.group(6)));}
}
