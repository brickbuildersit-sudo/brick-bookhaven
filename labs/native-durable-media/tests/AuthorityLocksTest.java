package lab.bookhaven;

import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;

/** Actual separate JVM/kernel locks, not a mock mutex. */
public final class AuthorityLocksTest {
    private static final UUID MEDIA=UUID.fromString("6b579a15-6e98-406f-9646-93314df617aa");
    private static void check(boolean ok,String reason){if(!ok)throw new AssertionError(reason);}
    private static Process child(Path root,String mode)throws IOException{
        String executable=Paths.get(System.getProperty("java.home"),"bin","java").toString();
        return new ProcessBuilder(executable,"-cp",System.getProperty("java.class.path"),AuthorityLocksTest.class.getName(),root.toString(),mode).redirectErrorStream(true).start();
    }
    private static void denied(Path root)throws IOException{
        try(GenerationLease ignored=GenerationLease.acquire(root,MEDIA,false)){throw new AssertionError("Exclusive unexpectedly acquired");}
        catch(IOException expected){ }
    }
    private static void awaitLine(Process child,String expected)throws Exception{
        java.util.concurrent.ExecutorService reader=java.util.concurrent.Executors.newSingleThreadExecutor();
        try{String line=reader.submit(()->new BufferedReader(new InputStreamReader(child.getInputStream())).readLine()).get(10,TimeUnit.SECONDS);check(expected.equals(line),"Child: "+line);}
        finally{reader.shutdownNow();}
    }
    private static void childMode(Path root,String mode)throws Exception{
        if(mode.equals("deny")){denied(root);System.out.println("DENIED");return;}
        if(mode.equals("read")){try(GenerationLease ignored=GenerationLease.acquire(root,MEDIA,true)){System.out.println("READ_HELD");System.out.flush();Thread.sleep(60000);}return;}
        LogicalOperationLock.run(root,()->{System.out.println("LOGICAL_HELD");System.out.flush();if(mode.equals("hold"))Thread.sleep(60000);return null;});
    }
    public static void main(String[] args)throws Exception{
        if(args.length>0){childMode(Paths.get(args[0]),args[1]);return;}
        Path root=Files.createTempDirectory("bh-authority-locks-");
        try(GenerationLease read=GenerationLease.acquire(root,MEDIA,true)){
            denied(root);Process exclusive=child(root,"deny");
            try{awaitLine(exclusive,"DENIED");check(exclusive.waitFor(10,TimeUnit.SECONDS)&&exclusive.exitValue()==0,"Denied child");}
            finally{exclusive.destroyForcibly();}
        }
        Process reader=child(root,"read");
        try{awaitLine(reader,"READ_HELD");denied(root);}
        finally{reader.destroyForcibly();check(reader.waitFor(10,TimeUnit.SECONDS),"Reader kill");}
        boolean released=false;long releaseStart=System.nanoTime();for(int attempt=0;attempt<100&&!released;attempt++){try(GenerationLease free=GenerationLease.acquire(root,MEDIA,false)){released=true;}catch(IOException stillClosing){Thread.sleep(20);}}check(released,"Kernel lease not released after confirmed process death");System.out.println("Observed release ms="+TimeUnit.NANOSECONDS.toMillis(System.nanoTime()-releaseStart));
        LogicalOperationLock.run(root,()->{try{LogicalOperationLock.run(root,()->null);throw new AssertionError("Nested logical lock");}catch(IOException expected){return null;}});
        Process holder=child(root,"hold"),waiter=null;
        try{
            awaitLine(holder,"LOGICAL_HELD");waiter=child(root,"logical");Thread.sleep(300);
            check(waiter.isAlive()&&waiter.getInputStream().available()==0,"Competing logical writer bypass");
            holder.destroyForcibly();check(holder.waitFor(10,TimeUnit.SECONDS),"Holder kill");
            awaitLine(waiter,"LOGICAL_HELD");check(waiter.waitFor(10,TimeUnit.SECONDS)&&waiter.exitValue()==0,"Waiter acquisition after death");
        }finally{holder.destroyForcibly();if(waiter!=null)waiter.destroyForcibly();}
        System.out.println("PASS cross-process generation leases and logical writer exclusion, process death releases both");
    }
}
