package org.brick.bookhaven.r13;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Narrow canonical wire grammar; strictly ordered ASCII JSON rejects duplicate
 * attributes, coercions, trailing data and unknown commands without JSON parser
 * allocation. The nav is minted by the owning native document, not the page. */
final class ProductUpdateProtocol {
    private static final long MAX_ID=9007199254740991L;
    private static final Pattern REQUEST=Pattern.compile("\\{\"nav\":\"([0-9a-f-]{36})\",\"id\":([1-9][0-9]{0,15}),\"op\":\"(status|check|link|download|cancel|install)\",\"args\":\\[(true|false)?\\]\\}");
    private ProductUpdateProtocol(){}
    static final class Request {
        final long id;
        final String op;
        final boolean manual;
        Request(long id,String op,boolean manual){this.id=id;this.op=op;this.manual=manual;}
    }
    static Request parse(String raw,String nav,long lastId){
        if(raw==null||raw.length()>160||nav==null)return null;
        Matcher m=REQUEST.matcher(raw);
        if(!m.matches()||!nav.equals(m.group(1)))return null;
        long id=Long.parseLong(m.group(2));String op=m.group(3),arg=m.group(4);
        if(id<=lastId||id>MAX_ID||("check".equals(op)!=(arg!=null)))return null;
        return new Request(id,op,"true".equals(arg));
    }
}
