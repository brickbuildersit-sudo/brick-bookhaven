package lab.bookhaven.transcript;

import java.io.*;
import java.nio.charset.*;
import java.security.*;
import java.util.*;

/** Strict streaming validation of exact product classifier JSON.
 * No whole logical page or heading array in memory. Canonical property order is
 * the observed JSON.stringify(classifySourcePage) profile, not generic JSON.
 * Raw bytes remain in independently sealed chunk storage.
 */
public final class StreamingPageValidator {
    public static final int MAX_PDF_PAGES=1200, MAX_NATIVE_CHARS=100000, MAX_WORDS=60000, MAX_ANNOTATIONS=100, MAX_ANNOTATION_CHARS=4000;
    private final Reader reader;private int look=-2;
    private int maxRetained,blocks,annotations,length,bodyChars,headingCount;
    private String activeChapter;private boolean narrable;
    private static final Set<String> KINDS=new HashSet<>(Arrays.asList("heading","paragraph","note","annotation","page-number","running-header","running-footer"));
    private final MessageDigest headings,chapters;
    private final Map<String,Integer> requiredOffsets;
    public static final class Result {
        public final int page,regions,blocks,annotations,length,maxRetainedChars;
        public final String extraction,language;
        public final Integer confidence;
        public final boolean narrable;
        Result(int page,int regions,int blocks,int annotations,int length,int maxRetainedChars,String extraction,String language,Integer confidence,boolean narrable){
            this.page=page;this.regions=regions;this.blocks=blocks;this.annotations=annotations;this.length=length;this.maxRetainedChars=maxRetainedChars;this.extraction=extraction;this.language=language;this.confidence=confidence;this.narrable=narrable;
        }
    }
    private StreamingPageValidator(InputStream bytes,Map<String,Integer> offsets)throws IOException{
        require(offsets!=null&&offsets.size()<=131,"Historical offset bound");
        requiredOffsets=new HashMap<>(offsets);
        for(Integer offset:requiredOffsets.values())require(offset!=null&&offset>=0&&offset<=1000000,"Historical offset");
        CharsetDecoder utf8=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT);
        reader=new BufferedReader(new InputStreamReader(bytes,utf8),8192);
        try{headings=MessageDigest.getInstance("SHA-256");chapters=MessageDigest.getInstance("SHA-256");}catch(NoSuchAlgorithmException e){throw new IOException(e);}
    }
    private static void require(boolean b,String why)throws IOException{if(!b)throw new IOException(why);}
    private int peek()throws IOException{if(look==-2)look=reader.read();return look;}
    private int read()throws IOException{int c=peek();look=-2;return c;}
    private void space()throws IOException{while(peek()==' '||peek()=='\t'||peek()=='\r'||peek()=='\n')read();}
    private boolean take(int c)throws IOException{space();if(peek()!=c)return false;read();return true;}
    private void want(int c)throws IOException{require(take(c),"JSON delimiter");}
    private void literal(String word)throws IOException{space();for(int i=0;i<word.length();i++)require(read()==word.charAt(i),"JSON literal");}
    private char unicode()throws IOException{
        int n=0;for(int i=0;i<4;i++){int c=read(),d=c>='0'&&c<='9'?c-'0':c>='a'&&c<='f'?c-'a'+10:c>='A'&&c<='F'?c-'A'+10:-1;require(d>=0,"JSON unicode");n=(n<<4)|d;}return (char)n;
    }
    private int escaped()throws IOException{
        switch(read()){
            case '"':return '"';case '\\':return '\\';case '/':return '/';case 'b':return '\b';case 'f':return '\f';case 'n':return '\n';case 'r':return '\r';case 't':return '\t';case 'u':return unicode();default:throw new IOException("JSON escape");
        }
    }
    /** null StringBuilder = validate and discard sourceRef without allocation. */
    private String string(int max,boolean retain)throws IOException{
        want('"');StringBuilder out=retain?new StringBuilder():null;int count=0;boolean high=false;
        while(true){int c=read();require(c>=0,"JSON unterminated string");if(c=='"'){require(!high,"JSON surrogate");break;}
            require(c>=32,"JSON control");if(c=='\\')c=escaped();char ch=(char)c;
            if(high){require(Character.isLowSurrogate(ch),"JSON surrogate");high=false;}else if(Character.isHighSurrogate(ch))high=true;else require(!Character.isLowSurrogate(ch),"JSON surrogate");
            if(out!=null){require(++count<=max,"Logical token bound");out.append(ch);}
        }
        if(out==null)return null;maxRetained=Math.max(maxRetained,count);return out.toString();
    }
    private String text(int max)throws IOException{return string(max,true);}
    private String nullable(int max)throws IOException{space();if(peek()=='n'){literal("null");return null;}return text(max);}
    private void sourceRef()throws IOException{space();if(peek()=='n')literal("null");else string(0,false);}
    private int number()throws IOException{
        space();int c=peek();require(c>='0'&&c<='9',"Noncanonical integer");
        long n=0;if(c=='0'){read();require(peek()<'0'||peek()>'9',"Leading zero");return 0;}
        while(peek()>='0'&&peek()<='9'){n=n*10+read()-'0';require(n<=Integer.MAX_VALUE,"Integer range");}
        return (int)n;
    }
    private Integer nullableNumber()throws IOException{space();if(peek()=='n'){literal("null");return null;}return number();}
    private void field(String name)throws IOException{require(name.equals(text(32)),"Duplicate, unknown or reordered field: "+name);want(':');}
    private void next(String name)throws IOException{want(',');field(name);}
    private void hashPair(MessageDigest hash,String id,String title)throws IOException{
        for(String s:Arrays.asList(id,title)){byte[] data=s.getBytes(StandardCharsets.UTF_8);hash.update(new byte[]{(byte)(data.length>>>24),(byte)(data.length>>>16),(byte)(data.length>>>8),(byte)data.length});hash.update(data);}
    }
    private static boolean nonblank(String s){
        for(int i=0;i<s.length();){int c=s.codePointAt(i);if(!Character.isWhitespace(c)&&!Character.isSpaceChar(c)&&c!=0xfeff)return true;i+=Character.charCount(c);}return false;
    }
    private int bodyBound(String extraction,int regions){return "native".equals(extraction)?MAX_NATIVE_CHARS+MAX_WORDS:(regions+1)*(MAX_NATIVE_CHARS+MAX_WORDS)+5*regions;}
    private static final class PageHeader {
        final String language,extraction;final Integer confidence;final int regions;
        PageHeader(String language,String extraction,Integer confidence,int regions){
            this.language=language;this.extraction=extraction;this.confidence=confidence;this.regions=regions;
        }
    }
    private PageHeader parseHeader(int originalPage)throws IOException{
        require(originalPage>=1&&originalPage<=MAX_PDF_PAGES,"Physical PDF page bound");
        want('{');field("version");require(number()==1,"Version");
        next("format");require("pdf".equals(text(3)),"Format");
        next("sourcePage");require(number()==originalPage,"Physical page mismatch");
        next("language");String language=text(35);require(language.isEmpty()||language.matches("(?i)[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}"),"Language");
        next("extraction");String extraction=text(6);require(Arrays.asList("native","ocr","empty").contains(extraction),"Extraction");
        next("ocrConfidence");Integer confidence=nullableNumber();require(confidence==null||confidence<=100,"Confidence");
        next("ocrRegions");int regions=number();require(regions<=2&&("native".equals(extraction)?confidence==null&&regions==0:"ocr".equals(extraction)?regions>=1:confidence==null),"Region profile");
        return new PageHeader(language,extraction,confidence,regions);
    }
    private void acceptBody(String kind,String value,int bodyBound)throws IOException{
        if("annotation".equals(kind)){require(++annotations<=MAX_ANNOTATIONS,"Annotation count");}
        else{bodyChars=Math.addExact(bodyChars,value.length());require(bodyChars<=bodyBound,"Derived body bound");}
    }
    private void parseBlock(int originalPage,int bodyBound,int blockBound)throws IOException{
        require(blocks<blockBound,"Derived block bound");want('{');field("id");String id=text(32);require(id.equals("p"+originalPage+"-b"+blocks),"Block identity");
        next("kind");String kind=text(20);require(KINDS.contains(kind),"Block kind");
        next("text");String value=text("annotation".equals(kind)?MAX_ANNOTATION_CHARS:bodyBound);require(nonblank(value),"Blank block");
        Integer required=requiredOffsets.remove(id);
        require(required==null||required<=value.length()&&!"page-number".equals(kind)&&!"running-header".equals(kind),"Historical offset or visible block");
        acceptBody(kind,value,bodyBound);
        next("sourcePage");require(number()==originalPage,"Block page");
        next("chapter");String chapter=nullable(32);
        if("heading".equals(kind)){activeChapter=id;headingCount++;hashPair(headings,id,value);}
        require(Objects.equals(activeChapter,chapter),"Chapter anchor");
        next("offset");require(number()==length,"UTF16 offset");length=Math.addExact(length,value.length()+2);
        next("sourceRef");sourceRef();want('}');
        narrable|="heading".equals(kind)||"paragraph".equals(kind)||"note".equals(kind);blocks++;
    }
    private void parseBlocks(int originalPage,int bodyBound,int blockBound)throws IOException{
        next("blocks");want('[');
        if(!take(']')){do{parseBlock(originalPage,bodyBound,blockBound);}while(take(','));want(']');}
    }
    private void parseChapters(int bodyBound)throws IOException{
        next("chapters");want('[');int count=0;
        if(!take(']')){
            do{require(++count<=headingCount,"Chapter count");want('{');field("id");String id=text(32);next("title");String title=text(bodyBound);want('}');hashPair(chapters,id,title);}while(take(','));want(']');
        }
        require(count==headingCount&&MessageDigest.isEqual(headings.digest(),chapters.digest()),"Chapter witness mismatch");
    }
    private Result parse(int originalPage)throws IOException{
        PageHeader header=parseHeader(originalPage);
        int bodyBound=bodyBound(header.extraction,header.regions),blockBound=("native".equals(header.extraction)?1:header.regions+1)*MAX_WORDS+header.regions+MAX_ANNOTATIONS;
        parseBlocks(originalPage,bodyBound,blockBound);parseChapters(bodyBound);
        next("length");require(number()==length,"Logical page length");want('}');space();require(peek()==-1,"Trailing JSON");
        require(requiredOffsets.isEmpty(),"Historical block absent");
        return new Result(originalPage,header.regions,blocks,annotations,length,maxRetained,header.extraction,header.language,header.confidence,narrable);
    }
    public static Result validate(InputStream input,int physicalPage)throws IOException{
        return validate(input,physicalPage,Collections.emptyMap());
    }
    public static Result validate(InputStream input,int physicalPage,Map<String,Integer> offsets)throws IOException{
        require(input!=null,"Page stream required");return new StreamingPageValidator(input,offsets).parse(physicalPage);
    }
}
