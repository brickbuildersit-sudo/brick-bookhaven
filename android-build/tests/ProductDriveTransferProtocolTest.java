package org.brick.bookhaven.r13;
final class ProductDriveTransferProtocolTest {
 static final String NAV="00000000-0000-0000-0000-000000000000";
 static String req(long id,String op,String args){return "{\"nav\":\""+NAV+"\",\"id\":"+id+",\"op\":\""+op+"\",\"args\":"+args+"}";}
 static void pass(String raw,String nav,long prior){if(ProductDriveTransferProtocol.parse(raw,nav,prior)==null)throw new AssertionError("unexpected denial");}
 static void deny(String raw,String nav,long prior){if(ProductDriveTransferProtocol.parse(raw,nav,prior)!=null)throw new AssertionError("unexpected admission");}
 public static void main(String[]a){
 pass(req(1,"constraints","[]"),NAV,0);pass(req(2,"start","[\"book-1\",\"cbz\",\"2026-12-29T12:34:56.000Z\",123,true,false]"),NAV,1);pass(req(3,"start","[\"book-1\",\"pdf\",\"legacy-v1\",0,false,true]"),NAV,2);pass(req(4,"cancel","[2147483647]"),NAV,3);
 deny(req(1,"constraints","[]"),NAV,1);deny(req(1,"constraints","[]"),"other",0);deny(req(5,"start","[\"book-1\",\"pdf\",\"v1\",1,true,true]"),NAV,4);deny(req(5,"start","[\"book-1\",\"pdf\",\"v1\",0,false,false]"),NAV,4);deny(req(5,"start","[\"book-1\",\"cbz\",\"legacy-v1\",0,false,false]"),NAV,4);deny(req(5,"start","[\"book-1\",\"pdf\",\"v1\",125829121,false,false]"),NAV,4);deny(req(5,"start","[\"../book\",\"pdf\",\"v1\",1,false,false]"),NAV,4);deny(req(5,"start","[\"book-1\",\"jpeg\",\"v1\",1,false,false]"),NAV,4);deny(req(5,"cancel","[-1]"),NAV,4);deny(req(5,"cancel","[2147483648]"),NAV,4);deny(req(5,"cancel","[1,2]"),NAV,4);deny(req(5,"constraints","[]").replace("\"id\":5","\"id\":5,\"id\":6"),NAV,4);deny(req(9007199254740992L,"constraints","[]"),NAV,4);deny(req(5,"unknown","[]"),NAV,4);deny("x".repeat(801),NAV,4);
 System.out.println("PASS 4 positive, 15 negative transfer protocol cases");
 }
}
