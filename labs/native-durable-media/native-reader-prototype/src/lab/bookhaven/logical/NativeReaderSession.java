package lab.bookhaven.logical;
import java.io.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
/**
 * Isolated native reader core. A host MUST establish current visible intent
 * independently of bridge and own direct cancellation. No new grants or TTL.
 * Every page opens a fresh exact verified source lease before decoding.
 */
public final class NativeReaderSession<F extends NativeReaderSession.Frame> implements AutoCloseable {
 public enum Phase {OPENING,READY,FAILED,CANCELLED,INTERRUPTED}
 public interface Frame extends AutoCloseable {int ordinal();int width();int height();long bytes();void close();}
 public interface Lease extends CbzPngAdmission.Source,AutoCloseable {void close()throws IOException;}
 public interface Authority {
  boolean current()throws IOException;
  Lease openExact()throws IOException;
  int initialPage();
  default void commitPosition(int ordinal)throws IOException{}
  void terminal(Phase phase)throws IOException; // host-owned exact same-DB CAS adapter, no capability
 }
 public interface Decoder<F extends Frame>{F decode(int ordinal,byte[] image,CbzPngAdmission.Dimensions bounds,CbzPngAdmission.Control control)throws IOException;}
 private static final int PAGE_LIMIT=22*1024*1024;
 private static final String DIRECTORY="58ab1c00cc70a39c7938f06f89c627f9e45171b92a3a442056c09d329cfeb9a7",CENTRAL="1fe3957e5da05ac9c139404272e725c88c1b6d0570d6ce68b50d8fe2949328bd";
 private final Authority auth;private final Decoder<F> decoder;private final AtomicBoolean cancelled=new AtomicBoolean(),busy=new AtomicBoolean();
 private volatile Phase phase=Phase.OPENING;private volatile F displayed;private volatile Lease lease;
 public NativeReaderSession(Authority authority,Decoder<F> codec){auth=Objects.requireNonNull(authority);decoder=Objects.requireNonNull(codec);}
 public Phase phase(){return phase;}
 public int initialPage(){int p=auth.initialPage();return p>=1&&p<=110?p:1;}
 private void current()throws IOException{if(cancelled.get()||!auth.current())throw new IOException("READER_OWNER");}
 private CbzPngAdmission.ReaderIndex index(Lease src)throws IOException{
  current();CbzPngAdmission.require(src.size()==73805267,"READER_SOURCE_SIZE");
  CbzPngAdmission.ReaderIndex ix=new CbzPngAdmission(src,(p,d,c)->{throw new IOException("No admission decode");},this::current).readerIndex();
  CbzPngAdmission.require(ix.pages==110&&ix.entries==111&&DIRECTORY.equals(ix.directoryDigest)&&CENTRAL.equals(ix.centralDigest),"READER_INDEX_IDENTITY");current();return ix;
 }
 private Lease open()throws IOException{
  current();Lease src=auth.openExact();
  synchronized(this){if(cancelled.get()){src.close();throw new IOException("READER_CANCEL");}lease=src;}return src;
 }
 private void release(Lease src)throws IOException{
  synchronized(this){if(lease!=src)return;lease=null;}src.close();
 }
 public boolean initialize()throws IOException {
  if(phase!=Phase.OPENING||!busy.compareAndSet(false,true))throw new IOException("READER_STATE");
  Lease src=null;try{current();auth.terminal(Phase.OPENING);src=open();index(src);release(src);src=null;current();
   synchronized(this){current();auth.terminal(Phase.READY);phase=Phase.READY;}return true;
  }catch(IOException e){fail();throw e;}finally{try{if(src!=null)release(src);}finally{busy.set(false);}}
 }
 /** UI must clear old bitmap/surface before decode; source never returns bytes outside worker. */
 public F page(int ordinal)throws IOException{
  if(phase!=Phase.READY||ordinal<1||ordinal>110||!busy.compareAndSet(false,true))throw new IOException("READER_PAGE");
  Lease src=null;F frame=null;
  try{current();synchronized(this){if(displayed!=null)throw new IOException("READER_RELEASE_FIRST");}
   src=open();CbzPngAdmission.PagePayload data=index(src).load(ordinal);current();
   long bytes=(long)data.bounds.width*data.bounds.height*4;CbzPngAdmission.require(data.bounds.width==1600&&data.bounds.height==2400&&bytes<=PAGE_LIMIT,"READER_DIMENSIONS");
   frame=decoder.decode(ordinal,data.png,data.bounds,this::current);current();
   CbzPngAdmission.require(frame!=null&&frame.ordinal()==ordinal&&frame.width()==data.bounds.width&&frame.height()==data.bounds.height&&frame.bytes()==bytes&&frame.bytes()<=PAGE_LIMIT,"READER_FRAME");
   release(src);src=null;
   synchronized(this){current();auth.commitPosition(ordinal);current();displayed=frame;frame=null;return displayed;}
  }catch(IOException e){fail();throw e;}finally{try{if(frame!=null)frame.close();if(src!=null)release(src);}finally{busy.set(false);}}
 }
 /** Host must call before attaching bitmap even after page() returned. */
 public synchronized boolean mayPresent(F frame)throws IOException{return frame!=null&&frame==displayed&&phase==Phase.READY&&!cancelled.get()&&auth.current();}
 public synchronized void releaseFrame(){F f=displayed;displayed=null;if(f!=null)f.close();}
 private synchronized void fail()throws IOException{
  if(cancelled.get()||phase==Phase.CANCELLED||phase==Phase.FAILED)return;
  boolean live;try{live=auth.current();}catch(IOException unavailable){live=false;}
  phase=live?Phase.FAILED:Phase.CANCELLED;auth.terminal(phase);
 }
 public void cancel()throws IOException{
  // Host must blank native surface before invoking on UI thread. Closing
  // source interrupts pending local reads; codec checks before presentation.
  if(!cancelled.compareAndSet(false,true))return;
  Lease src;boolean record; synchronized(this){src=lease;lease=null;releaseFrame();record=phase!=Phase.CANCELLED&&phase!=Phase.FAILED;if(record)phase=Phase.CANCELLED;}
  try{if(src!=null)src.close();}finally{if(record)auth.terminal(Phase.CANCELLED);}
 }
 @Override public void close()throws IOException{cancel();}
}
