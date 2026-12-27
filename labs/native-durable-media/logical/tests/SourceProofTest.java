package lab.bookhaven.logical;

import java.io.*;
import java.nio.file.*;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;

public final class SourceProofTest {
    private static void require(boolean ok){if(!ok)throw new AssertionError();}
    private static InputStream zeros(long size){return new InputStream(){
        long left=size;
        @Override public int read(){if(left==0)return -1;left--;return 0;}
        @Override public int read(byte[] bytes,int off,int n){if(left==0)return -1;int count=(int)Math.min(Math.min(left,n),37117);Arrays.fill(bytes,off,off+count,(byte)0);left-=count;return count;}
    };}
    private static boolean denied(InputStream in,long max,AtomicBoolean revoke){try{SourceProof.read(in,max,revoke::get);return false;}catch(IOException expected){return true;}}
    public static void main(String[] args)throws Exception{
        AtomicBoolean revoke=new AtomicBoolean(false);
        SourceProof one=SourceProof.read(zeros(1),SourceProof.CHUNK,revoke::get);require(one.size==1&&one.rawSha.equals(one.fingerprint)&&one.rawSha.equals("6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d"));
        SourceProof low=SourceProof.read(zeros(SourceProof.LEGACY_LIMIT),SourceProof.LEGACY_LIMIT,revoke::get);require(low.rawSha.equals(low.fingerprint));
        SourceProof high=SourceProof.read(zeros(SourceProof.LEGACY_LIMIT+1L),SourceProof.SOURCE_LIMIT,revoke::get);require(high.fingerprint.equals("sha256-chunks-v1:67108865:5923e7134b438013a44a5b98feb426c1d61bf28ebddd12edc9e452b7e2007760")&&high.rawSha.equals("91990977345985aaf03af1358f4f989d7eaf985b58529efb72f613c588f6599a"));System.out.println("boundary65 "+high.rawSha+" "+high.fingerprint);
        require(denied(zeros(0),1,revoke));require(denied(zeros(2),1,revoke));revoke.set(true);require(denied(zeros(1),1,revoke));revoke.set(false);
        if(args.length==1){try(InputStream in=Files.newInputStream(Path.of(args[0]))){SourceProof proof=SourceProof.read(in,SourceProof.SOURCE_LIMIT,revoke::get);System.out.println("fixture "+proof.size+" "+proof.rawSha+" "+proof.fingerprint);}}
        System.out.println("PASS source raw SHA and historical chunk identity");
    }
}
