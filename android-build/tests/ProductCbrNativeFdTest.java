package lab.bookhaven.cbr;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.ParcelFileDescriptor;
import java.io.*;
import java.lang.reflect.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.atomic.*;

/** Direct Android shell JNI FD decoder proof. No Binder/isolated-process, SAF,
 * renderer, candidate admission or product catalog authority is exercised. */
public final class ProductCbrNativeFdTest {
    private static final String RAW="ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26";
    private static final String JNI="787030990303a483c95da7ad18bd55cc128fdaa0529a4fb13c42c433766d2ac7";
    private static final String FIRST="37eed28940b433845816a745f20a0145b5c98790c756412040a4a542059896cd";
    private static final String SECOND="209b2260737cdcae9ec5d2eceab778fce55c13c4892261d08416064286c44fbc";
    private static final byte[] INFO="<ComicInfo><Title>QA RAR4</Title><Series>Fixture</Series></ComicInfo>".getBytes(StandardCharsets.UTF_8);
    private static final String NOT_RUN="NOT_RUN ProductCbrNativeFd: exact scoped JNI unavailable in standard shell";
    private static final String PASS="PASS ProductCbrNativeFd: actual Android JNI FD parser, exact production pipe, pinned RAR4 and 2 decoded pages; not Binder/SAF";
    private static void require(boolean ok,String reason)throws IOException{if(!ok)throw new IOException(reason);}
    private static void pin(Path path,long size,String sha)throws Exception{
        require(Files.isRegularFile(path,LinkOption.NOFOLLOW_LINKS)&&path.equals(path.toRealPath())&&Files.size(path)==size,"Pinned native input path/size");
        MessageDigest digest=MessageDigest.getInstance("SHA-256");byte[] buffer=new byte[65536];
        try(InputStream in=Files.newInputStream(path,LinkOption.NOFOLLOW_LINKS)){for(int n;(n=in.read(buffer))!=-1;)digest.update(buffer,0,n);}
        require(sha.equals(CbrPipeReader.hex(digest.digest())),"Pinned native input SHA");
    }
    private static boolean mappedExactly(Path library)throws IOException{
        boolean found=false;try(BufferedReader maps=Files.newBufferedReader(Paths.get("/proc/self/maps"),StandardCharsets.UTF_8)){
            for(String line;(line=maps.readLine())!=null;){
                if(!line.contains("/libcbrfd.so"))continue;
                int at=line.indexOf('/');
                if(at<0||!line.substring(at).trim().equals(library.toString()))return false;found=true;
            }
        }return found;
    }
    private static Method exactNativeMethod(Path library){
        try{
            Class<?> type=Class.forName(CbrService.class.getName(),true,CbrService.class.getClassLoader());
            if(!mappedExactly(library))return null;
            Method parse=type.getDeclaredMethod("parse",int.class,int.class);
            if(!Modifier.isNative(parse.getModifiers())||!Modifier.isStatic(parse.getModifiers())||parse.getReturnType()!=int.class)return null;
            parse.setAccessible(true);return parse;
        }catch(LinkageError|ReflectiveOperationException|IOException|SecurityException unavailable){return null;}
    }
    private static void closeDetached(int fd){if(fd>=0)try(ParcelFileDescriptor ignored=ParcelFileDescriptor.adoptFd(fd)){}catch(IOException ignored){}}
    private static final class Invocation{
        final AtomicInteger result=new AtomicInteger(Integer.MIN_VALUE);
        final AtomicReference<Throwable> failure=new AtomicReference<>();
        Thread start(Method parse,ParcelFileDescriptor source,ParcelFileDescriptor sink)throws IOException{
            int in=source.detachFd(),out;
            try{out=sink.detachFd();}catch(RuntimeException e){closeDetached(in);throw e;}
            try{Thread worker=new Thread(()->invoke(parse,in,out),"CBR-direct-native-proof");worker.setDaemon(true);worker.start();return worker;}
            catch(RuntimeException|Error e){closeDetached(in);closeDetached(out);throw e;}
        }
        private void invoke(Method parse,int source,int sink){
            try{result.set((Integer)parse.invoke(null,source,sink));}
            catch(InvocationTargetException e){failure.set(e.getCause());if(e.getCause() instanceof UnsatisfiedLinkError){closeDetached(source);closeDetached(sink);}}
            catch(ReflectiveOperationException|RuntimeException|LinkageError e){failure.set(e);closeDetached(source);closeDetached(sink);}
            // On normal invocation production cbr_spool_run owns/closes both detached FDs.
        }
    }
    private static void verifyPage(File file,String sha,String expected,int rgb)throws Exception{
        require(sha.equals(expected),"Native page SHA");
        BitmapFactory.Options options=new BitmapFactory.Options();options.inJustDecodeBounds=true;BitmapFactory.decodeFile(file.getPath(),options);
        require(options.outWidth==100&&options.outHeight==150&&"image/png".equals(options.outMimeType),"Native page MIME/dimensions");
        Bitmap bitmap=BitmapFactory.decodeFile(file.getPath());require(bitmap!=null,"Native PNG decode");
        try{require(bitmap.getWidth()==100&&bitmap.getHeight()==150&&bitmap.getPixel(0,0)==rgb,"Native page pixel");}finally{bitmap.recycle();}
    }
    private static void verifyRow(int ordinal,File file,String name,String sha,int role)throws Exception{
        // Actual fixture archive order; the product host sorts pages later.
        switch(ordinal){
            case 0:require(role==2&&name.equals("ComicInfo.xml")&&file.length()==INFO.length&&Arrays.equals(INFO,Files.readAllBytes(file.toPath()))&&sha.equals(CbrPipeReader.hex(MessageDigest.getInstance("SHA-256").digest(INFO))),"Native ComicInfo row");break;
            case 1:require(role==1&&name.equals("pages/2.png"),"Native archive page 2 order");verifyPage(file,sha,SECOND,0xff143c1e);break;
            case 2:require(role==1&&name.equals("pages/1.png"),"Native archive page 1 order");verifyPage(file,sha,FIRST,0xff1e64c8);break;
            default:throw new IOException("Unexpected native frame");
        }
    }
    private static boolean decode(Path root,Path fixture,Method parse)throws Exception{
        File stage=Files.createDirectory(root.resolve("native-fd-spool")).toFile();Invocation invocation=new Invocation();
        int[] seen={0};int rows=-1;Exception frames=null;
        try(ParcelFileDescriptor source=ParcelFileDescriptor.open(fixture.toFile(),ParcelFileDescriptor.MODE_READ_ONLY)){
            ParcelFileDescriptor[] pipe=ParcelFileDescriptor.createPipe();
            try(ParcelFileDescriptor sink=pipe[1];InputStream reader=new ParcelFileDescriptor.AutoCloseInputStream(pipe[0])){
                Thread worker=invocation.start(parse,source,sink);
                try{rows=CbrPipeReader.receive(reader,stage,(file,name,sha,role)->verifyRow(seen[0]++,file,name,sha,role),n->require(n==seen[0],"Native progress count"));}
                catch(Exception e){frames=e;}finally{reader.close();worker.join(5000);}
                require(!worker.isAlive(),"Native parser did not terminate");
            }
        }
        Throwable failure=invocation.failure.get();
        if(failure instanceof UnsatisfiedLinkError)return false;
        if(failure!=null)throw new IOException("Native invocation failed",failure);
        if(frames!=null)throw frames;
        require(invocation.result.get()==0&&rows==3&&seen[0]==3,"Native result/frame count");return true;
    }
    public static void main(String[] args)throws Exception{
        require(args.length==1&&args[0].matches("/data/local/tmp/bh-legacy-history-[0-9]+-[0-9]+"),"Disposable native FD root");
        Path root=Paths.get(args[0]);require(root.equals(root.toRealPath())&&Files.isDirectory(root,LinkOption.NOFOLLOW_LINKS),"Disposable root path");
        Path fixture=root.resolve("small4.cbr"),library=root.resolve("jni/libcbrfd.so");
        pin(fixture,850,RAW);pin(library,255720,JNI);Method parse=exactNativeMethod(library);
        if(parse==null){System.out.println(NOT_RUN);return;}
        boolean decoded=decode(root,fixture,parse);pin(fixture,850,RAW);pin(library,255720,JNI);
        if(!decoded){System.out.println(NOT_RUN);return;}
        System.out.println(PASS);
    }
}
