package lab.bookhaven.logical;
import java.io.*;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

public final class SelectedRangeSessionTest {
    interface Action{void run()throws Exception;}
    static void check(boolean yes){if(!yes)throw new AssertionError();}
    static void denied(Action action)throws Exception{try{action.run();throw new AssertionError("Expected denial");}catch(IOException expected){}}
    public static void main(String[] args)throws Exception{
        boolean small=args.length==0;Path file=small?Files.createTempFile("bh-selected-source-",".bin"):Path.of(args[0]);
        if(small){byte[] fixture=new byte[128];fixture[0]=80;fixture[1]=75;fixture[2]=3;fixture[3]=4;Files.write(file,fixture);}
        long size=Files.size(file);
        String raw=small?"4efc3be506d64916b4e979663a5a27bbe3e62c0828e5619dbd4a89d2c4b4fb00":"fcac4c966fb886f102c5503cbf53dfb191012908a2ab85a4f49bed192149b3d2",finger=small?raw:"sha256-chunks-v1:69204422:2f6d0ad7fdcd5b3c3ca0a936ea44f938d01099a7291ad3a6e07dc7097059a4bb";
        UUID request=UUID.randomUUID();AtomicBoolean released=new AtomicBoolean(),allowed=new AtomicBoolean(true);AtomicLong clock=new AtomicLong(1);
        FileChannel fd=FileChannel.open(file,StandardOpenOption.READ);
        try(SelectedRangeSession session=new SelectedRangeSession(request,7,new VerifiedRangeReader(fd,()->released.set(true),raw,size,()->!allowed.get()),(id,rev)->allowed.get()&&request.equals(id)&&rev==7,clock::get)){
            check(session.reader.proof.fingerprint.equals(finger));
            denied(()->session.issue(UUID.randomUUID(),7,0,4));denied(()->session.issue(request,8,0,4));denied(()->session.issue(request,7,0,VerifiedRangeReader.MAX_RANGE+1));
            SelectedRangeSession.Grant wrong=session.issue(request,7,0,4);denied(()->session.consume(wrong.token,1,4));denied(()->session.consume(wrong.token,0,4));
            SelectedRangeSession.Grant exp=session.issue(request,7,0,4);clock.addAndGet(SelectedRangeSession.TTL);denied(()->session.consume(exp.token,0,4));
            SelectedRangeSession.Grant first=session.issue(request,7,0,4);try(InputStream in=session.consume(first.token,0,4)){check(in.read()==80&&in.read()==75);denied(()->session.takeForIngest());check(in.read()==3&&in.read()==4);}
            denied(()->session.consume(first.token,0,4));
            SelectedRangeSession.Grant tail=session.issue(request,7,size-4,4);try(InputStream in=session.consume(tail.token,size-4,4)){check(in.read(new byte[4])==4);}
            session.seal(request,7);denied(()->session.issue(request,7,0,1));
            try(InputStream transferred=session.takeForIngest()){
                denied(()->session.takeForIngest());
                SourceProof proof=SourceProof.read(transferred,SourceProof.SOURCE_LIMIT,()->false);check(proof.rawSha.equals(raw)&&proof.fingerprint.equals(finger)&&proof.size==size);
            }
            check(released.get()&&!fd.isOpen());
        }
        if(small)Files.deleteIfExists(file);
        System.out.println("PASS selected exact "+size+" byte source, one descriptor, one-use preview offsets, owner/revision, TTL/replay, native transfer raw/chunk identity, close");
    }
}
