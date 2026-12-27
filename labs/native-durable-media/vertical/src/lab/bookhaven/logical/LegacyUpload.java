package lab.bookhaven.logical;
import java.io.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.function.LongSupplier;

/** One document-owned bounded legacy shadow upload. No filename/path/URI authority. */
final class LegacyUpload {
    static final int LIMIT=512*1024,CHUNK=12*1024;
    private static final long TTL=120_000_000_000L;
    static final class Descriptor {
        final UUID entry,incarnation,media;final String format,historicalHash,derivedHash;final int size;
        Descriptor(UUID entry,UUID incarnation,UUID media,String format,String historicalHash,String derivedHash,int size)throws IOException{
            this.entry=entry;this.incarnation=incarnation;this.media=media;this.format=format;this.historicalHash=historicalHash;this.derivedHash=derivedHash;this.size=size;
            require(entry!=null&&incarnation!=null&&media!=null&&!entry.equals(incarnation)&&!entry.equals(media)&&!incarnation.equals(media)&&Arrays.asList("cbz","cbr","epub").contains(format)&&historicalHash.matches("[a-f0-9]{64}")&&derivedHash.matches("[a-f0-9]{64}")&&!historicalHash.equals(derivedHash)&&size>0&&size<=LIMIT,"Descriptor");
        }
        boolean matches(Descriptor x){return entry.equals(x.entry)&&incarnation.equals(x.incarnation)&&media.equals(x.media)&&format.equals(x.format)&&historicalHash.equals(x.historicalHash)&&derivedHash.equals(x.derivedHash)&&size==x.size;}
    }
    private static final class Pending {final Descriptor desc;final UUID ticket;final long start;final ByteArrayOutputStream bytes=new ByteArrayOutputStream();Pending(Descriptor d,long now){desc=d;ticket=UUID.randomUUID();start=now;}}
    private static final class Ready {final Descriptor desc;final byte[] bytes;Ready(Descriptor d,byte[] b){desc=d;bytes=b;}}
    private final LongSupplier now;private Pending pending;private final Map<UUID,Ready> ready=new HashMap<>();private boolean closed;
    LegacyUpload(LongSupplier clock){now=clock;}
    private static void require(boolean value,String message)throws IOException{if(!value)throw new IOException(message);}
    private void open()throws IOException{require(!closed,"Upload closed");if(pending!=null&&now.getAsLong()-pending.start>=TTL)pending=null;}
    synchronized UUID begin(Descriptor d)throws IOException{open();require(pending==null&&ready.size()<4&&!ready.containsKey(d.entry),"Upload busy/duplicate");pending=new Pending(d,now.getAsLong());return pending.ticket;}
    synchronized int append(UUID ticket,int offset,String encoded)throws IOException{
        open();require(pending!=null&&pending.ticket.equals(ticket),"Upload ticket");try{
            require(offset==pending.bytes.size()&&encoded.length()>0&&encoded.length()<=CHUNK*2,"Chunk sequence/size");
            byte[] raw=Base64.getDecoder().decode(encoded);require(raw.length>0&&raw.length<=CHUNK&&Base64.getEncoder().encodeToString(raw).equals(encoded)&&raw.length<=pending.desc.size-offset,"Chunk bounds");
            pending.bytes.write(raw,0,raw.length);return pending.bytes.size();
        }catch(IllegalArgumentException|IOException failure){pending=null;throw new IOException("Chunk rejected",failure);}
    }
    private static String digest(byte[] bytes)throws IOException{try{StringBuilder hex=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))hex.append(String.format(Locale.ROOT,"%02x",b&255));return hex.toString();}catch(java.security.NoSuchAlgorithmException e){throw new IOException(e);}}
    interface Validator {void validate(Descriptor d,byte[] raw)throws IOException;}
    synchronized void finish(UUID ticket,Validator validator)throws IOException{
        open();require(pending!=null&&pending.ticket.equals(ticket),"Upload ticket");Pending p=pending;pending=null;byte[] raw=p.bytes.toByteArray();
        require(raw.length==p.desc.size&&digest(raw).equals(p.desc.derivedHash),"Upload hash/size");validator.validate(p.desc,raw);ready.put(p.desc.entry,new Ready(p.desc,raw));
    }
    synchronized byte[] verified(Descriptor d)throws IOException{open();Ready value=ready.get(d.entry);require(value!=null&&value.desc.matches(d),"No exact completed upload");return value.bytes.clone();}
    synchronized void clear(){pending=null;ready.clear();}
    synchronized void close(){closed=true;clear();}
}
