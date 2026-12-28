import java.io.*;
import java.nio.*;
import java.nio.channels.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.function.BooleanSupplier;

/** Experimental verification primitive, NOT the app's authorization/storage contract.
 * Trusted caller must independently bind expected root to exact live generation.
 * No claim that on-demand block checks substitute for whole-media health. */
final class BlockProof {
    static final int BLOCK=1024*1024, MAX=4*BLOCK, LIMIT=120*BLOCK;
    static final class Manifest {
        private final int bytes; private final byte[] raw,root; private final List<byte[]> leaves;
        Manifest(int bytes,byte[] raw,List<byte[]> leaves){
            this.bytes=bytes;this.raw=raw.clone();List<byte[]> copy=new ArrayList<>();
            for(byte[] leaf:leaves)copy.add(leaf.clone());this.leaves=Collections.unmodifiableList(copy);
            this.root=BlockProof.root(bytes,this.raw,this.leaves);
        }
        int size(){return bytes;}
        byte[] raw(){return raw.clone();}
        byte[] root(){return root.clone();}
        List<byte[]> leaves(){List<byte[]> copy=new ArrayList<>();for(byte[] leaf:leaves)copy.add(leaf.clone());return copy;}
    }
    static MessageDigest sha(){try{return MessageDigest.getInstance("SHA-256");}catch(NoSuchAlgorithmException e){throw new AssertionError(e);}}
    static byte[] root(int size,byte[] raw,List<byte[]> leaves){
        if(size<1||size>LIMIT||raw.length!=32||leaves.size()!=(size+BLOCK-1)/BLOCK)throw new IllegalArgumentException("Manifest shape");
        MessageDigest d=sha();d.update("BookHaven block manifest v1\0".getBytes(java.nio.charset.StandardCharsets.US_ASCII));
        d.update(ByteBuffer.allocate(12).putInt(size).putInt(BLOCK).putInt(leaves.size()).array());d.update(raw);
        for(byte[] leaf:leaves){if(leaf.length!=32)throw new IllegalArgumentException("Leaf shape");d.update(leaf);}
        return d.digest();
    }
    static byte[] leaf(int index,byte[] data){
        MessageDigest d=sha();d.update("BookHaven block v1\0".getBytes(java.nio.charset.StandardCharsets.US_ASCII));
        d.update(ByteBuffer.allocate(8).putInt(index).putInt(data.length).array());return d.digest(data);
    }
    static byte[] read(FileChannel fd,int position,int length)throws IOException{
        ByteBuffer out=ByteBuffer.allocate(length);
        while(out.hasRemaining()){int n=fd.read(out,position+out.position());if(n<=0)throw new EOFException("Truncated source");}
        return out.array();
    }
    static Manifest build(FileChannel fd)throws IOException{
        long length=fd.size();if(length<1||length>LIMIT)throw new IOException("Content bound");
        int size=(int)length;List<byte[]> leaves=new ArrayList<>();MessageDigest raw=sha();
        for(int o=0;o<size;o+=BLOCK){byte[] block=read(fd,o,Math.min(BLOCK,size-o));raw.update(block);leaves.add(leaf(o/BLOCK,block));}
        if(fd.size()!=size)throw new IOException("Source changed");
        return new Manifest(size,raw.digest(),leaves);
    }
    private static void check(BooleanSupplier live)throws IOException{if(!live.getAsBoolean())throw new IOException("Owner revoked");}
    static byte[] window(FileChannel fd,Manifest m,byte[] expectedRoot,int offset,int length,BooleanSupplier live)throws IOException{
        check(live);
        if(!MessageDigest.isEqual(expectedRoot,root(m.bytes,m.raw,m.leaves))||fd.size()!=m.bytes||offset<0||length<1||length>MAX||offset>m.bytes-length)throw new IOException("Proof/window denied");
        byte[] result=new byte[length];int end=offset+length;
        for(int index=offset/BLOCK;index<=(end-1)/BLOCK;index++){
            check(live);int start=index*BLOCK;byte[] block=read(fd,start,Math.min(BLOCK,m.bytes-start));
            if(!MessageDigest.isEqual(leaf(index,block),m.leaves.get(index)))throw new IOException("Block hash mismatch");
            int from=Math.max(offset,start),to=Math.min(end,start+block.length);
            System.arraycopy(block,from-start,result,from-offset,to-from);
        }
        // No partial range exposed: every intersecting block and current owner checked.
        check(live);if(fd.size()!=m.bytes)throw new IOException("Source changed");return result;
    }
    static boolean whole(FileChannel fd,Manifest m,byte[] expectedRoot)throws IOException{
        Manifest observed=build(fd);
        return MessageDigest.isEqual(expectedRoot,observed.root)&&MessageDigest.isEqual(m.raw,observed.raw);
    }
}
