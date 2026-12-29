package org.brick.bookhaven.r13;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
/** Catalog/auth command wire only: native password dialog, never JavaScript credentials.
 * Opaque folder/cursor shape must also pass native generation/membership checks. */
final class ProductDriveCatalogProtocol {
 private static final Pattern REQUEST=Pattern.compile("\\{\"nav\":\"([0-9a-f-]{36})\",\"id\":([1-9][0-9]{0,15}),\"op\":\"(connect|page|disconnect|cancelCatalog)\",\"args\":\\[(?:\"([A-Za-z0-9_-]{0,512})\",\"([A-Za-z0-9_-]{0,4096})\")?\\]\\}");
 static final class Request {final long id;final String op,folder,cursor;Request(long n,String o,String f,String c){id=n;op=o;folder=f;cursor=c;}}
 static Request parse(String raw,String nav,long prior){if(raw==null||raw.length()>4800||nav==null)return null;Matcher m=REQUEST.matcher(raw);if(!m.matches()||!nav.equals(m.group(1)))return null;long n=Long.parseLong(m.group(2));String op=m.group(3),folder=m.group(4),cursor=m.group(5);if(n<=prior||n>9007199254740991L||("page".equals(op)!=(folder!=null)))return null;return new Request(n,op,folder,cursor);}
}
