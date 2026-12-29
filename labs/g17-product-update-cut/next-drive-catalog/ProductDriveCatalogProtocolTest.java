package org.brick.bookhaven.r13;
public class ProductDriveCatalogProtocolTest {
 static final String NAV="12345678-1234-abcd-1234-123456789abc";
 static String q(long n,String o,String a){return "{\"nav\":\""+NAV+"\",\"id\":"+n+",\"op\":\""+o+"\",\"args\":["+a+"]}";}
 static String pair(String a,String b){return "\""+a+"\",\""+b+"\"";}
 static void ck(String s,long prior,boolean valid){if((ProductDriveCatalogProtocol.parse(s,NAV,prior)!=null)!=valid)throw new AssertionError("protocol");}
 public static void main(String[] a){ck(q(1,"connect",""),0,true);ck(q(2,"page",pair("","")),1,true);ck(q(3,"page",pair("folder_1","cursor-1")),2,true);ck(q(4,"disconnect",""),3,true);ck(q(5,"cancelCatalog",""),4,true);
  ck(q(2,"connect","\"secret\""),1,false);ck(q(2,"page",""),1,false);ck(q(2,"page",pair("https://invalid.example","")),1,false);ck(q(2,"page",pair("../folder","")),1,false);ck(q(2,"page",pair("x","a?b")),1,false);ck(q(2,"page",pair(new String(new char[513]).replace('\0','a'),"")),1,false);ck(q(2,"page",pair("",new String(new char[4097]).replace('\0','a'))),1,false);ck(q(2,"disconnect",pair("","")),1,false);ck(q(2,"page",pair("","")),2,false);ck(q(2,"page",pair("","")).replace(NAV,NAV.replace('a','f')),1,false);ck(q(2,"page",pair("","")).replace("\"id\":2","\"id\":2,\"id\":3"),1,false);ck(q(2,"page",pair("",""))+" ",1,false);ck(q(9007199254740992L,"page",pair("","")),1,false);ck(q(2,"importBook",pair("x","")),1,false);ck(q(2,"page","null,null"),1,false);System.out.println("PASS Drive catalog wire 5 positive / 15 negative; membership/auth not a parser guarantee");}
}
