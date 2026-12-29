package lab.bookhaven.logical;
import java.io.*;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import java.nio.*;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

/** Pure-JVM owner/lease boundaries; no Android/process lifecycle claim. */
public final class NativeCbzAdmissionTaskTest{
 static final UUID NAV=UUID.randomUUID(),REQ=UUID.randomUUID();
 static final NativeCbzAdmissionTask.Owner OWNER=owner(NAV,REQ,7,NativeCbzAdmissionTask.SHA);
 static NativeCbzAdmissionTask.Owner owner(UUID n,UUID r,long rev,String sha){return new NativeCbzAdmissionTask.Owner(n,r,rev,sha,NativeCbzAdmissionTask.FINGERPRINT,NativeCbzAdmissionTask.SIZE);}
 static void check(boolean x){if(!x)throw new AssertionError();}
 interface Action{void run()throws Exception;}
 static int negative;
 static void denied(Action a)throws Exception{try{a.run();throw new AssertionError("Accepted denied task");}catch(IOException expected){negative++;}}
 static final class Lease implements NativeCbzAdmissionTask.Lease {
  final FileChannel f;final long size;final AtomicInteger closes=new AtomicInteger();final AtomicInteger reads=new AtomicInteger();volatile boolean block;final CountDownLatch entered=new CountDownLatch(1),release=new CountDownLatch(1);
  Lease(Path p)throws IOException{f=FileChannel.open(p,StandardOpenOption.READ);size=f.size();}
  public long size(){return size;}
  public byte[] read(long pos,int n)throws IOException{reads.incrementAndGet();if(block){entered.countDown();try{if(!release.await(5,TimeUnit.SECONDS))throw new IOException("TEST_TIMEOUT");}catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException(e);}}if(closes.get()!=0)throw new IOException("LEASE_CLOSED");ByteBuffer b=ByteBuffer.allocate(n);while(b.hasRemaining()){int m=f.read(b,pos+b.position());if(m<=0)throw new EOFException();}return b.array();}
  public void close()throws IOException{if(closes.incrementAndGet()!=1)throw new IOException("DOUBLE_CLOSE");try{f.close();}finally{release.countDown();}}
 }
 static class Decoder implements NativeCbzAdmissionTask.PixelDecoder {
  int pages;volatile boolean block;final CountDownLatch entered=new CountDownLatch(1),release=new CountDownLatch(1);
  public int verifiedPages(){return pages;}
  public CbzPngAdmission.Dimensions decode(byte[] data,CbzPngAdmission.Dimensions expected,CbzPngAdmission.Control ctl)throws IOException{
   ctl.check();if(block){entered.countDown();try{if(!release.await(5,TimeUnit.SECONDS))throw new IOException("TEST_TIMEOUT");}catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException(e);}}
   ctl.check();BufferedImage img=ImageIO.read(new ByteArrayInputStream(data));if(img==null)throw new IOException("CODEC");
   try{int p=pages+1,rgb=((p*23&255)<<16)|((p*41&255)<<8)|(p*71&255);int hit=0;for(int y=200;y<2200;y+=200)for(int x=200;x<1400;x+=200)if((img.getRGB(x,y)&0xffffff)==rgb)hit++;check(hit>=40);pages++;return new CbzPngAdmission.Dimensions(img.getWidth(),img.getHeight());}finally{img.flush();}
  }
 }
 static void asyncCancel(Path source,boolean duringDecoder)throws Exception{
  Lease l=new Lease(source);Decoder d=new Decoder();l.block=!duringDecoder;d.block=duringDecoder;NativeCbzAdmissionTask task=new NativeCbzAdmissionTask(OWNER,l,x->true,d);
  AtomicReference<Throwable> error=new AtomicReference<>();Thread thread=new Thread(()->{try{task.run(OWNER);}catch(Throwable ex){error.set(ex);}});thread.start();
  check((duringDecoder?d.entered:l.entered).await(5,TimeUnit.SECONDS));task.cancel();d.release.countDown();thread.join(6000);
  check(!thread.isAlive()&&error.get() instanceof IOException&&task.status(OWNER)==NativeCbzAdmissionTask.State.CANCELLED&&l.closes.get()==1&&d.pages==0);
  denied(()->task.take(OWNER));task.cancel();check(l.closes.get()==1);
 }
 public static void main(String[] args)throws Exception{
  Path source=Path.of(args[0]);Lease invalid=new Lease(source);denied(()->new NativeCbzAdmissionTask(owner(NAV,REQ,7,"wrong"),invalid,x->true,new Decoder()));check(invalid.closes.get()==1);
  Lease l=new Lease(source);Decoder d=new Decoder();AtomicBoolean allowed=new AtomicBoolean(true);NativeCbzAdmissionTask task=new NativeCbzAdmissionTask(OWNER,l,x->allowed.get(),d);
  denied(()->task.run(owner(UUID.randomUUID(),REQ,7,NativeCbzAdmissionTask.SHA)));denied(()->task.run(owner(NAV,UUID.randomUUID(),7,NativeCbzAdmissionTask.SHA)));denied(()->task.run(owner(NAV,REQ,8,NativeCbzAdmissionTask.SHA)));denied(()->task.take(OWNER));check(l.reads.get()==0);
  task.run(OWNER);check(task.status(OWNER)==NativeCbzAdmissionTask.State.READY&&d.pages==110&&l.closes.get()==0);
  denied(()->task.run(OWNER));denied(()->task.take(owner(NAV,REQ,8,NativeCbzAdmissionTask.SHA)));NativeCbzAdmissionTask.Receipt r=task.take(OWNER);
  check(r.owner.same(OWNER)&&r.pixelPages==110&&NativeCbzAdmissionTask.DIRECTORY.equals(r.directoryDigest)&&task.status(OWNER)==NativeCbzAdmissionTask.State.TAKEN);
  denied(()->task.take(OWNER));task.cancel();check(l.closes.get()==0);l.close();check(l.closes.get()==1);
  Lease stale=new Lease(source);NativeCbzAdmissionTask revoked=new NativeCbzAdmissionTask(OWNER,stale,x->false,new Decoder());denied(()->revoked.run(OWNER));check(stale.reads.get()==0&&stale.closes.get()==1);
  Lease ready=new Lease(source);AtomicBoolean gate=new AtomicBoolean(true);NativeCbzAdmissionTask staleReady=new NativeCbzAdmissionTask(OWNER,ready,x->gate.get(),new Decoder());staleReady.run(OWNER);gate.set(false);denied(()->staleReady.take(OWNER));check(ready.closes.get()==1&&staleReady.status(OWNER)==NativeCbzAdmissionTask.State.FAILED);
  Lease before=new Lease(source);NativeCbzAdmissionTask stopped=new NativeCbzAdmissionTask(OWNER,before,x->true,new Decoder());stopped.cancel();denied(()->stopped.run(OWNER));check(before.reads.get()==0&&before.closes.get()==1);
  asyncCancel(source,false);asyncCancel(source,true);
  System.out.println("PASS actual 110-page owner-bound exact receipt, one-use lease transfer and "+negative+" wrong owner/revision/replay/cancel/revoke/retired negatives; cancel during read and before decode completion closes exactly once");
 }
}
