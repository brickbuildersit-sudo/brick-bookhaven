package org.brick.bookhaven.r13;

import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;
import android.system.Os;
import android.system.OsConstants;
import android.system.StructStat;
import android.system.ErrnoException;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;

/** Isolated large-source test profile, exact existing product PDF64MiB/1200.
 * Source opened read-only once, no pathname reopen. Only bounded leased windows.
 * Not a product auth or multiuser lease implementation.
 */
final class ProductPdfLease implements AutoCloseable{
    static final int PRODUCT_PDF_BYTES=64*1024*1024,PRODUCT_PDF_PAGES=1200,WINDOW=4*1024*1024,BUFFER=32768;
    final UUID entry,incarnation,source;final String sha;final int bytes,pages;
    private final ParcelFileDescriptor observer;private final StructStat proven;private boolean closed;
    private ProductPdfLease(ParcelFileDescriptor observer,StructStat proven,UUID entry,UUID incarnation,UUID source,String sha,int bytes,int pages){
        this.observer=observer;this.proven=proven;this.entry=entry;this.incarnation=incarnation;this.source=source;this.sha=sha;this.bytes=bytes;this.pages=pages;
    }
    static ProductPdfLease prove(File root,File file,UUID entry,UUID incarnation,UUID source,int expectedBytes,String expectedSha)throws IOException{
        if(entry==null||incarnation==null||source==null||expectedBytes<8||expectedBytes>PRODUCT_PDF_BYTES||expectedSha==null||!expectedSha.matches("[a-f0-9]{64}"))throw new IOException("Product PDF bound");
        File canonical=file.getCanonicalFile();
        if(!root.getCanonicalFile().equals(canonical.getParentFile())||!canonical.equals(file.getAbsoluteFile())||!Files.isRegularFile(canonical.toPath(),LinkOption.NOFOLLOW_LINKS))throw new IOException("Private fixture path");
        ParcelFileDescriptor fd=null;
        try{
            fd=ParcelFileDescriptor.open(canonical,ParcelFileDescriptor.MODE_READ_ONLY);
            StructStat first=Os.fstat(fd.getFileDescriptor());if(!OsConstants.S_ISREG(first.st_mode)||first.st_size!=expectedBytes)throw new IOException("Source size/type");
            MessageDigest digest=MessageDigest.getInstance("SHA-256");int total=0;
            try(InputStream in=new ParcelFileDescriptor.AutoCloseInputStream(ParcelFileDescriptor.dup(fd.getFileDescriptor()))){
                byte[] buf=new byte[BUFFER];int n;while((n=in.read(buf))!=-1){if(n==0||(total+=n)>expectedBytes)throw new IOException("Source grew");digest.update(buf,0,n);}
            }
            if(total!=expectedBytes||!expectedSha.equals(hex(digest.digest())))throw new IOException("Source digest");
            Os.lseek(fd.getFileDescriptor(),0,OsConstants.SEEK_SET);
            StructStat after=Os.fstat(fd.getFileDescriptor());if(!same(first,after))throw new IOException("Source changed during hashing");
            ParcelFileDescriptor renderFd=ParcelFileDescriptor.dup(fd.getFileDescriptor());PdfRenderer renderer;
            try{renderer=new PdfRenderer(renderFd);}catch(IOException|RuntimeException f){renderFd.close();throw f;}
            int count;try(PdfRenderer owned=renderer){count=owned.getPageCount();if(!same(after,Os.fstat(fd.getFileDescriptor())))throw new IOException("Source changed during count");}
            if(count<1||count>PRODUCT_PDF_PAGES)throw new IOException("Product PDF page count");
            ProductPdfLease lease=new ProductPdfLease(fd,after,entry,incarnation,source,expectedSha,expectedBytes,count);fd=null;return lease;
        }catch(ErrnoException|NoSuchAlgorithmException|SecurityException|IllegalArgumentException failure){throw new IOException("PDF proof denied",failure);}
        finally{if(fd!=null)fd.close();}
    }
    static String hex(byte[] raw){StringBuilder s=new StringBuilder();for(byte b:raw)s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();}
    private static boolean same(StructStat a,StructStat b){return a.st_dev==b.st_dev&&a.st_ino==b.st_ino&&a.st_size==b.st_size&&a.st_mtime==b.st_mtime&&a.st_ctime==b.st_ctime;}
    synchronized void admit()throws IOException{
        if(closed)throw new IOException("Source lease revoked");
        try{if(!same(proven,Os.fstat(observer.getFileDescriptor())))throw new IOException("Source lease changed");}catch(ErrnoException e){throw new IOException("Lease descriptor unavailable",e);}
    }
    InputStream window(long offset,int count)throws IOException{
        admit();if(offset<0||count<1||count>WINDOW||offset>bytes-count)throw new IOException("Range bounds");
        return new InputStream(){
            long pos=offset;int left=count;boolean stopped;
            @Override public int read()throws IOException{byte[] b=new byte[1];int n=read(b,0,1);return n<0?-1:b[0]&255;}
            @Override public int read(byte[] b,int off,int len)throws IOException{
                if(b==null||off<0||len<0||off>b.length-len)throw new IndexOutOfBoundsException();if(len==0)return 0;
                synchronized(ProductPdfLease.this){
                    if(stopped)throw new IOException("Range closed");admit();if(left==0)return -1;
                    try{int n=Os.pread(observer.getFileDescriptor(),b,off,Math.min(left,Math.min(len,BUFFER)),pos);
                        if(n<=0)throw new EOFException("Incomplete range");pos+=n;left-=n;return n;
                    }catch(ErrnoException e){throw new IOException("Range denied",e);}
                }
            }
            @Override public void close(){stopped=true;}
        };
    }
    @Override public synchronized void close()throws IOException{if(!closed){closed=true;observer.close();}}
}
