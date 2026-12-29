package org.brick.bookhaven.r13;

import java.io.IOException;
import java.util.HashSet;
import java.util.Set;

/** Strict RFC JSON lexical admission before Android's permissive JSONObject parser. */
final class ProductStrictJson {
    private final String raw;
    private int at;
    private ProductStrictJson(String value){raw=value;}
    static void check(String value)throws IOException{
        if(value==null||value.length()>32768)throw new IOException("JSON bound");
        ProductStrictJson parser=new ProductStrictJson(value);parser.space();parser.value(0);parser.space();
        if(parser.at!=value.length())throw new IOException("Trailing JSON");
    }
    private char peek(){return at<raw.length()?raw.charAt(at):'\0';}
    private void space(){while(at<raw.length()&&" \r\n\t".indexOf(peek())>=0)at++;}
    private boolean take(char c){space();if(peek()!=c)return false;at++;return true;}
    private void want(char c)throws IOException{if(!take(c))throw new IOException("JSON delimiter");}
    private void value(int depth)throws IOException{
        if(depth>12)throw new IOException("JSON depth");space();
        switch(peek()){
            case '{':object(depth+1);return;
            case '[':array(depth+1);return;
            case '"':string();return;
            case 't':literal("true");return;
            case 'f':literal("false");return;
            case 'n':literal("null");return;
            default:number();
        }
    }
    private void object(int depth)throws IOException{
        want('{');Set<String> names=new HashSet<>();if(take('}'))return;
        do{String name=string();if(names.size()>=64||!names.add(name))throw new IOException("Duplicate or excessive JSON key");want(':');value(depth);}while(take(','));
        want('}');
    }
    private void array(int depth)throws IOException{
        want('[');int n=0;if(take(']'))return;
        do{if(++n>128)throw new IOException("JSON array bound");value(depth);}while(take(','));
        want(']');
    }
    private String string()throws IOException{
        want('"');StringBuilder out=new StringBuilder();
        while(at<raw.length()){
            char c=raw.charAt(at++);if(c=='"'){validateUnicode(out);return out.toString();}
            if(c<32)throw new IOException("JSON control");
            if(c=='\\')c=escape();
            out.append(c);
        }
        throw new IOException("Unterminated JSON string");
    }
    private static void validateUnicode(CharSequence s)throws IOException{
        for(int i=0;i<s.length();i++){char c=s.charAt(i);
            if(Character.isHighSurrogate(c)){if(++i>=s.length()||!Character.isLowSurrogate(s.charAt(i)))throw new IOException("JSON surrogate");}
            else if(Character.isLowSurrogate(c))throw new IOException("JSON surrogate");
        }
    }
    private char escape()throws IOException{
        if(at>=raw.length())throw new IOException("JSON escape");
        char c=raw.charAt(at++);
        switch(c){
            case '"':case '\\':case '/':return c;case 'b':return '\b';case 'f':return '\f';case 'n':return '\n';case 'r':return '\r';case 't':return '\t';
            case 'u':return unicode();
            default:throw new IOException("JSON escape");
        }
    }
    private char unicode()throws IOException{
        int code=0;for(int i=0;i<4;i++){
            if(at>=raw.length())throw new IOException("JSON unicode");char c=raw.charAt(at++);
            int d=c>='0'&&c<='9'?c-'0':c>='a'&&c<='f'?c-'a'+10:c>='A'&&c<='F'?c-'A'+10:-1;
            if(d<0)throw new IOException("JSON unicode");code=code*16+d;
        }return (char)code;
    }
    private void literal(String value)throws IOException{
        if(!raw.startsWith(value,at))throw new IOException("JSON literal");at+=value.length();
    }
    private static boolean digit(char c){return c>='0'&&c<='9';}
    private void digits()throws IOException{
        int start=at;while(digit(peek()))at++;if(at==start)throw new IOException("JSON number");
    }
    private void number()throws IOException{
        int start=at;if(peek()=='-')at++;
        if(peek()=='0')at++;else digits();
        if(peek()=='.'){at++;digits();}
        if(peek()=='e'||peek()=='E'){at++;if(peek()=='+'||peek()=='-')at++;digits();}
        try{if(!Double.isFinite(Double.parseDouble(raw.substring(start,at))))throw new IOException("Nonfinite JSON number");}
        catch(NumberFormatException invalid){throw new IOException("JSON number",invalid);}
    }
}
