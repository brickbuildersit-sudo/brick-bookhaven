package lab.bookhaven.logical;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Deterministic versioned native encoding, no Java serialization or renderer JSON parsing. */
final class Codec {
    private static final int LIMIT=512*1024;
    static byte[] encode(State s)throws IOException{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        try(DataOutputStream out=new DataOutputStream(bytes)){
            out.writeInt(1);out.writeLong(s.revision);out.writeInt(s.mode.ordinal());string(out,s.exportDigest==null?"":s.exportDigest);
            books(out,s.books,LIMIT);books(out,s.pending,LIMIT);books(out,s.retired,LIMIT);
        }
        if(bytes.size()>LIMIT)throw new IOException("Metadata catalog limit");return bytes.toByteArray();
    }
    static byte[] encodeBooks(Map<UUID,Book> items)throws IOException{ByteArrayOutputStream bytes=new ByteArrayOutputStream();try(DataOutputStream out=new DataOutputStream(bytes)){books(out,items,LIMIT);}if(bytes.size()>LIMIT)throw new IOException("Metadata catalog limit");return bytes.toByteArray();}
    /** Stream the exact canonical manifest bytes into SHA-256; no 512 KiB snapshot allocation. */
    static String digestBooks(Map<UUID,Book> rows)throws IOException{
        try{
            java.security.MessageDigest digest=java.security.MessageDigest.getInstance("SHA-256");
            try(DataOutputStream out=new DataOutputStream(new java.security.DigestOutputStream(new OutputStream(){
                @Override public void write(int b){}
                @Override public void write(byte[] b,int off,int len){}
            },digest))){books(out,rows,0);}
            StringBuilder hex=new StringBuilder();for(byte b:digest.digest())hex.append(String.format(Locale.ROOT,"%02x",b&255));return hex.toString();
        }catch(java.security.NoSuchAlgorithmException impossible){throw new IOException(impossible);}
    }
    private static void string(DataOutputStream out,String s)throws IOException{byte[] b=s.getBytes(StandardCharsets.UTF_8);out.writeInt(b.length);out.write(b);}
    private static String string(DataInputStream in,int max)throws IOException{int n=in.readInt();if(n<0||n>max)throw new IOException("Metadata field limit");byte[] b=new byte[n];in.readFully(b);return new String(b,StandardCharsets.UTF_8);}
    private static void list(DataOutputStream out,List<String> values)throws IOException{out.writeInt(values.size());for(String s:values)string(out,s);}
    private static List<String> list(DataInputStream in,int max)throws IOException{int n=in.readInt();if(n<0||n>max)throw new IOException("Metadata array limit");List<String> result=new ArrayList<>();for(int i=0;i<n;i++)result.add(string(in,512));return result;}
    private static void books(DataOutputStream out,Map<UUID,Book> rows,int limit)throws IOException{
        // Preserve shelf order, encode maps deterministically; order is part of export parity.
        out.writeInt(rows.size());for(Map.Entry<UUID,Book> entry:rows.entrySet()){
            string(out,entry.getKey().toString());Book b=entry.getValue();
            string(out,b.id.toString());string(out,b.incarnation.toString());string(out,b.title);string(out,b.format);
            list(out,b.aliases);list(out,b.collections);out.writeInt(b.page);string(out,b.readerRecord);string(out,b.legacyMetadata);
            out.writeInt(b.refs.size());for(Map.Entry<String,Ref> e:b.refs.entrySet()){string(out,e.getKey());Ref r=e.getValue();string(out,r.id.toString());string(out,r.sha);string(out,r.kind);out.writeLong(r.size);}
            if(limit>0&&out.size()>limit)throw new IOException("Metadata catalog limit");
        }
    }
    private static UUID uuid(DataInputStream in)throws IOException{try{return UUID.fromString(string(in,36));}catch(IllegalArgumentException e){throw new IOException("Invalid UUID",e);}}
    private static Map<UUID,Book> books(DataInputStream in,int max)throws IOException{
        int count=in.readInt();if(count<0||count>max)throw new IOException("Catalog row limit");Map<UUID,Book> rows=new LinkedHashMap<>();
        for(int i=0;i<count;i++){
            UUID key=uuid(in),id=uuid(in),inc=uuid(in);String title=string(in,200),format=string(in,8);
            List<String> aliases=list(in,32),collections=list(in,16);int page=in.readInt();String reader=string(in,32768),metadata=string(in,32768);
            int n=in.readInt();if(n<1||n>6)throw new IOException("Reference limit");Map<String,Ref> refs=new TreeMap<>();
            for(int j=0;j<n;j++)if(refs.put(string(in,20),new Ref(uuid(in),string(in,64),string(in,24),in.readLong()))!=null)throw new IOException("Duplicate ref");
            if(rows.put(key,new Book(id,inc,title,format,aliases,collections,page,reader,metadata,refs))!=null)throw new IOException("Duplicate entry");
        }
        return rows;
    }
    static State decode(byte[] bytes)throws IOException{
        if(bytes.length>LIMIT)throw new IOException("Metadata catalog limit");
        try(DataInputStream in=new DataInputStream(new ByteArrayInputStream(bytes))){
            if(in.readInt()!=1)throw new IOException("Unknown metadata schema");long revision=in.readLong();int mode=in.readInt();if(mode<0||mode>=Mode.values().length)throw new IOException("Unknown mode");
            String digest=string(in,64);State s=new State(revision,Mode.values()[mode],digest.isEmpty()?null:digest,books(in,MAX_BOOKS),books(in,MAX_PENDING),books(in,MAX_BOOKS));
            if(in.read()!=-1)throw new IOException("Unexpected trailing bytes");return s;
        }catch(IllegalArgumentException e){throw new IOException("Damaged metadata",e);}
    }
}
