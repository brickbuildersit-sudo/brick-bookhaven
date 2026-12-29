package org.brick.bookhaven.r13;
import java.util.regex.*;import java.util.Base64;import java.nio.ByteBuffer;import java.nio.charset.*;
/** Reader-only fixed commands; owner is a document-local capability, native IDs never accepted. */
final class ProductReaderSpeechProtocol {
 static final long MAX=9007199254740991L;
 private static final String PREFIX="\\{\"nav\":\"([0-9a-f-]{36})\",\"id\":([1-9][0-9]{0,15}),\"op\":\"";
 private static final String OWNER="([1-9][0-9]{0,15})";
 private static final Pattern STATUS=Pattern.compile(PREFIX+"status\",\"args\":\\[\\]\\}");
 private static final Pattern STOP=Pattern.compile(PREFIX+"cancel\",\"args\":\\["+OWNER+"\\]\\}");
 private static final Pattern SILENCE=Pattern.compile(PREFIX+"silence\",\"args\":\\["+OWNER+",(0|[1-9][0-9]{0,3})\\]\\}");
 private static final Pattern SPEAK=Pattern.compile(PREFIX+"speak\",\"args\":\\["+OWNER+",\"([A-Za-z0-9_-]{1,22000})\",\"([A-Za-z0-9_-]{1,1024})\",([1-9][0-9]{2,3})\\]\\}");
 static final class Request{final long id,owner;final String op,text,voice;final int amount;Request(long id,long owner,String op,String text,String voice,int amount){this.id=id;this.owner=owner;this.op=op;this.text=text;this.voice=voice;this.amount=amount;}}
 private static boolean valid(Matcher m,String nav,long prior){return m.matches()&&nav.equals(m.group(1))&&number(m.group(2),prior);}
 private static boolean number(String s,long prior){long n=Long.parseLong(s);return n>prior&&n<=MAX;}
 static Request parse(String raw,String nav,long prior){if(raw==null||nav==null||raw.length()>24000)return null;
  Matcher m=STATUS.matcher(raw);if(valid(m,nav,prior))return new Request(Long.parseLong(m.group(2)),0,"status",null,null,0);
  m=STOP.matcher(raw);if(valid(m,nav,prior)&&number(m.group(3),0))return basic(m,"cancel",0);
  m=SILENCE.matcher(raw);if(valid(m,nav,prior)&&number(m.group(3),0)){int ms=Integer.parseInt(m.group(4));return ms<=1500?basic(m,"silence",ms):null;}
  m=SPEAK.matcher(raw);return valid(m,nav,prior)&&number(m.group(3),0)?spoken(m):null;
 }
 private static Request basic(Matcher m,String op,int amount){return new Request(Long.parseLong(m.group(2)),Long.parseLong(m.group(3)),op,null,null,amount);}
 private static Request spoken(Matcher m){try{String t=decode(m.group(4)),v=decode(m.group(5));int rate=Integer.parseInt(m.group(6));if(t.trim().isEmpty()||t.length()>4000||v.isEmpty()||v.length()>256||v.codePoints().anyMatch(Character::isISOControl)||rate<500||rate>2000)return null;return new Request(Long.parseLong(m.group(2)),Long.parseLong(m.group(3)),"speak",t,v,rate);}catch(IllegalArgumentException|CharacterCodingException e){return null;}}
 private static String decode(String s)throws CharacterCodingException{byte[] b=Base64.getUrlDecoder().decode(s);if(!s.equals(Base64.getUrlEncoder().withoutPadding().encodeToString(b)))throw new IllegalArgumentException("canonical");return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(b)).toString();}
}
