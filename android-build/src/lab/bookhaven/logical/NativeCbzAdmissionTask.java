package lab.bookhaven.logical;

import java.io.*;
import java.util.*;

/** Exact LAB31 selected-source worker ownership, not a generic importer.
 * Caller owns immutable FD opened and SHA-proved by native vault/provider.
 * No new ticket lifetime or window permission. Result is accepted once;
 * source lease closes on every failed/cancelled path, transfers only after
 * final exact owner check. Catalog transaction is still a separate native CAS. */
final class NativeCbzAdmissionTask {
 static final long SIZE=73805267L;
 static final String SHA="a9e71689f1fc509a7d72d566a0fc0959872f75ac9dad3b60bb0ab9bca366fe8e",
  FINGERPRINT="sha256-chunks-v1:73805267:861970eaddd386e331362f69aecd05fe205f801da64d9054862419ca6843f39d",
  DIRECTORY="58ab1c00cc70a39c7938f06f89c627f9e45171b92a3a442056c09d329cfeb9a7",
  CENTRAL="1fe3957e5da05ac9c139404272e725c88c1b6d0570d6ce68b50d8fe2949328bd";
 enum State{NEW,RUNNING,READY,TAKEN,CANCELLED,FAILED}
 static final class Owner {
  final UUID navigation,request;final long revision;final String rawSha,fingerprint;final long size;
  Owner(UUID nav,UUID request,long rev,String sha,String fp,long size){navigation=Objects.requireNonNull(nav);this.request=Objects.requireNonNull(request);revision=rev;rawSha=Objects.requireNonNull(sha);fingerprint=Objects.requireNonNull(fp);this.size=size;}
  boolean same(Owner o){return o!=null&&navigation.equals(o.navigation)&&request.equals(o.request)&&revision==o.revision&&size==o.size&&rawSha.equals(o.rawSha)&&fingerprint.equals(o.fingerprint);}
  boolean exact(){return revision>=0&&revision<=9007199254740991L&&size==SIZE&&rawSha.equals(SHA)&&fingerprint.equals(FINGERPRINT);}
 }
 interface Lease extends CbzPngAdmission.Source,AutoCloseable { @Override void close()throws IOException; }
 interface Authority{boolean current(Owner owner)throws IOException;}
 interface PixelDecoder extends CbzPngAdmission.Decoder {int verifiedPages();}
 static final class Receipt{
  final Owner owner;final String directoryDigest,centralDigest;final List<CbzPngAdmission.Page> pages;final Map<String,String> metadata;final int pixelPages,entries;
  private Receipt(Owner owner,CbzPngAdmission.Result result,int pixels){this.owner=owner;directoryDigest=result.directoryDigest;centralDigest=result.centralDigest;pages=result.pages;metadata=result.metadata;pixelPages=pixels;entries=result.entries;}
 }
 private final Owner owner;private final Lease source;private final Authority authority;private final PixelDecoder decoder;
 private State state=State.NEW;private Receipt ready;private boolean closed;
 NativeCbzAdmissionTask(Owner owner,Lease source,Authority authority,PixelDecoder decoder)throws IOException{
  this.owner=Objects.requireNonNull(owner);this.source=Objects.requireNonNull(source);this.authority=Objects.requireNonNull(authority);this.decoder=Objects.requireNonNull(decoder);
  if(!owner.exact()||source.size()!=SIZE){closeOnce();throw new IOException("CBZ_TASK_SOURCE");}
 }
 private void match(Owner caller)throws IOException{if(!owner.same(caller))throw new IOException("CBZ_TASK_OWNER");}
 private void current()throws IOException{
  synchronized(this){if(state==State.CANCELLED||state==State.FAILED||state==State.TAKEN)throw new IOException("CBZ_TASK_RETIRED");}
  if(!authority.current(owner))throw new IOException("CBZ_TASK_REVOKED");
  synchronized(this){if(state==State.CANCELLED||state==State.FAILED||state==State.TAKEN)throw new IOException("CBZ_TASK_RETIRED");}
 }
 private synchronized void closeOnce()throws IOException{if(!closed){closed=true;source.close();}}
 synchronized State status(Owner caller)throws IOException{match(caller);return state;}
 static final class Progress {final State state;final int verifiedPages;Progress(State s,int p){state=s;verifiedPages=p;}}
 // Passive internal snapshot: polling shall not refresh selected broker idle TTL. Caller checks live navigation/revision before returning it.
 Progress progress(Owner caller)throws IOException{match(caller);int pixels=decoder.verifiedPages();CbzPngAdmission.require(pixels>=0&&pixels<=110,"CBZ_TASK_PROGRESS");synchronized(this){return new Progress(state,pixels);}}
 private synchronized void start(Owner caller)throws IOException{
  match(caller);if(state!=State.NEW)throw new IOException("CBZ_TASK_ALREADY_STARTED");state=State.RUNNING;
 }
 private void verifyProfile(CbzPngAdmission.Result result)throws IOException{
  CbzPngAdmission.require(result.entries==111&&result.pages.size()==110&&decoder.verifiedPages()==110&&DIRECTORY.equals(result.directoryDigest)&&CENTRAL.equals(result.centralDigest)
      &&result.metadata.size()==3&&"QA High Count Comic".equals(result.metadata.get("title"))&&"High count".equals(result.metadata.get("series"))&&"Original synthetic".equals(result.metadata.get("writer")),"CBZ_TASK_PROFILE");
 }
 private void verifyPages(CbzPngAdmission.Result result)throws IOException{
  for(int i=0;i<110;i++){
   current();CbzPngAdmission.Page p=result.pages.get(i);
   CbzPngAdmission.require(("pages/"+(i+1)+".png").equals(p.name)&&p.dimensions.width==1600&&p.dimensions.height==2400,"CBZ_TASK_PAGE");
  }
 }
 private synchronized void publishReady(CbzPngAdmission.Result result)throws IOException{
  current();if(state!=State.RUNNING)throw new IOException("CBZ_TASK_RETIRED");
  ready=new Receipt(owner,result,decoder.verifiedPages());state=State.READY;
 }
 private synchronized void failRun(Throwable failure){
  if(state!=State.CANCELLED)state=State.FAILED;ready=null;
  try{closeOnce();}catch(IOException cleanup){failure.addSuppressed(cleanup);}
 }
 void run(Owner caller)throws IOException{
  start(caller);
  try{
   current();
   CbzPngAdmission.Result result=new CbzPngAdmission(source,decoder,this::current).admit();current();
   verifyProfile(result);verifyPages(result);publishReady(result);
  }catch(IOException|RuntimeException failure){failRun(failure);throw failure;}
 }
 Receipt take(Owner caller)throws IOException{
  synchronized(this){match(caller);if(state!=State.READY||ready==null)throw new IOException("CBZ_TASK_NOT_READY");}
  try{current();synchronized(this){current();if(state!=State.READY||ready==null)throw new IOException("CBZ_TASK_NOT_READY");Receipt value=ready;ready=null;state=State.TAKEN;return value;}}
  catch(IOException|RuntimeException failure){synchronized(this){if(state!=State.CANCELLED&&state!=State.TAKEN){state=State.FAILED;ready=null;try{closeOnce();}catch(IOException cleanup){failure.addSuppressed(cleanup);}}}throw failure;}
 }
 void cancel()throws IOException{synchronized(this){if(state==State.TAKEN)return;if(state!=State.CANCELLED){state=State.CANCELLED;ready=null;}closeOnce();}}
}
