package org.brick.bookhaven.r13;
import java.util.regex.*;import java.util.Base64;import java.nio.ByteBuffer;import java.nio.charset.*;
/** Finite media metadata, explicit settings and WAV commands. No file/path/URI supplied by JS. */
final class ProductReaderMediaProtocol {
 private static final String PREFIX="\\{\"nav\":\"([0-9a-f-]{36})\",\"id\":([1-9][0-9]{0,15}),\"op\":\"";
 private static final String OWNER="([1-9][0-9]{0,15})";
 private static final Pattern SIMPLE=Pattern.compile(PREFIX+"(endMedia|installVoice)\",\"args\":\\["+OWNER+"\\]\\}");
 private static final Pattern WAV=Pattern.compile(PREFIX+"exportWav\",\"args\":\\["+OWNER+",\"([A-Za-z0-9_-]{1,16000})\",\"([A-Za-z0-9_-]{1,1024})\",\"([A-Za-z0-9_-]{0,768})\"\\]\\}");
 // Current actual product passes empty art; preserve that contract and avoid untrusted raster metadata on this transport.
 private static final Pattern MEDIA=Pattern.compile(PREFIX+"mediaState\",\"args\":\\["+OWNER+",\"([A-Za-z0-9_-]{0,768})\",(0|[1-9][0-9]{0,8}),([1-9][0-9]{0,8}),\"([A-Za-z0-9_-]{0,400})\",(true|false),(true|false),(true|false)\\]\\}");
 static final class Request{final long id,owner;final String op;String title,chapter,text,voice;int page,total;boolean playing,previous,next;Request(long id,long owner,String op){this.id=id;this.owner=owner;this.op=op;}}
 private static boolean valid(Matcher m,String nav,long prior,int owner){return m.matches()&&nav.equals(m.group(1))&&number(m.group(2),prior)&&number(m.group(owner),0);}
 private static boolean number(String s,long prior){long n=Long.parseLong(s);return n>prior&&n<=ProductReaderSpeechProtocol.MAX;}
 static Request parse(String raw,String nav,long prior){if(raw==null||nav==null||raw.length()>20000)return null;Matcher m=SIMPLE.matcher(raw);if(valid(m,nav,prior,4))return new Request(Long.parseLong(m.group(2)),Long.parseLong(m.group(4)),m.group(3));m=WAV.matcher(raw);if(valid(m,nav,prior,3))return wav(m);m=MEDIA.matcher(raw);return valid(m,nav,prior,3)?media(m):null;}
 private static Request wav(Matcher m){try{Request r=new Request(Long.parseLong(m.group(2)),Long.parseLong(m.group(3)),"exportWav");r.text=decode(m.group(4));r.voice=decode(m.group(5));r.title=decode(m.group(6));return r.text.length()<=3000&&!r.text.trim().isEmpty()&&!r.voice.isEmpty()&&r.voice.length()<=256&&r.title.length()<=64?r:null;}catch(IllegalArgumentException|CharacterCodingException e){return null;}}
 private static Request media(Matcher m){try{Request r=new Request(Long.parseLong(m.group(2)),Long.parseLong(m.group(3)),"mediaState");r.title=decode(m.group(4));r.page=Integer.parseInt(m.group(5));r.total=Integer.parseInt(m.group(6));r.chapter=decode(m.group(7));r.playing=Boolean.parseBoolean(m.group(8));r.previous=Boolean.parseBoolean(m.group(9));r.next=Boolean.parseBoolean(m.group(10));return r.title.length()<=140&&r.chapter.length()<=75?r:null;}catch(IllegalArgumentException|CharacterCodingException e){return null;}}
 private static String decode(String s)throws CharacterCodingException{byte[] b=Base64.getUrlDecoder().decode(s);if(!s.equals(Base64.getUrlEncoder().withoutPadding().encodeToString(b)))throw new IllegalArgumentException("canonical");return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(b)).toString();}
}
