import java.io.*;
import java.nio.*;
import java.nio.channels.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;

/** Real file mutation proof with independent expected bytes; no app authority fake pass. */
public final class BlockProofTest {
    private static void require(boolean b,String label){if(!b)throw new AssertionError(label);}
    interface Work{void run()throws IOException;}
    private static void denied(Work fn,String label)throws IOException{try{fn.run();throw new AssertionError("Accepted "+label);}catch(IOException correct){}}
    static void mutate(FileChannel fd,int offset,byte value)throws IOException{
        require(fd.write(ByteBuffer.wrap(new byte[]{value}),offset)==1,"write");fd.force(true);
    }
    public static void main(String[] args)throws Exception{
        Path p=Path.of(args[0]);require(Files.notExists(p),"new fixture required");
        byte[] original=new byte[5*BlockProof.BLOCK+17];new Random(185921).nextBytes(original);
        Files.write(p,original,StandardOpenOption.CREATE_NEW);
        try(FileChannel fd=FileChannel.open(p,StandardOpenOption.READ,StandardOpenOption.WRITE)){
            BlockProof.Manifest m=BlockProof.build(fd);byte[] expected=m.root();int start=BlockProof.BLOCK-11,length=2*BlockProof.BLOCK+42;
            require(Arrays.equals(BlockProof.window(fd,m,expected,start,length,()->true),Arrays.copyOfRange(original,start,start+length)),"nonzero multi-block exact range");
            require(Arrays.equals(BlockProof.window(fd,m,expected,original.length-17,17,()->true),Arrays.copyOfRange(original,original.length-17,original.length)),"last block exact length");
            denied(()->BlockProof.window(fd,m,expected,0,BlockProof.MAX+1,()->true),"cap");
            denied(()->BlockProof.window(fd,m,expected,original.length-1,2,()->true),"end bound");
            denied(()->BlockProof.window(fd,m,new byte[32],0,4,()->true),"foreign root");
            denied(()->BlockProof.window(fd,m,expected,0,4,()->false),"revoked before read");
            AtomicInteger ownerChecks=new AtomicInteger();denied(()->BlockProof.window(fd,m,expected,start,length,()->ownerChecks.incrementAndGet()<4),"revoked during range");
            List<byte[]> swapped=m.leaves();Collections.swap(swapped,0,1);BlockProof.Manifest bad=new BlockProof.Manifest(m.size(),m.raw(),swapped);
            denied(()->BlockProof.window(fd,bad,expected,0,4,()->true),"reordered manifest");
            int hit=BlockProof.BLOCK+50;mutate(fd,hit,(byte)(original[hit]^0x01));
            denied(()->BlockProof.window(fd,m,expected,start,length,()->true),"same-size touched block");
            require(!BlockProof.whole(fd,m,expected),"whole audit catches touched tamper");mutate(fd,hit,original[hit]);
            int miss=4*BlockProof.BLOCK+50;mutate(fd,miss,(byte)(original[miss]^0x01));
            // Falsifying control: a valid partial read is NOT proof of unrelated block health.
            require(Arrays.equals(BlockProof.window(fd,m,expected,0,10,()->true),Arrays.copyOfRange(original,0,10)),"unrelated tamper not observed by range");
            require(!BlockProof.whole(fd,m,expected),"whole audit still rejects unrelated block");
            mutate(fd,miss,original[miss]);require(BlockProof.whole(fd,m,expected),"exact restoration");
            fd.truncate(original.length-1);denied(()->BlockProof.window(fd,m,expected,0,4,()->true),"source truncated");
        }
        Path active=p.resolveSibling("active-generation.bin"),retired=p.resolveSibling("retired-generation.bin");
        require(Files.notExists(active)&&Files.notExists(retired),"fresh generations");
        byte[] small=Arrays.copyOf(original,2*BlockProof.BLOCK+11);
        Files.write(active,small,StandardOpenOption.CREATE_NEW);
        try(FileChannel held=FileChannel.open(active,StandardOpenOption.READ)){
            BlockProof.Manifest proof=BlockProof.build(held);
            try{Files.move(active,retired,StandardCopyOption.ATOMIC_MOVE);}
            catch(java.nio.file.FileSystemException denied){System.out.println("FD identity proof BLOCKED by host rename semantics");return;}
            Files.write(active,small,StandardOpenOption.CREATE_NEW);
            require(!Files.isSameFile(active,retired),"same-size exact hash but distinct file identity");
            require(Arrays.equals(BlockProof.window(held,proof,proof.root(),0,8,()->true),Arrays.copyOf(small,8)),"held FD retained exact old bytes");
            try(FileChannel current=FileChannel.open(active,StandardOpenOption.READ)){
                require(BlockProof.whole(current,proof,proof.root()),"same-hash replacement passes hash; generation authority still required");
                denied(()->BlockProof.window(held,proof,proof.root(),0,8,()->{
                    try{return Files.isSameFile(active,retired);}catch(IOException e){return false;}
                }),"replacement identity");
            }
            System.out.println("PASS real held FD old bytes + exact same-hash pathname replacement denied by independent identity oracle");
        }
        System.out.println("PASS block proof exact windows, bound/root/order/revocation, touched corruption; NEGATIVE CONTROL unrelated tamper invisible to partial read, whole audit FAILS as expected");
    }
}
