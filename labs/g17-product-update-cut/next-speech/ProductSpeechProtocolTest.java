package org.brick.bookhaven.r13;
import java.util.Base64;
import java.nio.charset.StandardCharsets;
public final class ProductSpeechProtocolTest {
 private static final String NAV="12345678-1234-abcd-1234-123456789abc";
 private static String b(String s){return Base64.getUrlEncoder().withoutPadding().encodeToString(s.getBytes(StandardCharsets.UTF_8));}
 private static String q(long id,String op,String args){return "{\"nav\":\""+NAV+"\",\"id\":"+id+",\"op\":\""+op+"\",\"args\":["+args+"]}";}
 private static String pair(String a,String b){return "\""+a+"\",\""+b+"\"";}
 private static void yes(String q,long prior){if(ProductSpeechProtocol.parse(q,NAV,prior)==null)throw new AssertionError("positive denied");}
 private static void no(String q,long prior){if(ProductSpeechProtocol.parse(q,NAV,prior)!=null)throw new AssertionError("negative accepted");}
 public static void main(String[] args){
  yes(q(1,"voices",""),0);yes(q(2,"stop",""),1);String phrase="¡Hola, Mushu! \uD83D\uDC08 \"con comillas\"";String req=q(3,"speak",pair(b(phrase),b("es-cl-local")));yes(req,2);
  if(!phrase.equals(ProductSpeechProtocol.parse(req,NAV,2).text))throw new AssertionError("Unicode altered");yes(q(4,"speak",pair(b(phrase),"")),3);
  no(q(1,"voices",""),1);no(q(2,"speak",""),1);no(q(2,"stop",pair(b(phrase),"")),1);no(q(2,"speak",pair(b("  "),"")),1);no(q(2,"speak",pair("_w","")),1);no(q(2,"speak",pair("Zh","")),1);no(q(2,"speak",pair(b(phrase),b("\n"))),1);no(q(2,"speak",pair(b(phrase),b(new String(new char[257]).replace('\0','a')))),1);no(q(2,"voices","").replace("\"id\":2","\"id\":2,\"id\":3"),1);no(q(2,"voices","").replace(NAV,NAV.replace('a','f')),1);no(q(2,"voices","")+" ",1);no(q(9007199254740992L,"voices",""),1);
  no(q(2,"speak",pair(b(new String(new char[4001]).replace('\0','a')),"")),1);no(q(2,"cancel",""),1);
  System.out.println("PASS speech wire 4 positive / 14 negative (not Android or TTS)");
 }
}
