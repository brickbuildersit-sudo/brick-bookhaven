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
import lab.bookhaven.transcript.TranscriptV2;

/** Isolated fixture only: private copied PDF, independently measured native page count.
 * Caller owns a serialized immutable source; no concurrent writable handle permitted. */
final class NativePdfProof {
    private NativePdfProof(){}
    static String hash(InputStream input,int expected)throws IOException{
        try{MessageDigest d=MessageDigest.getInstance("SHA-256");byte[] bytes=new byte[32768];int read,total=0;
            while((read=input.read(bytes))!=-1){if(read==0)throw new IOException("Zero length read");total+=read;if(total>expected)throw new IOException("PDF grew");d.update(bytes,0,read);}
            if(total!=expected)throw new IOException("PDF length mismatch");
            StringBuilder out=new StringBuilder();for(byte b:d.digest())out.append(String.format(Locale.ROOT,"%02x",b&255));return out.toString();
        }catch(NoSuchAlgorithmException e){throw new IOException(e);}
    }
    static TranscriptV2.Owner prove(File root,File file,UUID entry,UUID incarnation,UUID source,int expectedSize,String expectedHash)throws IOException{
        if(expectedSize<=0||expectedSize>TranscriptV2.MAX_SOURCE_BYTES||expectedHash==null||!expectedHash.matches("[a-f0-9]{64}"))throw new IOException("Source witness bound");
        File canonicalRoot=root.getCanonicalFile(),canonical=file.getCanonicalFile();
        if(!canonicalRoot.equals(canonical.getParentFile())||!canonical.equals(file.getAbsoluteFile())||!Files.isRegularFile(canonical.toPath(),LinkOption.NOFOLLOW_LINKS))throw new IOException("Private fixture path");
        ParcelFileDescriptor fd=null;
        try{
            fd=ParcelFileDescriptor.open(canonical,ParcelFileDescriptor.MODE_READ_ONLY);
            StructStat initial=Os.fstat(fd.getFileDescriptor());
            if(!OsConstants.S_ISREG(initial.st_mode)||initial.st_size!=expectedSize)throw new IOException("Native PDF size/type");
            try(InputStream input=new ParcelFileDescriptor.AutoCloseInputStream(ParcelFileDescriptor.dup(fd.getFileDescriptor()))){
                if(!expectedHash.equals(hash(input,expectedSize)))throw new IOException("Native source hash");
            }
            // A duplicate references the same open file description, reset seeking.
            Os.lseek(fd.getFileDescriptor(),0,OsConstants.SEEK_SET);
            StructStat verified=Os.fstat(fd.getFileDescriptor());
            if(!same(initial,verified))throw new IOException("PDF changed while hashing");
            // PdfRenderer may detach its transferred descriptor (API35 observed
            // EBADF). Retain our original observer and transfer a duplicate of
            // the same already-proven open file, never reopen by name.
            ParcelFileDescriptor rendererFd=ParcelFileDescriptor.dup(fd.getFileDescriptor());
            PdfRenderer renderer;
            try{renderer=new PdfRenderer(rendererFd);}
            catch(IOException|RuntimeException failure){rendererFd.close();throw failure;}
            try(PdfRenderer owned=renderer){
                int count=owned.getPageCount();
                if(!same(verified,Os.fstat(fd.getFileDescriptor())))throw new IOException("PDF changed while counting");
                return new TranscriptV2.Owner(entry,incarnation,source,expectedHash,expectedSize,count);
            }
        }catch(ErrnoException|SecurityException|IllegalArgumentException e){throw new IOException("Native PDF proof denied",e);}
        finally{if(fd!=null)fd.close();}
    }
    private static boolean same(StructStat a,StructStat b){return a.st_dev==b.st_dev&&a.st_ino==b.st_ino&&a.st_size==b.st_size&&a.st_mtime==b.st_mtime&&a.st_ctime==b.st_ctime;}
}
