package org.brick.bookhaven.r13;
import java.io.*;import java.util.function.BooleanSupplier;
/** Owns a single sequential import grant; all control state under monitor; actual read off UI thread. */
final class ProductDriveWindowSession implements Closeable {
 static final class Ticket {final long request,offset;final int length;Ticket(long r,long o,int l){request=r;offset=o;length=l;}}
 static final class Window {final long request,offset;final byte[] bytes;final boolean eof;Window(long r,long o,byte[] b,boolean e){request=r;offset=o;bytes=b;eof=e;}}
 private final String handle;private final int generation;private final long size;private final InputStream input;private final BooleanSupplier current;
 private volatile boolean revoked;private long offset;private boolean opened,finished;private Ticket pending;private Window awaitingPost;private boolean resourcesClosed;
 ProductDriveWindowSession(String h,int g,long size,InputStream in,BooleanSupplier current){if(h==null||!h.matches("[a-f0-9]{32}")||g<0||size<1||size>ProductDriveWindowProtocol.MAX_TRANSFER||in==null||current==null)throw new IllegalArgumentException("grant");handle=h;generation=g;this.size=size;input=in;this.current=current;}
 private boolean allowed(String h,int g){return !revoked&&current.getAsBoolean()&&generation==g&&handle.equals(h);}
 synchronized long open(String h,int g)throws IOException{if(!allowed(h,g)||opened)throw new IOException("GRANT_DENIED");opened=true;return size;}
 synchronized Ticket reserve(ProductDriveWindowProtocol.Request req)throws IOException{if(!allowed(req.handle,req.generation)||!opened||finished||pending!=null||awaitingPost!=null||!"read".equals(req.op)||req.offset!=offset||req.length<1||req.length>ProductDriveWindowProtocol.MAX_WINDOW||req.length>size-offset)throw new IOException("WINDOW_DENIED");return pending=new Ticket(req.id,offset,req.length);}
 Window read(Ticket t)throws IOException{
  synchronized(this){if(revoked||!current.getAsBoolean()||pending!=t)throw new IOException("WINDOW_REVOKED");}
  byte[] bytes=new byte[t.length];int done=0;try{while(done<bytes.length){if(revoked||!current.getAsBoolean())throw new IOException("WINDOW_REVOKED");int n=input.read(bytes,done,bytes.length-done);if(n<1)throw new EOFException("INCOMPLETE_WINDOW");done+=n;}
   synchronized(this){if(revoked||!current.getAsBoolean()||pending!=t)throw new IOException("WINDOW_REVOKED");offset+=bytes.length;finished=offset==size;pending=null;return awaitingPost=new Window(t.request,t.offset,bytes,finished);}
  }catch(IOException|RuntimeException failure){close();throw failure;}
 }
 interface Poster {void post()throws Exception;}
 synchronized boolean deliver(Window w,Poster poster)throws Exception{
  if(revoked||!current.getAsBoolean()||offset!=w.offset+w.bytes.length||pending!=null||awaitingPost!=w)return false;
  try{poster.post();awaitingPost=null;return true;}catch(Exception failure){invalidate();throw failure;}
 }
 boolean finish(String h,int g)throws IOException{synchronized(this){if(!allowed(h,g)||!opened||!finished||pending!=null||awaitingPost!=null)throw new IOException("INCOMPLETE_TRANSFER");invalidate();}return true;}
 boolean cancel(String h,int g){synchronized(this){if(!allowed(h,g))return false;invalidate();}return true;}
 synchronized void invalidate(){revoked=true;pending=null;awaitingPost=null;}
 @Override public void close(){synchronized(this){invalidate();if(resourcesClosed)return;resourcesClosed=true;}try{input.close();}catch(IOException ignored){}}
}
