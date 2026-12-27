package lab.bookhaven.logical;
import lab.bookhaven.MediaLab;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;

/** Desktop hook regression, not Android Bitmap or JsonReader validation. */
public final class ProfilePolicyTest {
    static class Catalog implements MediaLab.Catalog {
        final Map<UUID,MediaLab.Entry> entries=new HashMap<>();final Map<UUID,MediaLab.Intent> pending=new HashMap<>();
        public MediaLab.Entry entry(UUID id){return entries.get(id);}
        public List<MediaLab.Entry> entries(){return new ArrayList<>(entries.values());}
        public List<MediaLab.Intent> pending(){return new ArrayList<>(pending.values());}
        public void reserve(MediaLab.Intent i){pending.put(i.generation,i);}
        public void abandon(MediaLab.Intent i){pending.remove(i.generation);}
        public void complete(MediaLab.Intent i){entries.put(i.entry,new MediaLab.Entry(i.entry,i.generation,i.hash,i.format,i.size,0));pending.remove(i.generation);}
        public void close(){}
    }
    static String hash(byte[] bytes)throws Exception{StringBuilder out=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))out.append(String.format("%02x",b&255));return out.toString();}
    static void check(boolean value){if(!value)throw new AssertionError();}
    static void run(Path root,boolean valid,String phase)throws Exception{
        Catalog db=new Catalog();byte[] bytes={(byte)(valid?1:2)};UUID id=UUID.randomUUID();int[] count={0};
        MediaLab.ProfilePolicy p=new MediaLab.ProfilePolicy(){
            public long limit(String type){return type.equals("image/png")?8:0;}
            public void validate(MediaLab.Intent i,Path file)throws IOException{count[0]++;if(Files.readAllBytes(file)[0]!=1)throw new IOException("Synthetic rejected");}
        };
        MediaLab first=new MediaLab(root,db,MediaLab::forceDirectory,x->{if(phase.equals(x))throw new IOException("Simulated interruption");},x->Long.MAX_VALUE,p);
        try{first.importNew(id,"image/png",hash(bytes),1,()->new ByteArrayInputStream(bytes),()->false);if(!phase.equals("none"))throw new AssertionError();}catch(IOException expected){}
        MediaLab later=new MediaLab(root,db,MediaLab::forceDirectory,x->{},x->Long.MAX_VALUE,p);
        later.recover();later.recover();check((db.entry(id)!=null)==valid);check(count[0]>=1);
    }
    public static void main(String[] args)throws Exception{
        Path base=Paths.get(args[0]);run(base.resolve("bad-staged"),false,"staged");run(base.resolve("bad-normal"),false,"none");run(base.resolve("good-staged"),true,"staged");run(base.resolve("good-renamed"),true,"renamed");
        check(new MediaLab(base.resolve("default"),new Catalog(),MediaLab::forceDirectory,x->{}).audit().isEmpty());
        try{new MediaLab(base.resolve("default2"),new Catalog(),MediaLab::forceDirectory,x->{},x->Long.MAX_VALUE).importNew(UUID.randomUUID(),"image/png",hash(new byte[]{1}),1,()->new ByteArrayInputStream(new byte[]{1}),()->false);throw new AssertionError();}catch(IOException expected){}
        System.out.println("PASS derived policy normal/recovery (valid and hostile), default denies derived");
    }
}
