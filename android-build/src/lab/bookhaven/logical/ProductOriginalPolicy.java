package lab.bookhaven.logical;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;
import java.io.*;
import java.nio.charset.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.Callable;
import java.util.function.BooleanSupplier;
import org.xmlpull.v1.*;

/** Product original media admission: reuse proven ZIP central/local/CRC/deflate validation,
 * actual native PDF parser and bounded bitmap decode. No extension-only acceptance. */
public final class ProductOriginalPolicy {
    private static final int IMAGE_CAP=22*1024*1024,XML_CAP=4*1024*1024;
    private static final long COMIC_CAP=400L*1024*1024,EPUB_TEXT_CAP=16L*1024*1024;
    private static void need(boolean b,String reason)throws IOException{if(!b)throw new IOException(reason);}
    private static void check(BooleanSupplier cancelled)throws IOException{need(!cancelled.getAsBoolean(),"Original admission cancelled");}
    public static int validate(Path path,String kind,BooleanSupplier cancelled)throws IOException{
        check(cancelled);long size=Files.size(path);need(size>0&&size<=ProfileLimits.maxBytes(kind),"Original size");
        switch(kind){
            case "pdf":return pdf(path);
            case "txt":return text(path,cancelled);
            case "cbz":return zip(path,false,cancelled);
            case "epub":return zip(path,true,cancelled);
            case "cbr":return rarSignature(path); // actual complete CBR pack worker required before logical commit
            default:throw new IOException("Original type");
        }
    }
    private static int pdf(Path path)throws IOException{
        try(ParcelFileDescriptor fd=ParcelFileDescriptor.open(path.toFile(),ParcelFileDescriptor.MODE_READ_ONLY);PdfRenderer renderer=new PdfRenderer(fd)){
            int pages=renderer.getPageCount();need(pages>=1&&pages<=1200,"PDF page bound");return pages;
        }catch(RuntimeException x){throw new IOException("PDF source invalid/protected",x);}
    }
    private static String strictDecode(byte[] data,Charset charset)throws CharacterCodingException{
        return charset.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(java.nio.ByteBuffer.wrap(data)).toString();
    }
    private static Charset bomCharset(byte[] bytes){
        if(bytes.length>=2&&(bytes[0]&255)==255&&(bytes[1]&255)==254)return StandardCharsets.UTF_16LE;
        if(bytes.length>=2&&(bytes[0]&255)==254&&(bytes[1]&255)==255)return StandardCharsets.UTF_16BE;
        return StandardCharsets.UTF_8;
    }
    private static String decodeText(byte[] bytes){
        try{return strictDecode(bytes,bomCharset(bytes));}catch(CharacterCodingException invalid){return new String(bytes,Charset.forName("windows-1252"));}
    }
    private static void validateText(String source)throws IOException{
        String sample=source.substring(0,Math.min(source.length(),4096));int controls=0;
        for(int i=0;i<sample.length();i++){char c=sample.charAt(i);need(c!=0,"Text binary NUL");if(c<=8||c==11||c==12||c>=14&&c<=31||c==127)controls++;}
        need(controls<=Math.max(4,sample.length()*.025),"Text binary controls");
        String normalized=source.replaceFirst("^\uFEFF","").replaceAll("\r\n?","\n").replaceAll("[\t\u00A0\u200B]+"," ").replaceAll(" +\n","\n").replaceAll("\n +","\n").replaceAll("\n{3,}","\n\n").trim();
        need(!normalized.isEmpty()&&normalized.length()<=900000,"Text bound");
    }
    private static int text(Path path,BooleanSupplier cancelled)throws IOException{
        check(cancelled);byte[] raw=Files.readAllBytes(path);need(raw.length<=1_000_000,"Text source cap");validateText(decodeText(raw));check(cancelled);return 1200;
    }
    private static int rarSignature(Path path)throws IOException{
        byte[] bytes=new byte[8];try(InputStream in=Files.newInputStream(path)){int n=in.read(bytes);need(n>=7,"RAR signature");}
        byte[] prefix={82,97,114,33,26,7};need(Arrays.equals(Arrays.copyOf(bytes,6),prefix)&&(bytes[6]==0||bytes[6]==1&&bytes[7]==0),"RAR signature");
        return 0; // no page claim before verified existing native worker
    }
    public static final class EpubCover {
        public final String path,mime,sha;public final byte[] bytes;
        private EpubCover(String path,String mime,byte[] bytes)throws IOException{this.path=path;this.mime=mime;this.bytes=bytes;sha=CatalogTranscriptStore.digest(bytes);}
    }
    /** Internal native receipt consumer: exact existing ZIP/CRC and package checks. */
    public static EpubCover embeddedEpubCover(Path path,BooleanSupplier cancelled)throws IOException{
        check(cancelled);long size=Files.size(path);need(size>0&&size<=ProfileLimits.maxBytes("epub"),"EPUB size");
        try(RandomAccessFile file=new RandomAccessFile(path.toFile(),"r")){
            ZipWitness visitor=visitZip(file,true,cancelled,true);visitor.finish();EpubCover cover=visitor.cover();check(cancelled);return cover;
        }
    }
    private static int zip(Path path,boolean epub,BooleanSupplier cancelled)throws IOException{
        try(RandomAccessFile file=new RandomAccessFile(path.toFile(),"r")){return visitZip(file,epub,cancelled,false).finish();}
    }
    private static ZipWitness visitZip(RandomAccessFile file,boolean epub,BooleanSupplier cancelled,boolean cover)throws IOException{
            CbzPngAdmission.Source source=new CbzPngAdmission.Source(){
                public long size(){try{return file.length();}catch(IOException x){return -1;}}
                public byte[] read(long offset,int count)throws IOException{file.seek(offset);byte[] b=new byte[count];file.readFully(b);return b;}
            };
            CbzPngAdmission parser=new CbzPngAdmission(source,(raw,d,c)->d,()->check(cancelled),true,epub?2000:1600);
            ZipWitness visitor=new ZipWitness(epub,cancelled,cover);parser.visit(visitor::accept);
            return visitor;
    }
    private static final class ZipWitness {
        final boolean epub;final BooleanSupplier cancelled;
        final Set<String> names=new HashSet<>();final Map<String,byte[]> xml=new HashMap<>();
        final boolean captureCover;final Map<String,Callable<byte[]>> coverCandidates=new HashMap<>();
        int pages;long total,text;boolean mime;
        ZipWitness(boolean epub,BooleanSupplier cancelled,boolean captureCover){this.epub=epub;this.cancelled=cancelled;this.captureCover=captureCover;}
        private boolean image(String name){String lower=name.toLowerCase(Locale.ROOT);return lower.endsWith(".png")||lower.endsWith(".jpg")||lower.endsWith(".jpeg")||lower.endsWith(".webp");}
        private boolean visible(String name){for(String part:name.split("/"))if(part.startsWith(".")||part.equals("__MACOSX"))return false;return true;}
        private boolean markup(String name){String lower=name.toLowerCase(Locale.ROOT);return lower.endsWith(".xml")||lower.endsWith(".opf")||lower.endsWith(".xhtml")||lower.endsWith(".html")||lower.endsWith(".htm")||lower.endsWith(".ncx");}
        void accept(String name,long expanded,Callable<byte[]> load)throws Exception{
            check(cancelled);need(names.add(name),"ZIP duplicate");
            if(name.endsWith("/")){need(expanded==0,"ZIP directory payload");return;}
            need(expanded>=0&&expanded<=IMAGE_CAP&&total<=COMIC_CAP-expanded,"ZIP expanded bound");total+=expanded;
            if(epub){if(captureCover&&expanded>0&&expanded<=5*1024*1024)coverCandidates.put(name,load);epubEntry(name,expanded,load);return;}
            if(image(name)&&visible(name)){need(expanded>0&&++pages<=1000,"Comic page bound");decode(load.call());}
            else if(expanded>0)load.call(); // CRC on ignored nonempty members as well
        }
        private void epubEntry(String name,long expanded,Callable<byte[]> load)throws Exception{
            String lower=name.toLowerCase(Locale.ROOT);
            need(!lower.equals("meta-inf/encryption.xml")&&!lower.equals("meta-inf/rights.xml"),"EPUB protected");
            if(expanded==0)return;
            if(name.equals("mimetype")){mime=Arrays.equals(load.call(),"application/epub+zip".getBytes(StandardCharsets.US_ASCII));return;}
            if(markup(name)){need(expanded<=XML_CAP&&text<=EPUB_TEXT_CAP-expanded,"EPUB markup bound");text+=expanded;byte[] bytes=load.call();secureXml(bytes);xml.put(name,bytes);}
            else if(image(name))decode(load.call());
            else load.call();
        }
        int finish()throws IOException{
            if(!epub){need(pages>0,"Comic has no pages");return pages;}
            need(mime&&xml.containsKey("META-INF/container.xml"),"EPUB package missing");
            String path=containerPath(xml.get("META-INF/container.xml"));need(names.contains(path)&&xml.containsKey(path),"EPUB rootfile missing");
            return validatePackage(xml.get(path),path,names,xml); // exact semantic reflow on product reader
        }
        EpubCover cover()throws IOException{
            String root=containerPath(xml.get("META-INF/container.xml"));
            PackageEntry item=packageModel(xml.get(root)).cover.selected();
            if(item==null)return null;
            need(Arrays.asList("image/jpeg","image/png","image/webp").contains(item.type),"EPUB cover MIME");
            String path=resolveCover(root,item.href);Callable<byte[]> loader=coverCandidates.get(path);need(loader!=null,"EPUB cover unavailable/bound");
            try{
                check(cancelled);byte[] bytes=loader.call();verifyCoverMime(bytes,item.type);check(cancelled);
                return new EpubCover(path,item.type,bytes);
            }catch(IOException failure){throw failure;}catch(Exception failure){throw new IOException("EPUB cover payload",failure);}
        }
    }
    private static void decode(byte[] image)throws IOException{
        BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(image,0,image.length,opts);
        int w=opts.outWidth,h=opts.outHeight;need(w>0&&h>0&&(long)w*h<=40_000_000&&Arrays.asList("image/png","image/jpeg","image/webp").contains(opts.outMimeType),"Image bounds/type");
        int sample=1;while(((w+(long)sample-1)/sample)*((h+(long)sample-1)/sample)>4_194_304L)sample*=2;
        opts.inJustDecodeBounds=false;opts.inSampleSize=sample;Bitmap bitmap=BitmapFactory.decodeByteArray(image,0,image.length,opts);
        need(bitmap!=null,"Image decode");try{need((long)bitmap.getWidth()*bitmap.getHeight()<=4_194_304L,"Image sample bound");}finally{bitmap.recycle();}
    }
    private static final Map<String,String> XHTML_ENTITIES=localEntities();
    private static Map<String,String> localEntities(){
        String[] names={"nbsp","shy","ndash","mdash","hellip","ldquo","rdquo","lsquo","rsquo","laquo","raquo","copy","reg","trade","bull","middot","aacute","eacute","iacute","oacute","uacute","ntilde","uuml","Aacute","Eacute","Iacute","Oacute","Uacute","Ntilde","Uuml","iexcl","iquest"};
        int[] values={160,173,8211,8212,8230,8220,8221,8216,8217,171,187,169,174,8482,8226,183,225,233,237,243,250,241,252,193,201,205,211,218,209,220,161,191};
        Map<String,String> result=new HashMap<>();for(int i=0;i<names.length;i++)result.put(names[i],String.valueOf(values[i]));return Collections.unmodifiableMap(result);
    }
    /** Same prior product XML sanitization: no external DTD fetch, no entity declarations
     * or internal subsets. Expand only the audited local XHTML names numerically. */
    private static String safeXml(byte[] bytes)throws IOException{
        String source=strictDecode(bytes,bomCharset(bytes)).replaceFirst("^\uFEFF","");
        need(!java.util.regex.Pattern.compile("<!ENTITY\\b|<!DOCTYPE[^>]*\\[",java.util.regex.Pattern.CASE_INSENSITIVE).matcher(source).find(),"EPUB XML declaration");
        source=source.replaceAll("(?i)<!DOCTYPE[^>]*>","");
        java.util.regex.Matcher m=java.util.regex.Pattern.compile("&([A-Za-z][A-Za-z0-9]+);").matcher(source);StringBuffer out=new StringBuffer();
        while(m.find()){String value=XHTML_ENTITIES.get(m.group(1));m.appendReplacement(out,java.util.regex.Matcher.quoteReplacement(value==null?m.group():"&#"+value+";"));}
        m.appendTail(out);return out.toString();
    }
    private static XmlPullParser parser(byte[] bytes)throws IOException{return xmlParser(safeXml(bytes));}
    private static XmlPullParser xmlParser(String source)throws IOException{
        try{XmlPullParser p=XmlPullParserFactory.newInstance().newPullParser();p.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES,true);p.setFeature(XmlPullParser.FEATURE_PROCESS_DOCDECL,false);p.setInput(new StringReader(source));return p;}catch(XmlPullParserException e){throw new IOException("EPUB XML",e);}
    }
    /** Optional metadata only; exact worker bytes are checked before parsing.
     * Malformed/unsafe ComicInfo is ignored as in R50.5, not an archive failure. */
    public static Map<String,String> comicInfo(byte[] bytes,String expectedSha)throws IOException{
        need(bytes!=null&&bytes.length>0&&bytes.length<=65536&&CatalogTranscriptStore.digest(bytes).equals(expectedSha),"ComicInfo worker receipt");
        try{
            String xml=strictDecode(bytes,StandardCharsets.UTF_8).replaceFirst("^\uFEFF","");
            need(!java.util.regex.Pattern.compile("<!ENTITY|<!DOCTYPE",java.util.regex.Pattern.CASE_INSENSITIVE).matcher(xml).find(),"ComicInfo XML declaration");
            return parseComicInfo(xmlParser(xml));
        }catch(IOException|XmlPullParserException invalid){return Collections.emptyMap();}
    }
    private static final class ComicField{
        final int depth;final StringBuilder text=new StringBuilder();
        ComicField(int depth){this.depth=depth;}
    }
    private static final class ComicInfoFields{
        final Map<String,String> fields=new LinkedHashMap<>();final Map<String,ComicField> active=new LinkedHashMap<>();final Set<String> seen=new HashSet<>();
        boolean root;
        void start(XmlPullParser p)throws IOException{
            if(p.getDepth()==1){need(!root&&"ComicInfo".equals(p.getName()),"ComicInfo root");root=true;}
            String tag=p.getName();
            if(!Arrays.asList("Title","Series","Number","Volume","Writer","Manga").contains(tag))return;
            String key=tag.toLowerCase(Locale.ROOT);if(seen.add(key))active.put(key,new ComicField(p.getDepth()));
        }
        void text(String value){if(value!=null)for(ComicField field:active.values())field.text.append(value);}
        void end(int depth){
            Iterator<Map.Entry<String,ComicField>> it=active.entrySet().iterator();
            while(it.hasNext()){Map.Entry<String,ComicField> entry=it.next();if(entry.getValue().depth==depth){String value=comicInfoValue(entry.getValue().text.toString());if(!value.isEmpty())fields.put(entry.getKey(),value);it.remove();}}
        }
    }
    private static String comicInfoValue(String raw){
        String value=raw.replaceAll("[\\p{Cc}\\p{Cf}]"," ").replaceAll("^[\\s\\p{Z}]+|[\\s\\p{Z}]+$","");
        int count=Math.min(140,value.length());if(count<value.length()&&count>0&&Character.isHighSurrogate(value.charAt(count-1)))count--;
        return value.substring(0,count);
    }
    private static Map<String,String> parseComicInfo(XmlPullParser p)throws IOException,XmlPullParserException{
        ComicInfoFields info=new ComicInfoFields();int tokens=0;
        for(int event=p.getEventType();event!=XmlPullParser.END_DOCUMENT;event=p.nextToken()){
            need(++tokens<=200000&&p.getDepth()<=128&&event!=XmlPullParser.DOCDECL&&(event!=XmlPullParser.ENTITY_REF||p.getText()!=null),"ComicInfo XML token/entity");
            if(event==XmlPullParser.START_TAG)info.start(p);
            else if(event==XmlPullParser.END_TAG)info.end(p.getDepth());
            else if(event==XmlPullParser.TEXT||event==XmlPullParser.CDSECT||event==XmlPullParser.ENTITY_REF||event==XmlPullParser.IGNORABLE_WHITESPACE)info.text(p.getText());
        }
        need(info.root&&info.active.isEmpty(),"ComicInfo XML incomplete");return Collections.unmodifiableMap(info.fields);
    }
    private static void secureXml(byte[] bytes)throws IOException{
        XmlPullParser p=parser(bytes);try{
            int seen=0;for(int event=p.getEventType();event!=XmlPullParser.END_DOCUMENT;event=p.nextToken()){
                need(++seen<=200000&&event!=XmlPullParser.DOCDECL&&(event!=XmlPullParser.ENTITY_REF||p.getText()!=null),"EPUB XML token/entity");
            }
        }catch(XmlPullParserException e){throw new IOException("EPUB XML",e);}
    }
    private static String containerPath(byte[] bytes)throws IOException{
        XmlPullParser p=parser(bytes);try{for(int event=p.getEventType();event!=XmlPullParser.END_DOCUMENT;event=p.next())if(event==XmlPullParser.START_TAG&&"rootfile".equals(p.getName())){
            String path=p.getAttributeValue(null,"full-path");need(path!=null&&path.length()<512&&!path.startsWith("/")&&!path.contains("\\")&&!path.contains(":")&&!Arrays.asList(path.split("/")).contains(".."),"EPUB root path");return path;
        }}catch(XmlPullParserException e){throw new IOException("EPUB container",e);}throw new IOException("EPUB rootfile missing");
    }
    private static final class PackageEntry {final String href,type;PackageEntry(String href,String type){this.href=href;this.type=type;}}
    private static final class CoverSelection {
        final Map<String,PackageEntry> items=new HashMap<>();int manifest=-1,metadata=-1;boolean manifestSeen,metadataSeen,legacySeen,fallbackSeen;String legacy,fallbackLegacy;PackageEntry modern;
        void scope(XmlPullParser p,int event){
            if(event==XmlPullParser.START_TAG){
                if(!manifestSeen&&"manifest".equals(p.getName())){manifestSeen=true;manifest=p.getDepth();}
                if(!metadataSeen&&"metadata".equals(p.getName())){metadataSeen=true;metadata=p.getDepth();}
            }else if(event==XmlPullParser.END_TAG){
                if(p.getDepth()==manifest)manifest=-1;if(p.getDepth()==metadata)metadata=-1;
            }
        }
        void item(XmlPullParser p,String id,PackageEntry entry){
            if(manifest<0||p.getDepth()<=manifest)return;
            items.put(id,entry);String properties=p.getAttributeValue(null,"properties");
            if(modern==null&&properties!=null&&Arrays.asList(properties.split("\\s+")).contains("cover-image"))modern=entry;
        }
        void meta(XmlPullParser p){
            if(!"cover".equals(p.getAttributeValue(null,"name")))return;
            if(!fallbackSeen){fallbackSeen=true;fallbackLegacy=p.getAttributeValue(null,"content");}
            if(metadata>=0&&p.getDepth()>metadata&&!legacySeen){legacySeen=true;legacy=p.getAttributeValue(null,"content");}
        }
        PackageEntry selected(){return modern!=null?modern:items.get(metadataSeen?legacy:fallbackLegacy);}
    }
    private static final class PackageModel {final Map<String,PackageEntry> manifest=new HashMap<>();final List<String> spine=new ArrayList<>();final CoverSelection cover=new CoverSelection();boolean fixed;}
    private static PackageModel packageModel(byte[] bytes)throws IOException{
        XmlPullParser parser=parser(bytes);PackageModel model=new PackageModel();
        try{for(int event=parser.getEventType();event!=XmlPullParser.END_DOCUMENT;event=parser.next()){
            model.cover.scope(parser,event);if(event!=XmlPullParser.START_TAG)continue;
            if("item".equals(parser.getName())){String id=parser.getAttributeValue(null,"id"),href=parser.getAttributeValue(null,"href"),type=parser.getAttributeValue(null,"media-type");need(id!=null&&href!=null&&type!=null&&!model.manifest.containsKey(id),"EPUB manifest");PackageEntry item=new PackageEntry(href,type);model.manifest.put(id,item);model.cover.item(parser,id,item);}
            else if("itemref".equals(parser.getName())){String id=parser.getAttributeValue(null,"idref");need(id!=null,"EPUB spine");model.spine.add(id);}
            else if("meta".equals(parser.getName())){model.cover.meta(parser);if("rendition:layout".equals(parser.getAttributeValue(null,"property"))&&"pre-paginated".equals(parser.nextText().trim()))model.fixed=true;}
        }}catch(XmlPullParserException e){throw new IOException("EPUB package",e);}
        return model;
    }
    private static int validatePackage(byte[] bytes,String path,Set<String> names,Map<String,byte[]> xml)throws IOException{
        PackageModel model=packageModel(bytes);need(!model.spine.isEmpty()&&model.spine.size()<=(model.fixed?1000:2000),"EPUB spine");
        for(String id:model.spine){PackageEntry entry=model.manifest.get(id);need(entry!=null,"EPUB missing spine item");String full=resolve(path,entry.href);need(names.contains(full),"EPUB spine path missing");if(model.fixed)verifyFixedPage(entry,full,names,xml);}
        return model.fixed?model.spine.size():1200;
    }
    private static void verifyCoverMime(byte[] bytes,String mime)throws IOException{
        need(bytes.length>0&&bytes.length<=5*1024*1024,"EPUB cover bound");
        BitmapFactory.Options options=new BitmapFactory.Options();options.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(bytes,0,bytes.length,options);
        need(mime.equals(options.outMimeType)&&options.outWidth>0&&options.outHeight>0&&(long)options.outWidth*options.outHeight<=25_000_000,"EPUB cover MIME/dimensions");
    }
    private static String coverHref(String href)throws IOException{
        need(href!=null&&!href.isEmpty()&&!href.matches("(?s).*[:\\\\\\x00-\\x1f].*")&&!href.startsWith("//"),"EPUB cover path");
        String raw=href.split("#",2)[0].split("\\?",2)[0];
        try{String decoded=java.net.URLDecoder.decode(raw.replace("+","%2B"),"UTF-8");
            need(!decoded.isEmpty()&&!decoded.matches("(?s).*[:\\\\\\x00-\\x1f\\ufffd].*")&&!decoded.startsWith("//"),"EPUB cover encoded path");return decoded;
        }catch(IllegalArgumentException failure){throw new IOException("EPUB cover encoded path",failure);}
    }
    private static String resolveCover(String root,String href)throws IOException{
        String decoded=coverHref(href);Deque<String> parts=new ArrayDeque<>();
        int slash=root.lastIndexOf('/');if(!decoded.startsWith("/")&&slash>=0)parts.addAll(Arrays.asList(root.substring(0,slash).split("/")));
        for(String part:decoded.split("/")){if(part.equals("..")){need(!parts.isEmpty(),"EPUB cover traversal");parts.removeLast();}else if(!part.isEmpty()&&!part.equals("."))parts.addLast(part);}
        need(!parts.isEmpty(),"EPUB cover missing path");return String.join("/",parts);
    }
    private static boolean imagePath(String path){return path.toLowerCase(Locale.ROOT).matches(".*\\.(?:jpe?g|png|webp)$");}
    private static void verifyFixedPage(PackageEntry entry,String path,Set<String> names,Map<String,byte[]> xml)throws IOException{
        if(Arrays.asList("image/jpeg","image/png","image/webp").contains(entry.type)&&imagePath(path))return;
        need(Arrays.asList("application/xhtml+xml","text/html").contains(entry.type)&&xml.containsKey(path),"EPUB fixed page type");
        String image=singleImage(xml.get(path));String source=resolve(path,image);need(imagePath(source)&&names.contains(source),"EPUB fixed image missing");
    }
    private static String singleImage(byte[] bytes)throws IOException{
        XmlPullParser p=parser(bytes);String image=null;int bodyDepth=-1;boolean body=false;
        try{for(int event=p.getEventType();event!=XmlPullParser.END_DOCUMENT;event=p.next()){
            if(event==XmlPullParser.START_TAG){
                if("body".equals(p.getName())){body=true;bodyDepth=p.getDepth();}
                if("img".equals(p.getName())){need(image==null,"EPUB fixed multiple images");image=p.getAttributeValue(null,"src");}
            }else if(event==XmlPullParser.TEXT&&bodyDepth>=0)need(p.getText().trim().isEmpty(),"EPUB fixed complex page");
            else if(event==XmlPullParser.END_TAG&&p.getDepth()==bodyDepth)bodyDepth=-1;
        }}catch(XmlPullParserException e){throw new IOException("EPUB fixed markup",e);}
        need(body&&image!=null,"EPUB fixed image missing");return image;
    }
    private static String resolve(String path,String href)throws IOException{
        try{href=java.net.URLDecoder.decode(href.replace("+","%2B"),"UTF-8");}catch(IllegalArgumentException e){throw new IOException("EPUB encoded path");}
        int hash=href.indexOf('#');if(hash>=0)href=href.substring(0,hash);
        need(!href.isEmpty()&&!href.startsWith("/")&&!href.contains(":")&&!href.contains("\\")&&!href.contains("\u0000"),"EPUB external path");Deque<String> parts=new ArrayDeque<>();
        int slash=path.lastIndexOf('/');if(slash>=0)parts.addAll(Arrays.asList(path.substring(0,slash).split("/")));
        for(String part:href.split("/")){if(part.equals("..")){need(!parts.isEmpty(),"EPUB traversal");parts.removeLast();}else if(!part.isEmpty()&&!part.equals("."))parts.addLast(part);}
        need(!parts.isEmpty(),"EPUB path");return String.join("/",parts);
    }
}
