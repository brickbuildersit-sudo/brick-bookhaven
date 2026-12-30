package lab.bookhaven.logical;

import java.io.*;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;

/** Immutable derived CBR page pack. Source hash and trusted index receipt are mandatory. */
public final class CbrPack {
    public static final String KIND=ProfileLimits.CBR_PACK_KIND;
    public static final int MAX_PAGES=1000, MAX_NAME=512, MAX_INDEX=1024*1024, MAX_PAGE=22*1024*1024;
    public static final long MAX_DATA=400L*1024*1024, MAX_PACK=ProfileLimits.CBR_PACK_MAX;
    private static final byte[] MAGIC="BHCBR001".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] END="BHCBREND".getBytes(StandardCharsets.US_ASCII);
    private static final int HEADER=48, FOOTER=52;
    private CbrPack(){}
    public static final class Source {
        public final String sha;public final long size;
        public Source(String sha,long size){this.sha=exactHash(sha);if(size<7||size>120L*1024*1024)throw new IllegalArgumentException("Source size");this.size=size;}
    }
    public static final class Page {
        public final String name,sha,mime;public final int width,height,size;public final long offset;
        Page(String name,String mime,int width,int height,long offset,int size,String sha){
            this.name=validName(name);this.mime=validMime(mime);this.width=width;this.height=height;
            if(width<1||height<1||(long)width*height>40_000_000||offset<HEADER||size<1||size>MAX_PAGE)throw new IllegalArgumentException("Page bounds");
            this.offset=offset;this.size=size;this.sha=exactHash(sha);
        }
    }
    public static final class StagedPage {
        public final Path path;public final Page page;
        public StagedPage(Path path,String name,String mime,int width,int height,int size,String sha){
            this.path=Objects.requireNonNull(path);this.page=new Page(name,mime,width,height,HEADER,size,sha);
        }
    }
    public static final class Index {
        public final Source source;public final String digest;public final List<Page> pages;public final long packSize;
        Index(Source source,String digest,List<Page> pages,long size){this.source=source;this.digest=exactHash(digest);this.pages=Collections.unmodifiableList(new ArrayList<>(pages));this.packSize=size;}
    }
    public static final class Built {
        public final Index index;public final String packSha;
        Built(Index index,String sha){this.index=index;packSha=exactHash(sha);}
    }
    private static String exactHash(String value){if(value==null||!value.matches("[a-f0-9]{64}"))throw new IllegalArgumentException("Hash");return value;}
    private static String validMime(String mime){if(!Arrays.asList("image/png","image/jpeg","image/webp").contains(mime))throw new IllegalArgumentException("Mime");return mime;}
    private static String validName(String name){
        if(name==null||name.isEmpty()||name.getBytes(StandardCharsets.UTF_8).length>MAX_NAME||name.startsWith("/")||name.contains("\\")||name.contains(":"))throw new IllegalArgumentException("Name");
        validateNamePath(name);
        validateNameCharacters(name);
        return name;
    }
    private static void validateNamePath(String name){
        for(String part:name.split("/",-1)){
            if(part.isEmpty()||part.startsWith(".")||part.equals("__MACOSX"))throw new IllegalArgumentException("Path");
        }
    }
    private static void validateNameCharacters(String name){
        for(int i=0;i<name.length();i++){
            char c=name.charAt(i);
            if(c<32||c==127)throw new IllegalArgumentException("Name encoding");
            if(Character.isSurrogate(c)){
                if(i+1>=name.length()||!Character.isSurrogatePair(c,name.charAt(i+1)))throw new IllegalArgumentException("Name encoding");
                i++;
            }
        }
    }
    private static byte[] bytes(String sha){byte[] b=new byte[32];for(int i=0;i<b.length;i++)b[i]=(byte)Integer.parseInt(sha.substring(i*2,i*2+2),16);return b;}
    private static String hex(byte[] raw){StringBuilder s=new StringBuilder();for(byte b:raw)s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();}
    private static MessageDigest digest(){try{return MessageDigest.getInstance("SHA-256");}catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}}
    private static void readExact(FileChannel file,long offset,byte[] output)throws IOException{
        ByteBuffer b=ByteBuffer.wrap(output);while(b.hasRemaining()){int n=file.read(b,offset);if(n<=0)throw new EOFException("Pack truncated");offset+=n;}
    }
    private static void expect(byte[] actual,byte[] expected)throws IOException{if(!MessageDigest.isEqual(actual,expected))throw new IOException("Pack magic or digest");}
    private static void writeName(DataOutputStream out,String value)throws IOException{byte[] b=value.getBytes(StandardCharsets.UTF_8);out.writeShort(b.length);out.write(b);}
    private static String readName(DataInputStream in)throws IOException{
        int n=in.readUnsignedShort();if(n<1||n>MAX_NAME)throw new IOException("Name length");byte[] b=new byte[n];in.readFully(b);
        return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(b)).toString();
    }
    private static int mimeCode(String mime){return mime.equals("image/png")?1:mime.equals("image/jpeg")?2:3;}
    private static String mime(int code)throws IOException{switch(code){case 1:return "image/png";case 2:return "image/jpeg";case 3:return "image/webp";default:throw new IOException("Mime code");}}
    private static byte[] encodeIndex(List<Page> pages)throws IOException{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();DataOutputStream out=new DataOutputStream(bytes);
        out.writeShort(pages.size());for(Page p:pages){writeName(out,p.name);out.writeByte(mimeCode(p.mime));out.writeInt(p.width);out.writeInt(p.height);out.writeLong(p.offset);out.writeInt(p.size);out.write(CbrPack.bytes(p.sha));}
        out.flush();if(bytes.size()>MAX_INDEX)throw new IOException("Index cap");return bytes.toByteArray();
    }
    /** Fresh private stage only. Page metadata must have been independently decoded by host. */
    public static Built build(Path path,Source source,List<StagedPage> staged)throws IOException{
        if(staged.isEmpty()||staged.size()>MAX_PAGES)throw new IOException("Page count");
        List<Page> pages=new ArrayList<>();Set<String> names=new HashSet<>();long offset=HEADER;
        MessageDigest packHash=digest();byte[] buffer=new byte[65536];
        try(FileChannel channel=FileChannel.open(path,StandardOpenOption.CREATE_NEW,StandardOpenOption.WRITE);
            DataOutputStream out=new DataOutputStream(new DigestOutputStream(java.nio.channels.Channels.newOutputStream(channel),packHash))){
            out.write(MAGIC);out.write(bytes(source.sha));out.writeLong(source.size);
            for(StagedPage input:staged){
                Page p=input.page;if(!names.add(p.name)||offset-HEADER+p.size>MAX_DATA)throw new IOException("Duplicate or pack cap");
                if(!Files.isRegularFile(input.path,LinkOption.NOFOLLOW_LINKS))throw new IOException("Page not regular");
                MessageDigest h=digest();try(InputStream in=Files.newInputStream(input.path,LinkOption.NOFOLLOW_LINKS)){
                    int left=p.size;while(left>0){int n=in.read(buffer,0,Math.min(left,buffer.length));if(n<=0)throw new EOFException("Page truncated");out.write(buffer,0,n);h.update(buffer,0,n);left-=n;}
                    if(in.read()!=-1)throw new IOException("Page expanded");
                }
                expect(h.digest(),bytes(p.sha));pages.add(new Page(p.name,p.mime,p.width,p.height,offset,p.size,p.sha));offset+=p.size;
            }
            byte[] index=encodeIndex(pages),hash=digest().digest(index);
            out.write(index);out.write(END);out.writeLong(offset);out.writeInt(index.length);out.write(hash);out.flush();channel.force(true);
            return new Built(new Index(source,hex(hash),pages,offset+index.length+FOOTER),hex(packHash.digest()));
        }
    }
    /** Verify the exact one-use prepared pack stream against the native builder's
     * immutable index. No archive reconstruction or path is exposed. */
    public static Index verifyPrepared(InputStream packed,Built trusted,Source raw,String expectedPackSha,String expectedIndexSha,long expectedSize,java.util.function.BooleanSupplier current)throws IOException{
        Index index=trusted.index;
        if(!trusted.packSha.equals(expectedPackSha)||!index.digest.equals(expectedIndexSha)||index.packSize!=expectedSize
            ||!index.source.sha.equals(raw.sha)||index.source.size!=raw.size||expectedSize>MAX_PACK||index.pages.isEmpty()||index.pages.size()>MAX_PAGES)
            throw new IOException("Prepared pack receipt mismatch");
        MessageDigest full=digest();DataInputStream in=new DataInputStream(new DigestInputStream(packed,full));
        byte[] header=new byte[HEADER];readPrepared(in,header,header.length,current);expect(header,preparedHeader(raw));
        long offset=verifyPreparedPages(in,index,current);
        byte[] descriptor=encodeIndex(index.pages);expect(digest().digest(descriptor),bytes(index.digest));
        byte[] actual=new byte[descriptor.length];readPrepared(in,actual,actual.length,current);expect(actual,descriptor);
        byte[] footer=new byte[FOOTER];readPrepared(in,footer,footer.length,current);expect(footer,preparedFooter(offset,descriptor.length,index.digest));
        if(offset+descriptor.length+FOOTER!=expectedSize||!current.getAsBoolean()||in.read()!=-1)throw new IOException("Prepared pack extent/revoked");
        expect(full.digest(),bytes(expectedPackSha));if(!current.getAsBoolean())throw new IOException("Prepared pack revoked");return index;
    }
    private static byte[] preparedHeader(Source source)throws IOException{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream(HEADER);DataOutputStream out=new DataOutputStream(bytes);
        out.write(MAGIC);out.write(CbrPack.bytes(source.sha));out.writeLong(source.size);out.flush();return bytes.toByteArray();
    }
    private static byte[] preparedFooter(long offset,int size,String indexSha)throws IOException{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream(FOOTER);DataOutputStream out=new DataOutputStream(bytes);
        out.write(END);out.writeLong(offset);out.writeInt(size);out.write(CbrPack.bytes(indexSha));out.flush();return bytes.toByteArray();
    }
    private static long verifyPreparedPages(DataInputStream in,Index index,java.util.function.BooleanSupplier current)throws IOException{
        byte[] buffer=new byte[65536];long offset=HEADER;Set<String> names=new HashSet<>();
        for(Page page:index.pages){
            if(page.offset!=offset||!names.add(page.name)||offset-HEADER+page.size>MAX_DATA)throw new IOException("Prepared page order/bound");
            MessageDigest hash=digest();int left=page.size;
            while(left>0){int count=Math.min(buffer.length,left);readPrepared(in,buffer,count,current);hash.update(buffer,0,count);left-=count;}
            expect(hash.digest(),bytes(page.sha));offset+=page.size;
        }
        return offset;
    }
    private static void readPrepared(InputStream in,byte[] bytes,int count,java.util.function.BooleanSupplier current)throws IOException{
        for(int at=0;at<count;){if(!current.getAsBoolean())throw new IOException("Prepared pack revoked");int got=in.read(bytes,at,count-at);if(got<=0)throw new EOFException("Prepared pack truncated");at+=got;}
    }
    /** Exact lab prepared pack recovery, full stream hash with bounded buffer.
     * The native vault independently validates this before committing. */
    public static Built recover(Path path,Source source,String expectedPackSha,String expectedIndexSha)throws IOException{
        MessageDigest hash=digest();byte[] data=new byte[65536];
        try(InputStream in=Files.newInputStream(path,LinkOption.NOFOLLOW_LINKS)){for(int n;(n=in.read(data))!=-1;)hash.update(data,0,n);}
        expect(hash.digest(),bytes(exactHash(expectedPackSha)));
        try(FileChannel channel=FileChannel.open(path,StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS)){
            Index index=readIndex(channel,source,expectedIndexSha,channel.size());return new Built(index,expectedPackSha);
        }
    }
    /** Internal structural validation for the vault, not authority admission.
     * Native logical commit must additionally use a separately trusted receipt. */
    static Index inspect(FileChannel channel)throws IOException{
        long size=channel.size();if(size<HEADER+FOOTER+2||size>MAX_PACK)throw new IOException("Pack size");
        byte[] header=new byte[HEADER],footer=new byte[FOOTER];readExact(channel,0,header);readExact(channel,size-FOOTER,footer);
        DataInputStream h=new DataInputStream(new ByteArrayInputStream(header));byte[] magic=new byte[8],hash=new byte[32];h.readFully(magic);expect(magic,MAGIC);h.readFully(hash);
        Source source=new Source(hex(hash),h.readLong());return readIndex(channel,source,hex(Arrays.copyOfRange(footer,20,52)),size);
    }
    /** Reader gets only bounded index; never trusts digest embedded in pack without native receipt. */
    public static Index readIndex(FileChannel channel,Source source,String trustedIndexSha,long expectedSize)throws IOException{
        exactHash(trustedIndexSha);long size=channel.size();if(size!=expectedSize||size<HEADER+FOOTER+2||size>MAX_PACK)throw new IOException("Pack size");
        byte[] header=new byte[HEADER],footer=new byte[FOOTER];readExact(channel,0,header);readExact(channel,size-FOOTER,footer);
        DataInputStream h=new DataInputStream(new ByteArrayInputStream(header));byte[] magic=new byte[8],hash=new byte[32];h.readFully(magic);expect(magic,MAGIC);h.readFully(hash);expect(hash,bytes(source.sha));if(h.readLong()!=source.size)throw new IOException("Source size");
        DataInputStream f=new DataInputStream(new ByteArrayInputStream(footer));f.readFully(magic);expect(magic,END);long start=f.readLong();int length=f.readInt();f.readFully(hash);
        if(start<HEADER||start-HEADER>MAX_DATA||length<2||length>MAX_INDEX||start!=size-FOOTER-length)throw new IOException("Index bounds");
        byte[] raw=new byte[length];readExact(channel,start,raw);expect(digest().digest(raw),hash);expect(hash,bytes(trustedIndexSha));return new Index(source,trustedIndexSha,decodeIndex(raw,start),size);
    }
    private static List<Page> decodeIndex(byte[] raw,long start)throws IOException{
        List<Page> pages=new ArrayList<>();Set<String> names=new HashSet<>();long offset=HEADER;
        DataInputStream in=new DataInputStream(new ByteArrayInputStream(raw));int count=in.readUnsignedShort();
        if(count<1||count>MAX_PAGES)throw new IOException("Page count");
        try{for(int i=0;i<count;i++){
            String name=readName(in),mime=mime(in.readUnsignedByte());int w=in.readInt(),h=in.readInt();long position=in.readLong();int length=in.readInt();byte[] hash=new byte[32];in.readFully(hash);
            Page page=new Page(name,mime,w,h,position,length,hex(hash));
            if(!names.add(page.name)||page.offset!=offset||page.size>start-offset)throw new IOException("Page order or overlap");
            pages.add(page);offset+=page.size;
        }}catch(IllegalArgumentException e){throw new IOException("Invalid page metadata",e);}
        if(offset!=start||in.read()!=-1)throw new IOException("Index trailing or gap");return pages;
    }
    /** Copy one full page with bounded buffer, verifying the exact index hash; caller must withhold exposure until completion. */
    public static void copyPage(FileChannel channel,Index index,int ordinal,OutputStream sink)throws IOException{
        if(channel.size()!=index.packSize||ordinal<0||ordinal>=index.pages.size())throw new IOException("Page owner or bounds");
        Page p=index.pages.get(ordinal);MessageDigest hash=digest();byte[] buffer=new byte[65536];long offset=p.offset;int left=p.size;
        while(left>0){int n=Math.min(left,buffer.length);ByteBuffer b=ByteBuffer.wrap(buffer,0,n);while(b.hasRemaining()){int got=channel.read(b,offset);if(got<=0)throw new EOFException("Page truncated");offset+=got;}hash.update(buffer,0,n);sink.write(buffer,0,n);left-=n;}
        expect(hash.digest(),bytes(p.sha));
    }
}
