package org.brick.bookhaven.r13;
public final class ProductUpdateProtocolTest {
  static final String NAV="12345678-1234-abcd-1234-123456789abc";
  static String req(String op,String args){return "{\"nav\":\""+NAV+"\",\"id\":1,\"op\":\""+op+"\",\"args\":["+args+"]}";}
  static void valid(String op,String args){if(ProductUpdateProtocol.parse(req(op,args),NAV,0)==null)throw new AssertionError(op);}
  static void deny(String payload){if(ProductUpdateProtocol.parse(payload,NAV,0)!=null)throw new AssertionError("accepted invalid");}
  public static void main(String[] a){
    for(String op:new String[]{"status","link","download","cancel","install"})valid(op,"");
    valid("check","true");valid("check","false");
    deny(req("check",""));deny(req("check","1"));deny(req("status","true"));deny(req("unknown",""));
    deny(req("status","")+" ");deny(req("status","").replace("\"id\":1","\"id\":1,\"id\":2"));
    deny(req("status","").replace("\"id\":1","\"id\":9007199254740992"));
    deny(req("status","").replace("\"id\":1","\"id\":0"));
    deny(req("status","").replace("\"id\":1","\"id\":1.0"));
    deny(req("status","").replace(NAV,"deadbeef-dead-beef-dead-beefdeadbeef"));
    if(ProductUpdateProtocol.parse(req("status",""),NAV,1)!=null)throw new AssertionError("replay");
    deny(req("status","").replace("\"args\":[]","\"args\":{},\"extra\":[]"));
    System.out.println("PASS product updater canonical contract (7 positive, 12 negatives; no WebView)");
  }
}
