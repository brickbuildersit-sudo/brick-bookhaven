package org.brick.bookhaven.r13;
import java.util.regex.Pattern;
import java.util.regex.Matcher;
/** Fixed command grammar; handle is never a URL. One outstanding sequential window only. */
final class ProductDriveWindowProtocol {
 static final int MAX_WINDOW=512*1024;static final long MAX_TRANSFER=120L*1024*1024;
 private static final Pattern R=Pattern.compile("\\{\"nav\":\"([0-9a-f-]{36})\",\"id\":([1-9][0-9]{0,15}),\"op\":\"(open|read|cancel|close)\",\"handle\":\"([a-f0-9]{32})\",\"generation\":(0|[1-9][0-9]{0,9}),\"offset\":(0|[1-9][0-9]{0,8}),\"length\":(0|[1-9][0-9]{0,5})\\}");
 static final class Request {final long id,offset;final int generation,length;final String op,handle;Request(long i,String o,String h,int g,long at,int len){id=i;op=o;handle=h;generation=g;offset=at;length=len;}}
 static Request parse(String raw,String nav,long prior){if(raw==null||raw.length()>220||nav==null)return null;Matcher m=R.matcher(raw);if(!m.matches()||!nav.equals(m.group(1)))return null;long id=Long.parseLong(m.group(2)),gen=Long.parseLong(m.group(5)),at=Long.parseLong(m.group(6));int len=Integer.parseInt(m.group(7));String op=m.group(3);if(id<=prior||id>9007199254740991L||gen>Integer.MAX_VALUE||at>MAX_TRANSFER||len>MAX_WINDOW||("read".equals(op)?len<1:at!=0||len!=0))return null;return new Request(id,op,m.group(4),(int)gen,at,len);}
}
