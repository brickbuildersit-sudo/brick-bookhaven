package lab.bookhaven;
import java.io.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;

/** Exact missing/collected distinction. In-memory catalog; actual synthetic files. */
public final class CollectedHealthTest {
    private static final byte[] DATA={1,2,3,4};
    private static String hash()throws Exception{StringBuilder s=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(DATA))s.append(String.format("%02x",b&255));return s.toString();}
    private static final class Port implements MediaLab.Catalog{
        final Map<UUID,MediaLab.Entry> entries=new LinkedHashMap<>();final Map<UUID,MediaLab.Intent> pending=new LinkedHashMap<>();
        UUID collected;
        public MediaLab.Entry entry(UUID id){return entries.get(id);}
        public List<MediaLab.Entry> entries(){return new ArrayList<>(entries.values());}
        public List<MediaLab.Intent> pending(){return new ArrayList<>(pending.values());}
        public boolean intentionallyCollected(MediaLab.Entry e){return e.generation.equals(collected);}
        public void reserve(MediaLab.Intent i){pending.put(i.generation,i);}
        public void abandon(MediaLab.Intent i){pending.remove(i.generation);}
        public void complete(MediaLab.Intent i){entries.put(i.entry,new MediaLab.Entry(i.entry,i.generation,i.hash,i.format,i.size,0));pending.remove(i.generation);}
        public void close(){}
    }
    private static void deny(MediaLab.Work<?> task,String expected)throws Exception{
        try{task.run();throw new AssertionError("Unexpected success");}catch(IOException failure){if(!failure.getMessage().contains(expected))throw failure;}
    }
    private static void check(boolean ok){if(!ok)throw new AssertionError();}
    public static void main(String[] args)throws Exception{
        Path dir=Files.createTempDirectory("bh-collected-health-");Port port=new Port();UUID old=UUID.randomUUID(),gen=UUID.randomUUID(),fresh=UUID.randomUUID();
        port.entries.put(old,new MediaLab.Entry(old,gen,hash(),"txt",DATA.length,2));
        String digest=hash();MediaLab engine=new MediaLab(dir,port,p->{},p->{});MediaLab.Source source=()->new ByteArrayInputStream(DATA);
        deny(()->engine.importNew(fresh,"txt",digest,DATA.length,source,()->false),"Read-only: missing");
        check(port.entry(fresh)==null);port.collected=gen;
        engine.importNew(fresh,"txt",digest,DATA.length,source,()->false);
        check(!engine.audit().get(old)&&engine.audit().get(fresh));
        deny(()->engine.repair(old,source,()->false),"No missing generation");
        Files.write(dir.resolve("media").resolve(gen+".bin"),DATA,StandardOpenOption.CREATE_NEW);
        check(!engine.audit().get(old));
        deny(()->engine.importNew(UUID.randomUUID(),"txt",digest,DATA.length,source,()->false),"Collected generation reappeared");
        System.out.println("PASS absent unproven denies, exact done marker permits new identity, old remains unreadable/unrepairable, reappearance denies");
    }
}
