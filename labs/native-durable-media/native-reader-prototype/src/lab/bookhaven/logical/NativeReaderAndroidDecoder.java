package lab.bookhaven.logical;
import android.graphics.*;
import android.os.Build;
import java.io.*;
import java.nio.ByteBuffer;
/** Software decode exact known synthetic fixture profile, no approximate sampling. */
public final class NativeReaderAndroidDecoder implements NativeReaderSession.Decoder<NativeReaderAndroidDecoder.PixelFrame>{
 public static final class PixelFrame implements NativeReaderSession.Frame {
  private final int ordinal;private Bitmap bitmap;
  PixelFrame(int n,Bitmap b){ordinal=n;bitmap=b;}
  public int ordinal(){return ordinal;}public synchronized int width(){return bitmap==null?0:bitmap.getWidth();}
  public synchronized int height(){return bitmap==null?0:bitmap.getHeight();}
  public synchronized long bytes(){return bitmap==null?0:bitmap.getAllocationByteCount();}
  public synchronized Bitmap bitmap(){if(bitmap==null)throw new IllegalStateException("Released");return bitmap;}
  public synchronized void close(){if(bitmap!=null){bitmap.recycle();bitmap=null;}}
 }
 public PixelFrame decode(int ordinal,byte[] image,CbzPngAdmission.Dimensions expected,CbzPngAdmission.Control ctl)throws IOException{
  ctl.check();CbzPngAdmission.require(Build.VERSION.SDK_INT>=28&&ordinal>=1&&ordinal<=110&&expected.width==1600&&expected.height==2400,"READER_CODEC_PROFILE");
  Bitmap b=null;try{android.util.Log.i("BH_NATIVE_READER_LAB","DECODE_BEGIN "+ordinal);
   b=ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(image)),(d,info,ignored)->{
    if(info.getSize().getWidth()!=expected.width||info.getSize().getHeight()!=expected.height||!"image/png".equals(info.getMimeType()))throw new IllegalArgumentException("Reader header");
    d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);d.setTargetSampleSize(1);d.setOnPartialImageListener(e->false);
   });
   ctl.check();CbzPngAdmission.require(b!=null&&b.getConfig()==Bitmap.Config.ARGB_8888&&b.getWidth()==1600&&b.getHeight()==2400&&b.getAllocationByteCount()==15360000,"READER_BITMAP_BOUNDS");
   int rgb=((ordinal*23&255)<<16)|((ordinal*41&255)<<8)|(ordinal*71&255),hits=0;
   for(int y=200;y<2200;y+=200){ctl.check();for(int x=200;x<1400;x+=200)if((b.getPixel(x,y)&0xffffff)==rgb)hits++;}
   CbzPngAdmission.require(hits>=40,"READER_BITMAP_ORACLE");ctl.check();PixelFrame out=new PixelFrame(ordinal,b);b=null;android.util.Log.i("BH_NATIVE_READER_LAB","DECODE_READY "+ordinal);return out;
  }catch(IllegalArgumentException e){throw new IOException("READER_CODEC",e);}
  finally{if(b!=null)b.recycle();}
 }
}
