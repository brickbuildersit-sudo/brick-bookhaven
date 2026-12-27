package lab.bookhaven;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.*;

public final class MediaLabTest {
    private static final String SCRIPT = Paths.get("tests/sqlite_port.py").toAbsolutePath().toString();
    private static final byte[] DATA = new byte[MediaLab.BUFFER * 3 + 17];
    static { for(int i=0;i<DATA.length;i++)DATA[i]=(byte)(i*37+11); }
    private static String hash(byte[] b)throws Exception{
        StringBuilder s=new StringBuilder();for(byte v:MessageDigest.getInstance("SHA-256").digest(b))s.append(String.format("%02x",v&255));return s.toString();
    }
    private static final class Port implements MediaLab.Catalog {
        final Path root; boolean killCommit;
        Port(Path p){root=p;}
        List<String[]> run(String command,String... args)throws IOException{
            List<String> call=new ArrayList<>(Arrays.asList("python3",SCRIPT,root.toString(),command));Collections.addAll(call,args);
            Process p=new ProcessBuilder(call).redirectErrorStream(true).start();
            ByteArrayOutputStream b=new ByteArrayOutputStream();try(InputStream in=p.getInputStream()){byte[] buf=new byte[4096];int n;while((n=in.read(buf))!=-1)b.write(buf,0,n);}
            try{if(p.waitFor()!=0)throw new IOException("SQLite adapter transaction failed: "+p.exitValue());}catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException(e);}
            List<String[]> result=new ArrayList<>();for(String s:new String(b.toByteArray(),StandardCharsets.UTF_8).split("\\R"))if(!s.isEmpty())result.add(s.split("\\t",-1));return result;
        }
        MediaLab.Entry decode(String[] r){return new MediaLab.Entry(UUID.fromString(r[0]),UUID.fromString(r[1]),r[2],r[3],Long.parseLong(r[4]),Integer.parseInt(r[5]));}
        public MediaLab.Entry entry(UUID id)throws IOException{List<String[]> a=run("entry",id.toString());return a.isEmpty()?null:decode(a.get(0));}
        public List<MediaLab.Entry> entries()throws IOException{List<MediaLab.Entry> out=new ArrayList<>();for(String[] r:run("entries"))out.add(decode(r));return out;}
        public List<MediaLab.Intent> pending()throws IOException{List<MediaLab.Intent> out=new ArrayList<>();for(String[] r:run("pending"))out.add(new MediaLab.Intent(UUID.fromString(r[0]),UUID.fromString(r[1]),r[2].equals("-")?null:UUID.fromString(r[2]),r[3],r[4],Long.parseLong(r[5])));return out;}
        private String[] args(MediaLab.Intent i){return new String[]{i.generation.toString(),i.entry.toString(),i.prior==null?"-":i.prior.toString(),i.hash,i.format,Long.toString(i.size)};}
        public void reserve(MediaLab.Intent i)throws IOException{run("reserve",args(i));}
        public void abandon(MediaLab.Intent i)throws IOException{run("abandon",args(i));}
        public void complete(MediaLab.Intent i)throws IOException{run(killCommit?"complete-kill":"complete",args(i));}
        public void close(){}
    }
    static MediaLab lab(Path root,Port port,MediaLab.Fault fault)throws IOException{return new MediaLab(root,port,MediaLab::forceDirectory,fault);}
    static void check(boolean value,String detail){if(!value)throw new AssertionError(detail);}
    static void fails(MediaLab.Work<?> call,String detail)throws Exception{try{call.run();throw new AssertionError(detail);}catch(IOException expected){}}
    static MediaLab.Source bytes(byte[] b){return ()->new ByteArrayInputStream(b);}
    static void child(String[] args)throws Exception{
        Path root=Paths.get(args[1]);UUID id=UUID.fromString(args[2]);String stop=args[3];
        Port p=new Port(root);MediaLab m=lab(root,p,phase->{if(stop.equals(phase))Runtime.getRuntime().halt(93);});
        m.importNew(id,"pdf",hash(DATA),DATA.length,bytes(DATA),()->false);
    }
    static void killTest(Path root,String phase,boolean shouldCommit)throws Exception{
        UUID id=UUID.randomUUID();Files.createDirectories(root);
        String java=Paths.get(System.getProperty("java.home"),"bin","java").toString();
        Process p=new ProcessBuilder(java,"-cp",System.getProperty("java.class.path"),MediaLabTest.class.getName(),"child",root.toString(),id.toString(),phase).inheritIO().start();
        check(p.waitFor()==93,"Child did not halt at "+phase);
        Port reopened=new Port(root);MediaLab m=lab(root,reopened,x->{});
        m.recover();m.recover();
        MediaLab.Entry e=reopened.entry(id);check((e!=null)==shouldCommit,"Wrong recovery for "+phase);
        if(shouldCommit)check(Boolean.TRUE.equals(m.audit().get(id)),"Verified bytes absent "+phase);
        else check(reopened.pending().size()==1,"Pending intent lost "+phase);
    }
    static void run(Path root)throws Exception{
        for(String p:Arrays.asList("reserved","chunk","staged","rename-before-directory-sync","renamed","committed"))
            killTest(root.resolve(p),p,!p.equals("reserved")&&!p.equals("chunk"));
        Path capacityRoot=root.resolve("capacity");Files.createDirectories(capacityRoot);
        Port capacityPort=new Port(capacityRoot);
        UUID noCapacity=UUID.randomUUID();
        MediaLab.Source mustNotOpen=()->{throw new AssertionError("Probe failed after source open");};
        for(MediaLab.SpaceProbe probe:Arrays.asList((MediaLab.SpaceProbe)dir->0L,dir->-1L,dir->{throw new IOException("Cannot probe");})){
            MediaLab boundedCapacity=new MediaLab(capacityRoot,capacityPort,MediaLab::forceDirectory,x->{},probe);
            fails(()->boundedCapacity.importNew(noCapacity,"pdf",hashUnchecked(DATA),DATA.length,mustNotOpen,()->false),"Unavailable space accepted");
            check(capacityPort.entry(noCapacity)==null&&capacityPort.pending().isEmpty(),"Probe failure reserved metadata");
        }
        Path shared=root.resolve("shared");Files.createDirectories(shared);
        Port p=new Port(shared);MediaLab m=lab(shared,p,x->{});
        UUID id=UUID.randomUUID(),alias=UUID.randomUUID();
        MediaLab.Entry original=m.importNew(id,"pdf",hash(DATA),DATA.length,bytes(DATA),()->false);
        p.run("page",id.toString(),"17");p.run("share",id.toString(),alias.toString());
        check(m.audit().values().stream().allMatch(v->v),"Shared source unreadable");
        // Fault injection only on synthetic lab-owned file. No production deletion code.
        Path old=shared.resolve("media").resolve(original.generation+".bin");Files.delete(old);
        check(!m.audit().get(id)&&!m.audit().get(alias),"Missing shared media not detected");
        fails(()->m.importNew(UUID.randomUUID(),"pdf",hashUnchecked(DATA),DATA.length,bytes(DATA),()->false),"Read-only guard bypassed");
        byte[] wrong=DATA.clone();wrong[0]^=1;
        fails(()->m.repair(id,bytes(wrong),()->false),"Wrong hash repair accepted");
        check(p.entry(id).generation.equals(original.generation)&&p.entry(id).page==17,"Failed repair changed identity");
        MediaLab.Entry repaired=m.repair(id,bytes(DATA),()->false);
        check(repaired.id.equals(id)&&repaired.page==17&&!repaired.generation.equals(original.generation),"Repair identity/page drift");
        check(m.audit().get(id)&&!m.audit().get(alias),"Repair overwrote shared alias generation");
        MediaLab.Entry repairedAlias=m.repair(alias,bytes(DATA),()->false);
        check(m.audit().values().stream().allMatch(v->v),"Both refs not recovered");
        check(!repaired.generation.equals(repairedAlias.generation),"Generation reused");
        m.recover();check(p.entry(id).generation.equals(repaired.generation),"Stale intent modified repaired reference");
        UUID interrupted=UUID.randomUUID();p.killCommit=true;
        fails(()->m.importNew(interrupted,"pdf",hashUnchecked(DATA),DATA.length,bytes(DATA),()->false),"Killed SQL transaction reported success");
        check(p.entry(interrupted)==null,"Partial SQL commit changed ref");
        p.killCommit=false;m.recover();check(m.audit().get(interrupted),"Renamed bytes not recovered after SQLite rollback");
        UUID tooLarge=UUID.randomUUID();
        fails(()->m.importNew(tooLarge,"txt",hashUnchecked(DATA),1_000_001,bytes(DATA),()->false),"Format quota bypass");
        check(p.entry(tooLarge)==null,"Oversize modified ref");
        UUID cancelled=UUID.randomUUID();
        fails(()->m.importNew(cancelled,"pdf",hashUnchecked(DATA),DATA.length,bytes(DATA),()->true),"Cancelled import accepted");
        check(p.entry(cancelled)==null,"Cancelled committed ref");
        UUID afterFull=UUID.randomUUID();
        java.util.concurrent.atomic.AtomicInteger requests=new java.util.concurrent.atomic.AtomicInteger();
        fails(()->m.importNew(afterFull,"txt",hashUnchecked(DATA),DATA.length,bytes(DATA),()->requests.incrementAndGet()==6),"Midstream cancellation accepted");
        m.recover();check(p.entry(afterFull)==null,"Cancelled complete bytes resurrected");
        UUID diskFull=UUID.randomUUID();
        MediaLab badDisk=lab(shared,new Port(shared),phase->{if(phase.equals("chunk"))throw new IOException("simulated ENOSPC");});
        fails(()->badDisk.importNew(diskFull,"pdf",hashUnchecked(DATA),DATA.length,bytes(DATA),()->false),"Injected ENOSPC committed");
        m.recover();check(p.entry(diskFull)==null,"Partial file became visible");
        // Two callers same identity: the shared lock and catalog allow one winner.
        UUID race=UUID.randomUUID();ExecutorService pool=Executors.newFixedThreadPool(2);
        Callable<Boolean> attempt=()->{try{lab(shared,new Port(shared),x->{}).importNew(race,"pdf",hash(DATA),DATA.length,bytes(DATA),()->false);return true;}catch(IOException e){return false;}};
        Future<Boolean> a=pool.submit(attempt),b=pool.submit(attempt);check(a.get()!=b.get(),"Race not exclusive");pool.shutdown();
        check(m.audit().get(race),"Race winner damaged");
        // Stream 120 MiB under 32 MiB heap; deliberately only a synthetic byte source.
        Path bigRoot=root.resolve("bounded");Files.createDirectories(bigRoot);
        final long length=120L*1024*1024;
        final byte[] zeros=new byte[MediaLab.BUFFER];MessageDigest md=MessageDigest.getInstance("SHA-256");
        for(long n=0;n<length;n+=zeros.length)md.update(zeros);
        StringBuilder expected=new StringBuilder();for(byte v:md.digest())expected.append(String.format("%02x",v&255));
        MediaLab.Source stream=()->new InputStream(){long remains=length;
            @Override public int read(){if(remains==0)return -1;remains--;return 0;}
            @Override public int read(byte[] b,int off,int len){if(remains==0)return -1;int n=(int)Math.min(remains,len);Arrays.fill(b,off,off+n,(byte)0);remains-=n;return n;}
        };
        long start=System.nanoTime();MediaLab bounded=lab(bigRoot,new Port(bigRoot),x->{});UUID bigId=UUID.randomUUID();
        bounded.importNew(bigId,"cbz",expected.toString(),length,stream,()->false);
        check(bounded.audit().get(bigId),"Large stream failed verification");
        System.out.println("120 MiB synthetic byte stream + final audit elapsed ms="+((System.nanoTime()-start)/1_000_000)+", max Java heap="+Runtime.getRuntime().maxMemory());
        System.out.println("PASS real desktop file+SQLite: six process kills; SQL transaction process kill rollback/recovery; shared missing refs; hash-exact repair same UUID/page; stale intent quarantine; oversize/cancel/race negatives.");
    }
    static String hashUnchecked(byte[] a){try{return hash(a);}catch(Exception e){throw new AssertionError(e);}}
    public static void main(String[] args)throws Exception{if(args[0].equals("child"))child(args);else run(Paths.get(args[0]));}
}
