package lab.bookhaven.logical;

import java.io.*;
import java.nio.*;
import java.nio.charset.*;
import java.security.*;
import java.util.*;
import java.util.zip.*;
import java.util.regex.*;

/** Private PNG-only CBZ admission core. No WebView, path extraction or URI.
 * Integration MUST match exact selected immutable FD SHA, owner/revision,
 * expected archive digest and page metadata. Not a generic production route. */
final class CbzPngAdmission {
 static final int MAX_SOURCE=120*1024*1024,MAX_READ=65557,MAX_ENTRY=22*1024*1024,
  MAX_TOTAL=400*1024*1024,MAX_ENTRIES=1600,MAX_PAGES=1000,MAX_PIXELS=40_000_000,IO=65536,MAX_PNG_CHUNKS=16384;
 interface Source {long size();byte[] read(long offset,int count)throws IOException;}
 interface Control {void check()throws IOException;}
 interface Decoder {Dimensions decode(byte[] image,Dimensions expected,Control ctl)throws IOException;}
 static final class Dimensions {
  final int width,height;
  Dimensions(int w,int h)throws IOException{require(w>0&&h>0&&(long)w*h<=MAX_PIXELS,"IMAGE_DIMENSIONS");width=w;height=h;}
  boolean same(Dimensions d){return d!=null&&width==d.width&&height==d.height;}
 }
 static final class Page {final String name;final Dimensions dimensions;Page(String n,Dimensions d){name=n;dimensions=d;}}
 static final class Result {
  final String directoryDigest,centralDigest;final List<Page> pages;final Map<String,String> metadata;final int entries;final long selectedBytes;
  Result(String dir,String central,List<Page> p,Map<String,String> m,int n,long total){directoryDigest=dir;centralDigest=central;pages=Collections.unmodifiableList(new ArrayList<>(p));metadata=Collections.unmodifiableMap(new LinkedHashMap<>(m));entries=n;selectedBytes=total;}
 }
 static final class Entry{String name;byte[] raw;int flags,method;long crc,compressed,expanded,local,start;}
 private final Source source;private final Decoder decoder;private final Control control;private final long size;private final boolean generic;private final int maxEntries;
 CbzPngAdmission(Source src,Decoder dec,Control c)throws IOException{this(src,dec,c,false,MAX_ENTRIES);}
 CbzPngAdmission(Source src,Decoder dec,Control c,boolean generic,int maxEntries)throws IOException{
  source=Objects.requireNonNull(src);decoder=Objects.requireNonNull(dec);control=Objects.requireNonNull(c);size=src.size();
  this.generic=generic;this.maxEntries=maxEntries;
  require(size>=22&&size<=MAX_SOURCE,"ZIP_SOURCE_LIMIT");
  require(maxEntries>0&&maxEntries<=(generic?2000:MAX_ENTRIES),"ZIP_DIRECTORY");
 }
 interface GenericVisitor{void entry(String name,long expanded,java.util.concurrent.Callable<byte[]> payload)throws Exception;}
 /** Reuse exact central/local/overlap/CRC/deflate validator, not PNG-only fixture admission. */
 void visit(GenericVisitor visitor)throws IOException{
  for(Entry e:directory()){
   control.check();
   try{visitor.entry(e.name,e.expanded,()->payload(e));}
   catch(IOException x){throw x;}catch(Exception x){throw new IOException("ZIP visitor",x);}
  }
 }
 private boolean safeEntry(String n){return safe(n)||(generic&&n.endsWith("/")&&safe(n.substring(0,n.length()-1)));}
 private boolean entryType(int type){return type==0||type==0x8000||(generic&&type==0x4000);}
 static void require(boolean ok,String code)throws IOException{if(!ok)throw new IOException(code);}
 private byte[] read(long off,int n)throws IOException{control.check();require(off>=0&&n>=0&&n<=MAX_READ&&off<=size-n,"ZIP_RANGE");byte[] b=source.read(off,n);require(b!=null&&b.length==n,"ZIP_SHORT_READ");control.check();return b;}
 private static int u16(byte[] b,int p){return(b[p]&255)|((b[p+1]&255)<<8);}
 private static long u32(byte[] b,int p){return Integer.toUnsignedLong((b[p]&255)|((b[p+1]&255)<<8)|((b[p+2]&255)<<16)|((b[p+3]&255)<<24));}
 private static long be32(byte[] b,int p){return Integer.toUnsignedLong(((b[p]&255)<<24)|((b[p+1]&255)<<16)|((b[p+2]&255)<<8)|(b[p+3]&255));}
 private static int i32(long v)throws IOException{require(v>=0&&v<=Integer.MAX_VALUE,"ZIP_INTEGER");return(int)v;}
 private static boolean safe(String n){if(n.isEmpty()||n.length()>=512||n.startsWith("/")||n.indexOf('\\')>=0||n.indexOf(':')>=0)return false;for(int i=0;i<n.length();i++)if(n.charAt(i)<=31||n.charAt(i)==127)return false;for(String x:n.split("/",-1))if(x.isEmpty()||x.equals(".")||x.equals(".."))return false;return true;}
 private static String name(byte[] b,int flags)throws IOException{try{return ((flags&2048)!=0?StandardCharsets.UTF_8:StandardCharsets.ISO_8859_1).newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(b)).toString();}catch(CharacterCodingException bad){throw new IOException("ZIP_NAME_ENCODING",bad);}}
 private static void extra(byte[] b)throws IOException{int p=0;while(p<b.length){require(p+4<=b.length,"ZIP_EXTRA");int id=u16(b,p),n=u16(b,p+2);p+=4;require(p+n<=b.length,"ZIP_EXTRA");require(id!=1&&id!=0x9901&&id!=0x7075,"ZIP_UNSUPPORTED_EXTRA");p+=n;}}
 private static final class CentralDirectory {
  final int count;final long offset,limit;
  CentralDirectory(int count,long offset,long limit){this.count=count;this.offset=offset;this.limit=limit;}
 }
 private static int findEocd(byte[] tail)throws IOException{
  int end=-1;
  for(int p=tail.length-22;p>=0;p--){
   if(u32(tail,p)==0x06054b50L&&p+22+u16(tail,p+20)==tail.length){
    require(end<0,"ZIP_EOCD_AMBIGUOUS");end=p;
   }
  }
  require(end>=0&&u16(tail,end+4)==0&&u16(tail,end+6)==0,"ZIP_EOCD");
  return end;
 }
 private CentralDirectory centralDirectory()throws IOException{
  require(u32(read(0,4),0)==0x04034b50L,"ZIP_MAGIC");long t=Math.max(0,size-65557);
  byte[] tail=read(t,i32(size-t));int end=findEocd(tail);
  int count=u16(tail,end+10);long len=u32(tail,end+12),off=u32(tail,end+16),limit=t+end;
  require(count>0&&count<=maxEntries&&u16(tail,end+8)==count&&off+len==limit&&off>=30,"ZIP_DIRECTORY");
  return new CentralDirectory(count,off,limit);
 }
 private void validateCentralFlagsAndSizes(Entry e,byte[] header)throws IOException{
  int unixType=(int)((u32(header,38)>>>16)&0xf000);
  require((e.flags&~(2|4|8|2048))==0&&(e.method==0||e.method==8),"ZIP_FLAGS_METHOD");
  require(e.method!=0||(e.flags&6)==0,"ZIP_STORED_FLAGS");
  require(e.compressed<0xffffffffL&&e.expanded<0xffffffffL&&e.local<0xffffffffL&&(e.method==0?e.compressed==e.expanded:e.expanded<=e.compressed*1032L),"ZIP_SIZE_RATIO");
  require(entryType(unixType),"ZIP_UNSUPPORTED_ENTRY_TYPE");
 }
 private static final class CentralRecord {
  final Entry entry;final long next;
  CentralRecord(Entry entry,long next){this.entry=entry;this.next=next;}
 }
 private CentralRecord readCentral(long cur,CentralDirectory dir,Set<String> names)throws IOException{
  require(cur<=dir.limit-46,"ZIP_CENTRAL_TRUNCATED");byte[] h=read(cur,46);
  require(u32(h,0)==0x02014b50L&&u16(h,34)==0,"ZIP_CENTRAL_SIGNATURE");
  Entry e=new Entry();e.flags=u16(h,8);e.method=u16(h,10);e.crc=u32(h,16);e.compressed=u32(h,20);e.expanded=u32(h,24);
  int nl=u16(h,28),xl=u16(h,30),cl=u16(h,32);e.local=u32(h,42);
  validateCentralFlagsAndSizes(e,h);
  long next=cur+46L+nl+xl+cl;
  require(nl>0&&nl<=2048&&next<=dir.limit&&e.local<=dir.offset-30,"ZIP_CENTRAL_RANGE");
  e.raw=read(cur+46,nl);e.name=name(e.raw,e.flags);
  require(safeEntry(e.name)&&names.add(e.name),"ZIP_UNSAFE_DUPLICATE_NAME");extra(read(cur+46+nl,xl));
  return new CentralRecord(e,next);
 }
 private List<Entry> centralEntries(CentralDirectory dir)throws IOException{
  long cur=dir.offset;ArrayList<Entry> es=new ArrayList<>(dir.count);Set<String> names=new HashSet<>();
  for(int i=0;i<dir.count;i++){
   CentralRecord record=readCentral(cur,dir,names);es.add(record.entry);cur=record.next;
  }
  require(cur==dir.limit,"ZIP_CENTRAL_LENGTH");return es;
 }
 private static boolean bareDescriptor(byte[] d,Entry e){
  return u32(d,0)==e.crc&&u32(d,4)==e.compressed&&u32(d,8)==e.expanded;
 }
 private static boolean signedDescriptor(byte[] d,Entry e){
  return d.length>=16&&u32(d,0)==0x08074b50L&&u32(d,4)==e.crc&&u32(d,8)==e.compressed&&u32(d,12)==e.expanded;
 }
 private long descriptorEnd(Entry e,byte[] header,long dataEnd,long bound)throws IOException{
  long hc=u32(header,14),hs=u32(header,18),hu=u32(header,22);
  if((e.flags&8)==0){
   require(hc==e.crc&&hs==e.compressed&&hu==e.expanded,"ZIP_LOCAL_SIZE_CRC");
   return dataEnd;
  }
  require((hc==0||hc==e.crc)&&(hs==0||hs==e.compressed)&&(hu==0||hu==e.expanded),"ZIP_DESCRIPTOR_HEADER");
  require(dataEnd<=bound-12,"ZIP_DESCRIPTOR_TRUNCATED");byte[] d=read(dataEnd,i32(Math.min(16,bound-dataEnd)));
  boolean bare=bareDescriptor(d,e),signed=signedDescriptor(d,e);
  require(bare!=signed,"ZIP_DESCRIPTOR");return dataEnd+(signed?16:12);
 }
 private long validateLocal(Entry e,long prior,long bound)throws IOException{
  control.check();require(e.local>=prior&&e.local<=bound-30,"ZIP_OVERLAP");
  byte[] h=read(e.local,30);int nl=u16(h,26),xl=u16(h,28);
  require(u32(h,0)==0x04034b50L&&u16(h,6)==e.flags&&u16(h,8)==e.method&&nl==e.raw.length,"ZIP_LOCAL_HEADER");
  e.start=e.local+30L+nl+xl;
  require(e.start<=bound&&e.compressed<=bound-e.start,"ZIP_LOCAL_RANGE");
  require(Arrays.equals(read(e.local+30,nl),e.raw),"ZIP_LOCAL_NAME");extra(read(e.local+30+nl,xl));
  long end=descriptorEnd(e,h,e.start+e.compressed,bound);
  require(end<=bound,"ZIP_OVERLAP");return end;
 }
 private void validateLocalEntries(List<Entry> es,long offset)throws IOException{
  ArrayList<Entry> local=new ArrayList<>(es);local.sort(Comparator.comparingLong(x->x.local));long prior=0;
  for(int i=0;i<local.size();i++){
   Entry e=local.get(i);long bound=i+1<local.size()?local.get(i+1).local:offset;
   prior=validateLocal(e,prior,bound);
  }
 }
 private List<Entry> directory()throws IOException{
  CentralDirectory dir=centralDirectory();List<Entry> entries=centralEntries(dir);
  validateLocalEntries(entries,dir.offset);return entries;
 }
 private byte[] payload(Entry e)throws IOException{
  require(e.expanded>0&&e.expanded<=MAX_ENTRY&&e.compressed>0&&e.compressed<=MAX_SOURCE,"ZIP_ENTRY_LIMIT");byte[] out=new byte[i32(e.expanded)];
  if(e.method==0){for(int p=0;p<out.length;){byte[] b=read(e.start+p,Math.min(IO,out.length-p));System.arraycopy(b,0,out,p,b.length);p+=b.length;}}
  else{Inflater z=new Inflater(true);long fed=0;int written=0;byte[] excess=new byte[1];try{while(!z.finished()){
    control.check();if(z.needsInput()){require(fed<e.compressed,"ZIP_DEFLATE_TRUNCATED");byte[] b=read(e.start+fed,i32(Math.min(IO,e.compressed-fed)));fed+=b.length;z.setInput(b);}
    int n=written<out.length?z.inflate(out,written,out.length-written):z.inflate(excess);if(written==out.length)require(n==0,"ZIP_DEFLATE_OVERSIZE");else written+=n;
    require(!z.needsDictionary()&&(n>0||z.finished()||z.needsInput()),"ZIP_DEFLATE_STALLED");
   }require(written==out.length&&fed==e.compressed&&z.getBytesRead()==e.compressed&&z.getRemaining()==0,"ZIP_DEFLATE_LENGTH");
   }catch(DataFormatException bad){throw new IOException("ZIP_DEFLATE_INVALID",bad);}finally{z.end();}}
  CRC32 crc=new CRC32();for(int p=0;p<out.length;){control.check();int n=Math.min(IO,out.length-p);crc.update(out,p,n);p+=n;}require(crc.getValue()==e.crc,"ZIP_PAYLOAD_CRC");return out;
 }
 private static String quote(String s){StringBuilder out=new StringBuilder("\"");for(int i=0;i<s.length();i++){char c=s.charAt(i);if(c=='"'||c=='\\')out.append('\\');out.append(c);}return out.append('"').toString();}
 private String digest(List<Entry> es,boolean central)throws IOException{
  try{MessageDigest d=MessageDigest.getInstance("SHA-256");d.update(("["+(central?2:1)+","+size+",[").getBytes(StandardCharsets.UTF_8));boolean first=true;
   for(Entry e:es){control.check();String s=(first?"":",")+"["+quote(e.name)+","+e.flags+","+e.method+","+e.crc+","+e.compressed+","+e.expanded+","+e.local+(central?"":","+e.start)+"]";first=false;d.update(s.getBytes(StandardCharsets.UTF_8));}
   d.update("]]".getBytes(StandardCharsets.UTF_8));StringBuilder hex=new StringBuilder();for(byte b:d.digest())hex.append("0123456789abcdef".charAt((b>>>4)&15)).append("0123456789abcdef".charAt(b&15));return hex.toString();
  }catch(NoSuchAlgorithmException e){throw new IOException("ZIP_DIGEST",e);}
 }
 /** Deliberately narrow, plain-text ComicInfo grammar for this synthetic
  * profile. No generic XML parser/DTD resolution, no markup or entity
  * expansion, deterministic on JVM and Android. Generic formats remain on
  * the existing reader with its own validated metadata path. */
 private static Map<String,String> metadata(byte[] raw)throws IOException{
  require(raw.length<=65536,"CBZ_METADATA_LIMIT");String xml;
  try{xml=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(raw)).toString().trim();}
  catch(CharacterCodingException e){throw new IOException("CBZ_XML_INVALID",e);}
  String upper=xml.toUpperCase(Locale.ROOT);require(!upper.contains("<!DOCTYPE")&&!upper.contains("<!ENTITY")&&xml.indexOf('&')<0,"CBZ_XML_ENTITY");
  require(xml.startsWith("<ComicInfo>")&&xml.endsWith("</ComicInfo>"),"CBZ_XML_ROOT");
  String body=xml.substring(11,xml.length()-12);Pattern field=Pattern.compile("\\s*<(Title|Series|Number|Volume|Writer|Manga)>([^<>]*)</\\1>");Map<String,String> out=new LinkedHashMap<>();int at=0;
  while(at<body.length()){
   if(body.substring(at).trim().isEmpty())break;Matcher m=field.matcher(body);m.region(at,body.length());require(m.lookingAt(),"CBZ_XML_INVALID");
   String key=m.group(1).toLowerCase(Locale.ROOT),value=m.group(2).trim();require(!out.containsKey(key),"CBZ_XML_DUPLICATE");require(value.length()<=140,"CBZ_XML_TEXT_LIMIT");
   for(int i=0;i<value.length();i++)require(value.charAt(i)>=32&&value.charAt(i)!=127,"CBZ_XML_TEXT_LIMIT");out.put(key,value);at=m.end();
  }return out;
 }
 Result admit()throws IOException{
  List<Entry> es=directory();long total=0;ArrayList<Entry> images=new ArrayList<>();Entry meta=null;
  for(Entry e:es){control.check();require(e.name.matches("[A-Za-z0-9_./-]+"),"CBZ_NARROW_NAME");
   if(e.name.equals("ComicInfo.xml")){require(meta==null,"CBZ_METADATA_DUPLICATE");meta=e;require(e.expanded<=65536,"CBZ_METADATA_LIMIT");}
   else{require(e.name.matches("pages/[1-9][0-9]{0,3}\\.png"),"CBZ_UNSUPPORTED_IMAGE_PROFILE");images.add(e);require(images.size()<=MAX_PAGES,"CBZ_PAGE_LIMIT");}
   require(e.expanded>0&&e.expanded<=MAX_ENTRY&&(total+=e.expanded)<=MAX_TOTAL,"CBZ_EXPANDED_LIMIT");}
  require(meta!=null&&!images.isEmpty(),"CBZ_EMPTY");images.sort(Comparator.comparingInt(e->Integer.parseInt(e.name.substring(6,e.name.length()-4))));Map<String,String> m=metadata(payload(meta));List<Page> pages=new ArrayList<>();
  for(Entry e:images){control.check();byte[] image=payload(e);Dimensions bounds=png(image,control);control.check();Dimensions actual=decoder.decode(image,bounds,control);control.check();require(bounds.same(actual),"CBZ_DECODE_DIMENSIONS");pages.add(new Page(e.name,actual));}
  return new Result(digest(es,false),digest(es,true),pages,m,es.size(),total);
 }
 /** Exact PNG zlib, row filters, all chunk CRCs and IEND before real decode. */
 static Dimensions png(byte[] data,Control c)throws IOException{
  byte[] sig={(byte)137,80,78,71,13,10,26,10};require(data.length>=45&&Arrays.equals(Arrays.copyOf(data,8),sig),"PNG_SIGNATURE");
  int pos=8,chunks=0,depth=0,color=0,channels=0;Dimensions d=null;boolean palette=false,started=false,endedData=false,ended=false;
  long rowBytes=0,required=0,produced=0,inputBytes=0;Inflater inflate=new Inflater();byte[] scratch=new byte[IO];
  try{while(pos<data.length){
   c.check();require(++chunks<=MAX_PNG_CHUNKS&&pos<=data.length-12,"PNG_CHUNK_LIMIT");long len=be32(data,pos);require(len<=data.length-pos-12,"PNG_CHUNK_RANGE");int n=(int)len;
   String k=new String(data,pos+4,4,StandardCharsets.US_ASCII);require(k.matches("[A-Za-z]{2}[A-Z][A-Za-z]"),"PNG_CHUNK_TYPE");CRC32 crc=new CRC32();crc.update(data,pos+4,n+4);require(crc.getValue()==be32(data,pos+8+n),"PNG_CHUNK_CRC");int off=pos+8;pos+=12+n;
   if(d==null){require(k.equals("IHDR")&&n==13,"PNG_IHDR");long w=be32(data,off),h=be32(data,off+4);require(w<=Integer.MAX_VALUE&&h<=Integer.MAX_VALUE,"PNG_BOUNDS");d=new Dimensions((int)w,(int)h);depth=data[off+8]&255;color=data[off+9]&255;channels=color==0?1:color==2?3:color==3?1:color==4?2:color==6?4:0;
    require(channels>0&&(color==0||color==3?depth==1||depth==2||depth==4||depth==8||color==0&&depth==16:depth==8||depth==16)&&data[off+10]==0&&data[off+11]==0&&data[off+12]==0,"PNG_UNSUPPORTED_PROFILE");rowBytes=((long)d.width*channels*depth+7)/8+1;required=rowBytes*d.height;continue;}
   require(!k.equals("IHDR")&&!k.equals("eXIf")&&!k.equals("acTL")&&!k.equals("fcTL")&&!k.equals("fdAT"),"PNG_UNSUPPORTED_EXIF_ANIMATION");
   if(k.equals("PLTE")){require(!started&&!palette&&color!=0&&color!=4&&n>0&&n<=768&&n%3==0,"PNG_PALETTE");palette=true;}
   else if(k.equals("IDAT")){require(!endedData&&!inflate.finished()&&(color!=3||palette),"PNG_IDAT_ORDER");started=true;inputBytes+=n;inflate.setInput(data,off,n);
    while(!inflate.needsInput()&&!inflate.finished()){c.check();int got=inflate.inflate(scratch);require(got>0||inflate.needsInput()||inflate.finished(),"PNG_DEFLATE_STALLED");require(produced+got<=required,"PNG_DEFLATE_OVERFLOW");
     for(long i=(rowBytes-produced%rowBytes)%rowBytes;i<got;i+=rowBytes)require((scratch[(int)i]&255)<=4,"PNG_FILTER");produced+=got;}
    require(inflate.getRemaining()==0&&!inflate.needsDictionary(),"PNG_DEFLATE_TRAILING");
   }else{if(started)endedData=true;if(k.equals("IEND")){require(n==0&&started&&inflate.finished()&&inflate.getBytesRead()==inputBytes&&produced==required&&pos==data.length,"PNG_TRUNCATED_TRAILING");ended=true;break;}require(Character.isLowerCase(k.charAt(0)),"PNG_UNKNOWN_CRITICAL");}
  }require(d!=null&&ended,"PNG_IEND_MISSING");return d;}catch(DataFormatException bad){throw new IOException("PNG_DEFLATE_INVALID",bad);}finally{inflate.end();}
 }
}
