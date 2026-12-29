package lab.bookhaven.logical;
import java.io.*;
/** Uses exact already-verified native source/grants internally. No JS or new TTL. */
final class CommittedCbzReaderLease implements NativeReaderSession.Lease{
 private final SourceRangeSession owner;private final SourceRangeSession.Owner identity;private final long size;
 private final CbzPngAdmission.Control current;
 CommittedCbzReaderLease(SourceRangeSession session,SourceRangeSession.Owner identity,long size,CbzPngAdmission.Control current){this.owner=session;this.identity=identity;this.size=size;this.current=current;}
 public long size(){return size;}
 public byte[] read(long offset,int count)throws IOException{
  current.check();if(count<0||count>CbzPngAdmission.MAX_READ||offset<0||offset>size-count)throw new IOException("READER_RANGE");
  if(count==0)return new byte[0];
  SourceRangeSession.Grant grant=owner.issue(identity,offset,count);
  byte[] out=new byte[count];try(InputStream in=owner.consume(identity,grant.token,offset,count)){
   for(int at=0;at<count;){current.check();int n=in.read(out,at,Math.min(65536,count-at));if(n<=0)throw new IOException("READER_SHORT");at+=n;}
   if(in.read()!=-1)throw new IOException("READER_EXTRA");current.check();return out;
  }
 }
 public void close()throws IOException{owner.close();}
}
