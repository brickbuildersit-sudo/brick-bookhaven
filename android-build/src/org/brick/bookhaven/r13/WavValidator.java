package org.brick.bookhaven.r13;
import java.io.File;
import java.io.RandomAccessFile;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
/** Strict bounded RIFF/WAVE validation independent of Android; no synthetic fallback. */
public final class WavValidator {
    public static final long MAX_BYTES = 16L*1024*1024;
    private static long u32(RandomAccessFile r)throws IOException{
        long n=0;for(int i=0;i<4;i++)n|=((long)r.readUnsignedByte())<<(8*i);return n;
    }
    private static int u16(RandomAccessFile r)throws IOException{return r.readUnsignedByte()|(r.readUnsignedByte()<<8);}
    private static String four(RandomAccessFile r)throws IOException{byte[] b=new byte[4];r.readFully(b);return new String(b,StandardCharsets.US_ASCII);}
    private static int formatBlock(RandomAccessFile r)throws IOException{
        int format=u16(r),channels=u16(r);long rate=u32(r),byteRate=u32(r);
        int block=u16(r),bits=u16(r);
        if(format!=1&&format!=3)return 0;
        if(channels<1||channels>2||rate<8000||rate>96000)return 0;
        if(bits!=8&&bits!=16&&bits!=24&&bits!=32)return 0;
        if(format==3&&bits!=32)return 0;
        return block==channels*(bits/8)&&byteRate==rate*block?block:0;
    }
    private static final class WaveChunks {
        boolean fmt,data;
        int block;
        long dataBytes;
        boolean accept(RandomAccessFile r,String id,long size)throws IOException{
            if("fmt ".equals(id)){
                if(fmt||size<16)return false;
                block=formatBlock(r);
                if(block==0)return false;
                fmt=true;
            }else if("data".equals(id)){
                if(data||size==0)return false;
                data=true;dataBytes=size;
            }
            return true;
        }
        boolean complete(){return fmt&&data&&block>0&&dataBytes%block==0;}
    }
    public static boolean valid(File file) {
        if(file==null||!file.isFile()||file.length()<44||file.length()>MAX_BYTES)return false;
        try(RandomAccessFile r=new RandomAccessFile(file,"r")){
            if(!"RIFF".equals(four(r)))return false;
            long end=u32(r)+8;
            if(end!=r.length()||!"WAVE".equals(four(r)))return false;
            WaveChunks chunks=new WaveChunks();
            while(r.getFilePointer()+8<=end){
                String id=four(r);long size=u32(r),start=r.getFilePointer(),next=start+size+(size&1);
                if(next>end||size<0||!chunks.accept(r,id,size))return false;
                r.seek(next);
            }
            return r.getFilePointer()==end&&chunks.complete();
        }catch(Exception e){return false;}
    }
}
