package org.brick.bookhaven.r13;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
public final class WavValidatorTest {
  static void four(DataOutputStream d,String s)throws IOException{d.write(s.getBytes(StandardCharsets.US_ASCII));}
  static void le16(DataOutputStream d,int v)throws IOException{d.write(v&255);d.write((v>>>8)&255);}
  static void le32(DataOutputStream d,long v)throws IOException{for(int i=0;i<4;i++)d.write((int)(v>>>(8*i))&255);}
  static byte[] pcm()throws IOException{
    ByteArrayOutputStream b=new ByteArrayOutputStream();
    try(DataOutputStream d=new DataOutputStream(b)){
      four(d,"RIFF");le32(d,40);four(d,"WAVE");four(d,"fmt ");le32(d,16);
      le16(d,1);le16(d,1);le32(d,16000);le32(d,32000);le16(d,2);le16(d,16);
      four(d,"data");le32(d,4);d.write(new byte[]{0,0,1,0});
    }return b.toByteArray();
  }
  static boolean valid(File f,byte[] bytes)throws IOException{Files.write(f.toPath(),bytes);return WavValidator.valid(f);}
  static void check(boolean ok,String m){if(!ok)throw new AssertionError(m);}
  public static void main(String[] args)throws Exception{
    File f=File.createTempFile("wav-validator-test", ".wav");
    try{
      byte[] wave=pcm();
      check(valid(f,wave),"valid PCM fixture");
      byte[] wrong=wave.clone();wrong[0]='X';check(!valid(f,wrong),"wrong signature");
      wrong=wave.clone();wrong[8]='X';check(!valid(f,wrong),"wrong type");
      check(!valid(f,Arrays.copyOf(wave,47)),"truncated");
      wrong=wave.clone();wrong[20]=99;check(!valid(f,wrong),"invalid format");
      wrong=wave.clone();wrong[32]=9;check(!valid(f,wrong),"block alignment");
      wrong=wave.clone();wrong[40]=0;check(!valid(f,wrong),"empty audio");
      wrong=wave.clone();wrong[40]=127;check(!valid(f,wrong),"oversized claimed payload");
      try(RandomAccessFile r=new RandomAccessFile(f,"rw")){r.setLength(WavValidator.MAX_BYTES+1);}
      check(!WavValidator.valid(f),"large file rejected");
      System.out.println("PASS: valid PCM fixture and 8 negative WAV validation cases. No TTS synthesis exercised.");
    }finally{f.delete();}
  }
}
