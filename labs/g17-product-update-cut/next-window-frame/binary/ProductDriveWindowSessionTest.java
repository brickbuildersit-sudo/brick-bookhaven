package org.brick.bookhaven.r13;
import java.io.*;import java.util.concurrent.*;import java.util.concurrent.atomic.AtomicBoolean;
public class ProductDriveWindowSessionTest {
 static final String N="12345678-1234-abcd-1234-123456789abc",H="0123456789abcdef0123456789abcdef";
 static String q(long id,String op,String h,int gen,long at,int len){return "{\"nav\":\""+N+"\",\"id\":"+id+",\"op\":\""+op+"\",\"handle\":\""+h+"\",\"generation\":"+gen+",\"offset\":"+at+",\"length\":"+len+"}";}
 static ProductDriveWindowProtocol.Request r(long id,long off,int len){return ProductDriveWindowProtocol.parse(q(id,"read",H,5,off,len),N,0);}
 static void ck(boolean v){if(!v)throw new AssertionError();}
 interface Action{void run()throws Exception;}
 static void deny(Action f)throws Exception{try{f.run();throw new AssertionError("unexpected acceptance");}catch(IOException expected){}}
 public static void main(String[] a)throws Exception{
  ck(ProductDriveWindowProtocol.parse(q(1,"open",H,5,0,0),N,0)!=null);ck(r(2,0,524288)!=null);ck(r(2,0,524289)==null);ck(ProductDriveWindowProtocol.parse(q(1,"open",H,5,0,1),N,0)==null);ck(ProductDriveWindowProtocol.parse(q(1,"open",H,5,0,0),N,1)==null);ck(ProductDriveWindowProtocol.parse(q(1,"open",H,5,0,0).replace(N,N.replace('a','f')),N,0)==null);ck(ProductDriveWindowProtocol.parse(q(1,"open",H,5,0,0).replace("\"id\":1","\"id\":1,\"id\":2"),N,0)==null);ck(ProductDriveWindowProtocol.parse(q(1,"open","/__native_drive/abc",5,0,0),N,0)==null);
  AtomicBoolean lease=new AtomicBoolean(true);ProductDriveWindowSession s=new ProductDriveWindowSession(H,5,6,new ByteArrayInputStream(new byte[]{1,2,3,4,5,6}),lease::get);
  deny(()->s.reserve(r(1,0,3)));deny(()->s.open(H,6));deny(()->s.open("00000000000000000000000000000000",5));ck(s.open(H,5)==6);deny(()->s.open(H,5));deny(()->s.reserve(r(2,1,2)));
  ProductDriveWindowSession.Ticket t=s.reserve(r(2,0,3));deny(()->s.reserve(r(3,0,3)));ProductDriveWindowSession.Window w=s.read(t);ck(w.bytes[0]==1&&!w.eof&&s.readyToPost(w));deny(()->s.reserve(r(3,3,3)));s.completePost(w);ck(!s.readyToPost(w));deny(()->s.finish(H,5));
  ProductDriveWindowSession.Window tail=s.read(s.reserve(r(3,3,3)));ck(tail.eof&&tail.bytes[2]==6);byte[] frame=DriveWindowHeader.encode(N,H,tail.request,5,tail.offset,tail.bytes,true);ck(frame.length==67&&frame[0]=='B'&&frame[64]==4);s.completePost(tail);ck(s.finish(H,5));deny(()->s.open(H,5));s.close();
  lease.set(true);ProductDriveWindowSession s2=new ProductDriveWindowSession(H,5,3,new ByteArrayInputStream(new byte[]{1,2,3}),lease::get);s2.open(H,5);ProductDriveWindowSession.Window w2=s2.read(s2.reserve(r(1,0,3)));lease.set(false);ck(!s2.readyToPost(w2));deny(()->s2.completePost(w2));s2.close();
  lease.set(true);CountDownLatch begin=new CountDownLatch(1),release=new CountDownLatch(1);InputStream blocked=new InputStream(){public int read(){return 0;}public int read(byte[] b,int off,int n)throws IOException{begin.countDown();try{release.await();}catch(InterruptedException e){throw new IOException(e);}b[off]=1;return 1;}public void close(){release.countDown();}};ProductDriveWindowSession s3=new ProductDriveWindowSession(H,5,2,blocked,lease::get);s3.open(H,5);ProductDriveWindowSession.Ticket t3=s3.reserve(r(1,0,2));ExecutorService ex=Executors.newSingleThreadExecutor();Future<Boolean> escaped=ex.submit(()->{try{s3.read(t3);return true;}catch(IOException e){return false;}});ck(begin.await(2,TimeUnit.SECONDS));s3.invalidate();release.countDown();ck(!escaped.get(2,TimeUnit.SECONDS));s3.close();ex.shutdown();
  ProductDriveWindowSession s4=new ProductDriveWindowSession(H,5,3,new ByteArrayInputStream(new byte[]{1}),()->true);s4.open(H,5);deny(()->s4.read(s4.reserve(r(1,0,3))));deny(()->s4.open(H,5));s4.close();
  System.out.println("PASS bounded window protocol, one in-flight until post ACK, wrong handle/gen/offset, duplicate open, revoke before post and during blocked read, truncated data (JVM)");
 }
}
