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
        UUID collected;int entryCalls,enumerations;
        public MediaLab.Entry entry(UUID id){entryCalls++;return entries.get(id);}
        public List<MediaLab.Entry> entries(){enumerations++;return new ArrayList<>(entries.values());}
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
    private static void interruptedRepair()throws Exception{
        for(String phase:Arrays.asList("chunk","renamed")){
            Path dir=Files.createTempDirectory("bh-repair-replay-");Port port=new Port();UUID entry=UUID.randomUUID(),prior=UUID.randomUUID();
            port.entries.put(entry,new MediaLab.Entry(entry,prior,hash(),"txt",DATA.length,2));
            MediaLab.Source source=()->new ByteArrayInputStream(DATA);
            MediaLab fault=new MediaLab(dir,port,p->{},p->{if(phase.equals(p))throw new IOException("Injected "+p);});
            deny(()->fault.repair(entry,source,()->false),"Injected");
            MediaLab.Intent pending=port.pending().get(0);
            MediaLab reopened=new MediaLab(dir,port,p->{},p->{});
            deny(()->reopened.repair(entry,()->new ByteArrayInputStream(new byte[]{9,9,9,9}),()->false),"Repair source mismatch");
            check(port.pending().size()==1&&port.entry(entry).generation.equals(prior));
            MediaLab.Entry done=reopened.repair(entry,source,()->false);
            check(done.generation.equals(pending.generation)&&port.pending().isEmpty()&&reopened.audit().get(entry));
        }
        System.out.println("PASS exact repair replay, prior generation witness and wrong-source denial");
    }
    private static void verifyOne()throws Exception{
        Path dir=Files.createTempDirectory("bh-exact-audit-");Port port=new Port();
        MediaLab engine=new MediaLab(dir,port,p->{},p->{});
        UUID id=UUID.randomUUID(),alias=UUID.randomUUID(),other=UUID.randomUUID();String digest=hash();
        MediaLab.Source source=()->new ByteArrayInputStream(DATA);
        MediaLab.Entry first=engine.importNew(id,"txt",digest,DATA.length,source,()->false);
        MediaLab.Entry second=engine.importNew(other,"txt",digest,DATA.length,source,()->false);
        port.entries.put(alias,new MediaLab.Entry(alias,first.generation,digest,"txt",DATA.length,0));
        int count=port.entryCalls,scans=port.enumerations;
        check(engine.verifyEntry(id,"txt",digest,DATA.length));
        check(port.entryCalls==count+1&&port.enumerations==scans);
        check(engine.verifyEntry(alias,"txt",digest,DATA.length));
        check(!engine.verifyEntry(UUID.randomUUID(),"txt",digest,DATA.length));
        check(!engine.verifyEntry(id,"pdf",digest,DATA.length));
        check(!engine.verifyEntry(id,"txt",digest,DATA.length+1));
        check(!engine.verifyEntry(id,"txt","aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",DATA.length));
        Path file=dir.resolve("media").resolve(first.generation+".bin");
        Files.write(file,new byte[]{1,2,3,9},StandardOpenOption.TRUNCATE_EXISTING); // same size, different content
        check(!engine.verifyEntry(id,"txt",digest,DATA.length)&&!engine.verifyEntry(alias,"txt",digest,DATA.length));
        check(engine.verifyEntry(other,"txt",digest,DATA.length)); // unrelated exact verification remains valid
        check(port.enumerations==scans); // no catalog scans even on failures
        deny(()->engine.importNew(UUID.randomUUID(),"txt",digest,DATA.length,source,()->false),"Read-only: missing");
        Files.delete(file); // synthetic fixture only
        check(!engine.verifyEntry(id,"txt",digest,DATA.length)&&!engine.verifyEntry(alias,"txt",digest,DATA.length));
        MediaLab.Entry repaired=engine.repair(id,source,()->false);
        check(!repaired.generation.equals(first.generation)&&engine.verifyEntry(id,"txt",digest,DATA.length));
        check(!engine.verifyEntry(alias,"txt",digest,DATA.length));
        port.collected=second.generation;
        check(!engine.verifyEntry(other,"txt",digest,DATA.length)); // even when collected bytes are still present
        check(engine.audit().get(id)&&!engine.audit().get(alias)&&!engine.audit().get(other));
        System.out.println("PASS exact one-row audit, no enumeration, full SHA tamper, missing, shared, repair, collected and global health guard");
    }
    public static void main(String[] args)throws Exception{
        verifyOne();
        interruptedRepair();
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
