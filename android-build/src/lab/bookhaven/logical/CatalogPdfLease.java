package lab.bookhaven.logical;

import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;
import android.system.Os;
import android.system.OsConstants;
import android.system.StructStat;
import android.system.ErrnoException;
import java.io.*;
import java.nio.file.*;
import java.util.function.BooleanSupplier;
import lab.bookhaven.GenerationLease;

/** Native-only PDF generation proof. The vault grants the path and generation lease,
 * not JS. Hash and physical page count use the same read-only descriptor.
 * Transcript range windows never materialize the complete source.
 */
final class CatalogPdfLease implements SourceRangeSession.WindowReader {
    private static final int BUFFER=32768,MAX=67108864;
    final CatalogTranscriptStore.Owner owner;
    final SourceProof proof;
    private final ParcelFileDescriptor fd;
    private final GenerationLease generation;
    private final StructStat witness;
    private final BooleanSupplier revoked;
    private boolean closed;
    private Window active;
    private CatalogPdfLease(ParcelFileDescriptor fd,GenerationLease generation,StructStat witness,SourceProof proof,CatalogTranscriptStore.Owner owner,BooleanSupplier revoked){
        this.fd=fd;this.generation=generation;this.witness=witness;this.proof=proof;this.owner=owner;this.revoked=revoked;
    }
    static CatalogPdfLease prove(Path root,Path source,GenerationLease generation,SourceRangeSession.Owner identity,String expectedSha,long expectedSize,String fingerprint,BooleanSupplier revoked)throws IOException{
        ParcelFileDescriptor fd=null;boolean transferred=false;
        try{
            File file=validatePath(root,source,expectedSha,expectedSize,revoked);
            fd=ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_ONLY);
            StructStat before=verifyDescriptor(fd,expectedSize);
            SourceProof proof=verifyHash(fd,before,expectedSha,expectedSize,fingerprint,revoked);
            int pages=countPages(fd);
            if(revoked.getAsBoolean()||!same(before,Os.fstat(fd.getFileDescriptor())))throw new IOException("PDF source retired");
            CatalogTranscriptStore.Owner owner=new CatalogTranscriptStore.Owner(identity.revision,identity.entry,identity.incarnation,identity.media,proof.rawSha,proof.size,pages);
            CatalogPdfLease result=new CatalogPdfLease(fd,generation,before,proof,owner,revoked);transferred=true;return result;
        }catch(ErrnoException|SecurityException|IllegalArgumentException e){throw new IOException("PDF source proof denied",e);}
        finally{if(!transferred){try{if(fd!=null)fd.close();}finally{generation.close();}}}
    }
    private static File validatePath(Path root,Path source,String expectedSha,long expectedSize,BooleanSupplier revoked)throws IOException{
        File parent=root.toFile().getCanonicalFile(),file=source.toFile().getCanonicalFile();
        if(expectedSize<8||expectedSize>MAX||!CatalogTranscriptStore.isSha(expectedSha)||!parent.equals(file.getParentFile())||!file.equals(source.toFile().getAbsoluteFile())||!Files.isRegularFile(source,LinkOption.NOFOLLOW_LINKS)||revoked.getAsBoolean())throw new IOException("PDF generation denied");
        return file;
    }
    private static StructStat verifyDescriptor(ParcelFileDescriptor fd,long size)throws IOException,ErrnoException{
        StructStat before=Os.fstat(fd.getFileDescriptor());
        if(!OsConstants.S_ISREG(before.st_mode)||before.st_size!=size)throw new IOException("PDF source size");return before;
    }
    private static SourceProof verifyHash(ParcelFileDescriptor fd,StructStat before,String expectedSha,long expectedSize,String fingerprint,BooleanSupplier revoked)throws IOException,ErrnoException{
        SourceProof proof;
        try(InputStream in=new ParcelFileDescriptor.AutoCloseInputStream(ParcelFileDescriptor.dup(fd.getFileDescriptor()))){proof=SourceProof.read(in,expectedSize,revoked);}
        if(proof.size!=expectedSize||!expectedSha.equals(proof.rawSha)||!fingerprint.equals(proof.fingerprint)||!same(before,Os.fstat(fd.getFileDescriptor())))throw new IOException("PDF generation identity");
        return proof;
    }
    private static int countPages(ParcelFileDescriptor fd)throws IOException,ErrnoException{
        Os.lseek(fd.getFileDescriptor(),0,OsConstants.SEEK_SET);
        ParcelFileDescriptor renderFd=ParcelFileDescriptor.dup(fd.getFileDescriptor());PdfRenderer renderer;
        try{renderer=new PdfRenderer(renderFd);}catch(IOException|RuntimeException e){renderFd.close();throw e;}
        try(PdfRenderer owned=renderer){return owned.getPageCount();}
    }
    private static boolean same(StructStat a,StructStat b){return a.st_dev==b.st_dev&&a.st_ino==b.st_ino&&a.st_size==b.st_size&&a.st_mtime==b.st_mtime&&a.st_ctime==b.st_ctime;}
    synchronized void admit()throws IOException{
        if(closed||revoked.getAsBoolean())throw new IOException("PDF generation retired");
        try{if(!same(witness,Os.fstat(fd.getFileDescriptor())))throw new IOException("PDF source changed");}catch(ErrnoException e){throw new IOException("PDF descriptor unavailable",e);}
    }
    @Override public long size(){return owner.size;}
    @Override public synchronized InputStream range(long offset,int count)throws IOException{
        admit();if(active!=null||offset<0||count<1||count>VerifiedRangeReader.MAX_RANGE||offset>owner.size-count)throw new IOException("PDF range denied");
        active=new Window(offset,count);return active;
    }
    private final class Window extends InputStream{
        long pos;int left;boolean ended;
        Window(long offset,int count){pos=offset;left=count;}
        @Override public int read()throws IOException{byte[] b=new byte[1];return read(b,0,1)<0?-1:b[0]&255;}
        @Override public int read(byte[] b,int off,int len)throws IOException{
            if(b==null||off<0||len<0||off>b.length-len)throw new IndexOutOfBoundsException();if(len==0)return 0;
            synchronized(CatalogPdfLease.this){
                if(left==0)return -1;
                if(ended||active!=this)throw new IOException("PDF window retired");admit();
                try{int n=Os.pread(fd.getFileDescriptor(),b,off,Math.min(left,Math.min(len,BUFFER)),pos);
                    if(n<=0)throw new EOFException("PDF range incomplete");pos+=n;left-=n;if(left==0)close();return n;
                }catch(ErrnoException e){close();throw new IOException("PDF range denied",e);}
            }
        }
        @Override public long skip(long count)throws IOException{if(count<=0)return 0;throw new IOException("Already offset PDF range cannot skip");}
        @Override public void close(){synchronized(CatalogPdfLease.this){if(!ended){ended=true;if(active==this)active=null;}}}
    }
    @Override public synchronized void close()throws IOException{
        if(closed)return;closed=true;if(active!=null)active.close();try{fd.close();}finally{generation.close();}
    }
}
