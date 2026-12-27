package lab.bookhaven.logical;

import java.io.*;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** Exact original source/page witness for the bounded synthetic CBZ lab only. */
final class LabCoverSource {
    static final String SOURCE_HASH="1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1",COVER_HASH="933678b10b7964e1771ef4ba9964846c8ac3ee07485b1865784935ce32c53c6a";
    static final int SOURCE_SIZE=114490,COVER_SIZE=57153;
    private static void require(boolean value,String error)throws IOException{if(!value)throw new IOException(error);}
    private static byte[] exact(InputStream source,int size)throws IOException{
        ByteArrayOutputStream out=new ByteArrayOutputStream(size);byte[] buffer=new byte[8192];int n;
        while((n=source.read(buffer))!=-1){require(n>0&&n<=size-out.size(),"Derived source bound");out.write(buffer,0,n);}
        require(out.size()==size,"Derived source truncated");return out.toByteArray();
    }
    private static String hash(byte[] data)throws IOException{try{byte[] digest=MessageDigest.getInstance("SHA-256").digest(data);StringBuilder result=new StringBuilder();for(byte v:digest)result.append(String.format(Locale.ROOT,"%02x",v&255));return result.toString();}catch(Exception failure){throw new IOException("Hash unavailable",failure);}}
    static byte[] read(InputStream source,String sourceHash,int sourceSize)throws IOException{
        require(SOURCE_HASH.equals(sourceHash)&&sourceSize==SOURCE_SIZE,"Unlisted cover source");byte[] archive=exact(source,SOURCE_SIZE);require(SOURCE_HASH.equals(hash(archive)),"Derived source hash mismatch");
        try(ZipInputStream zip=new ZipInputStream(new ByteArrayInputStream(archive))){ZipEntry first=zip.getNextEntry();require(first!=null&&!first.isDirectory()&&"001.png".equals(first.getName()),"Unexpected source page");byte[] page=exact(zip,COVER_SIZE);require(COVER_HASH.equals(hash(page)),"Cover page hash mismatch");return page;}
    }
}
