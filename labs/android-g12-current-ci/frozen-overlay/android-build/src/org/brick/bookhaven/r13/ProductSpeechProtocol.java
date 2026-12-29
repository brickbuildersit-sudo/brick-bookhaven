package org.brick.bookhaven.r13;
import java.util.regex.Pattern;
import java.util.regex.Matcher;
import java.util.Base64;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
/** Canonical fixed grammar. Arbitrary user content is base64url encoded UTF-8, not JSON syntax. */
final class ProductSpeechProtocol {
 private static final long MAX=9007199254740991L;
 private static final Pattern REQUEST=Pattern.compile("\\{\"nav\":\"([0-9a-f-]{36})\",\"id\":([1-9][0-9]{0,15}),\"op\":\"(voices|speak|stop)\",\"args\":\\[(?:\"([A-Za-z0-9_-]{1,22000})\",\"([A-Za-z0-9_-]{0,1024})\")?\\]\\}");
 static final class Request {final long id;final String op,text,voice;Request(long i,String o,String t,String v){id=i;op=o;text=t;voice=v;}}
 static Request parse(String raw,String nav,long prior){
  if(raw==null||raw.length()>24000||nav==null)return null;
  Matcher m=REQUEST.matcher(raw);if(!m.matches()||!nav.equals(m.group(1)))return null;
  long n=Long.parseLong(m.group(2));String op=m.group(3);if(n<=prior||n>MAX||("speak".equals(op)!=(m.group(4)!=null)))return null;
  try{String text=m.group(4)==null?"":decode(m.group(4)),voice=m.group(5)==null?"":decode(m.group(5));
   if("speak".equals(op)&&!validSpeech(text,voice))return null;
   return new Request(n,op,text,voice);
  }catch(IllegalArgumentException|CharacterCodingException bad){return null;}
 }
 private static boolean validSpeech(String text,String voice){return !text.trim().isEmpty()&&text.length()<=4000&&voice.length()<=256&&!voice.codePoints().anyMatch(Character::isISOControl);}
 private static String decode(String encoded)throws CharacterCodingException{
  byte[] bytes=Base64.getUrlDecoder().decode(encoded);if(!encoded.equals(Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)))throw new IllegalArgumentException("noncanonical");
  return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
 }
}
