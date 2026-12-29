package lab.bookhaven.logical;
import java.io.*;
import java.util.concurrent.atomic.AtomicBoolean;

/** Internal adapter around the existing verified selected descriptor.
 * No URI or descriptor exits native ownership. Reads at most 65,557 bytes,
 * one existing VerifiedRangeReader window at a time; exact EOF, no reuse. */
final class SelectedCbzLease implements NativeCbzAdmissionTask.Lease {
 private final VerifiedRangeReader reader;private final CbzPngAdmission.Control control;private final AtomicBoolean closed=new AtomicBoolean();
 SelectedCbzLease(VerifiedRangeReader reader,CbzPngAdmission.Control control)throws IOException{
  this.reader=java.util.Objects.requireNonNull(reader);this.control=java.util.Objects.requireNonNull(control);
  CbzPngAdmission.require(reader.proof.size==NativeCbzAdmissionTask.SIZE&&reader.proof.rawSha.equals(NativeCbzAdmissionTask.SHA)&&reader.proof.fingerprint.equals(NativeCbzAdmissionTask.FINGERPRINT),"CBZ_LEASE_SOURCE");
 }
 public long size(){return reader.proof.size;}
 private void check()throws IOException{CbzPngAdmission.require(!closed.get(),"CBZ_LEASE_CLOSED");control.check();CbzPngAdmission.require(!closed.get(),"CBZ_LEASE_CLOSED");}
 public byte[] read(long off,int n)throws IOException{
  check();CbzPngAdmission.require(off>=0&&n>=0&&n<=CbzPngAdmission.MAX_READ&&off<=size()-n,"CBZ_LEASE_RANGE");
  if(n==0)return new byte[0];byte[] bytes=new byte[n];
  try(InputStream in=reader.range(off,n)){
   for(int p=0;p<n;){check();int count=in.read(bytes,p,n-p);CbzPngAdmission.require(count>0&&count<=n-p,"CBZ_LEASE_TRUNCATED");p+=count;}
   check();CbzPngAdmission.require(in.read()==-1,"CBZ_LEASE_EXTRA");
  }
  check();return bytes;
 }
 @Override public void close()throws IOException{if(closed.compareAndSet(false,true))reader.close();}
}
