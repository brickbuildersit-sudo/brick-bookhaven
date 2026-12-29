package lab.bookhaven.logical;
import java.io.*;import java.nio.channels.*;import java.nio.file.*;import java.awt.image.*;import javax.imageio.*;import java.util.*;import java.util.concurrent.*;import java.util.concurrent.atomic.*;
public final class NativeReaderSessionTest{
 static final String HASH="a9e71689f1fc509a7d72d566a0fc0959872f75ac9dad3b60bb0ab9bca366fe8e";static final int SIZE=73805267;
 static void ok(boolean v,String m){if(!v)throw new AssertionError(m);}
 static final class Frame implements NativeReaderSession.Frame{
  final int n,w,h;final long bytes;final AtomicInteger disposed;Frame(int n,int w,int h,long b,AtomicInteger d){this.n=n;this.w=w;this.h=h;bytes=b;disposed=d;}
  public int ordinal(){return n;}public int width(){return w;}public int height(){return h;}public long bytes(){return bytes;}public void close(){disposed.incrementAndGet();}
 }
 static final class Auth implements NativeReaderSession.Authority{
  final Path file;final AtomicBoolean visible=new AtomicBoolean(true);final AtomicInteger opens=new AtomicInteger(),closes=new AtomicInteger(),disposed=new AtomicInteger();final List<NativeReaderSession.Phase> statuses=Collections.synchronizedList(new ArrayList<>());
  final SourceRangeSession.Owner owner=new SourceRangeSession.Owner(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),1);
  volatile boolean revision=true;volatile int saved=1;
  Auth(Path f){file=f;}
  public boolean current(){return visible.get()&&revision;}
  public NativeReaderSession.Lease openExact()throws IOException{
   if(!current())throw new IOException("OWNER");opens.incrementAndGet();
   VerifiedRangeReader r=new VerifiedRangeReader(FileChannel.open(file,StandardOpenOption.READ),()->{closes.incrementAndGet();},HASH,SIZE,()->!current());
   SourceRangeSession s=new SourceRangeSession(owner,r,x->current()&&owner.same(x),System::nanoTime);
   return new CommittedCbzReaderLease(s,owner,SIZE,()->{if(!current())throw new IOException("OWNER");});
  }
  public int initialPage(){return saved;}
  public void terminal(NativeReaderSession.Phase p)throws IOException{if(p==NativeReaderSession.Phase.READY&&!current())throw new IOException("OWNER");statuses.add(p);}
  Frame decode(int n,byte[] image,CbzPngAdmission.Dimensions d,CbzPngAdmission.Control ctl)throws IOException{
   ctl.check();BufferedImage b=ImageIO.read(new ByteArrayInputStream(image));ok(b!=null&&b.getWidth()==1600&&b.getHeight()==2400,"JVM dimensions");
   int rgb=((n*23&255)<<16)|((n*41&255)<<8)|(n*71&255),hits=0;
   for(int y=200;y<2200;y+=200){ctl.check();for(int x=200;x<1400;x+=200)if((b.getRGB(x,y)&0xffffff)==rgb)hits++;}
   ok(hits>=40,"JVM actual codec independent pixel");b.flush();return new Frame(n,d.width,d.height,(long)d.width*d.height*4,disposed);
  }
 }
 static void denied(RunnableIO f)throws Exception{try{f.run();throw new AssertionError("Unexpected accepted");}catch(IOException expected){}}
 interface RunnableIO{void run()throws Exception;}
 public static void main(String[] a)throws Exception{
  Path f=Paths.get(a[0]);Auth x=new Auth(f);NativeReaderSession<Frame> session=new NativeReaderSession<>(x,x::decode);
  ok(session.initialize(),"init");ok(x.opens.get()==1&&x.closes.get()==1,"init lease released");
  for(int n:new int[]{1,2,110,109,110}){Frame frame=session.page(n);ok(session.mayPresent(frame)&&frame.ordinal()==n,"present");session.releaseFrame();}
  ok(x.opens.get()==6&&x.closes.get()==6&&x.disposed.get()==5,"every verified fd and frame closed");ok(session.initialPage()==1,"initial");
  x.saved=110;session.cancel();ok(session.phase()==NativeReaderSession.Phase.CANCELLED,"cancel");denied(()->session.page(110));
  NativeReaderSession<Frame> reopened=new NativeReaderSession<>(x,x::decode);ok(reopened.initialPage()==110&&reopened.initialize(),"simulated host cold bookmark");
  Frame cold=reopened.page(110);ok(reopened.mayPresent(cold),"cold pixel");reopened.releaseFrame();reopened.cancel();
  System.out.println("PASS exact source and actual JVM codec page1,2,110,109,110 and reconstructed-session page110; SHA per open, local grants; not Android or persisted cold");
  Auth hidden=new Auth(f);hidden.visible.set(false);NativeReaderSession<Frame> no=new NativeReaderSession<>(hidden,hidden::decode);denied(()->no.initialize());ok(hidden.opens.get()==0,"hidden preopen");
  Auth stale=new Auth(f);NativeReaderSession<Frame> ss=new NativeReaderSession<>(stale,stale::decode);ss.initialize();stale.revision=false;denied(()->ss.page(1));ok(stale.opens.get()==1,"no new lease stale");ss.cancel();
  Auth revoked=new Auth(f);NativeReaderSession<Frame> during=new NativeReaderSession<>(revoked,(n,b,d,c)->{Frame made=revoked.decode(n,b,d,c);revoked.visible.set(false);return made;});during.initialize();denied(()->during.page(1));ok(revoked.disposed.get()==1&&revoked.opens.get()==revoked.closes.get(),"revoked result dropped and lease released");during.cancel();
  Auth bad=new Auth(f);NativeReaderSession<Frame> wrong=new NativeReaderSession<>(bad,(n,b,d,c)->new Frame(n+1,d.width,d.height,15360000,bad.disposed));wrong.initialize();denied(()->wrong.page(1));ok(bad.disposed.get()==1,"wrong ordinal disposed");wrong.cancel();
  Auth big=new Auth(f);NativeReaderSession<Frame> huge=new NativeReaderSession<>(big,(n,b,d,c)->new Frame(n,d.width,d.height,23068673,big.disposed));huge.initialize();denied(()->huge.page(1));ok(big.disposed.get()==1,"oversize disposed");huge.cancel();
  Auth active=new Auth(f);NativeReaderSession<Frame> one=new NativeReaderSession<>(active,active::decode);one.initialize();denied(()->one.page(0));denied(()->one.page(111));Frame fr=one.page(1);active.visible.set(false);ok(!one.mayPresent(fr),"late present denied");one.cancel();ok(active.disposed.get()==1,"cancel release");
  Auth liveCancel=new Auth(f);CountDownLatch started=new CountDownLatch(1),resume=new CountDownLatch(1);
  NativeReaderSession<Frame> sCancel=new NativeReaderSession<>(liveCancel,(n,b,d,c)->{started.countDown();try{if(!resume.await(10,TimeUnit.SECONDS))throw new IOException("Test deadline");}catch(InterruptedException e){throw new IOException(e);}return new Frame(n,d.width,d.height,15360000,liveCancel.disposed);});
  sCancel.initialize();ExecutorService worker=Executors.newSingleThreadExecutor();Future<Boolean> pending=worker.submit(()->{try{sCancel.page(1);return true;}catch(IOException expected){return false;}});
  ok(started.await(10,TimeUnit.SECONDS),"decode entered");liveCancel.visible.set(false);sCancel.cancel();resume.countDown();ok(!pending.get(10,TimeUnit.SECONDS),"late decode discarded");worker.shutdown();ok(liveCancel.opens.get()==liveCancel.closes.get()&&liveCancel.disposed.get()==1,"cancel closes exactly once");
  ok(sCancel.phase()==NativeReaderSession.Phase.CANCELLED,"cancel terminal");
  System.out.println("PASS hidden/stale/late revoked/wrong ordinal/oversize/invalid ordinal/cancel, concurrent live decoder cancellation and exact cleanup negatives; no native Android or physical claim");
 }
}
