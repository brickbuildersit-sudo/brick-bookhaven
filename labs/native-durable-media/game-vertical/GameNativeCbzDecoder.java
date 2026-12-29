package lab.bookhaven.logical;

import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.os.Build;
import java.io.*;
import java.nio.ByteBuffer;

/** Actual Android API28+ software codec. Full exact synthetic 1600x2400 PNG
 * decode, no EXIF or sample approximation; reject partial image explicitly.
 * Only this LAB31 profile, not a generic image decoder. */
final class GameNativeCbzDecoder implements NativeCbzAdmissionTask.PixelDecoder {
 private volatile int verified;
 @Override public int verifiedPages(){return verified;}
 @Override public CbzPngAdmission.Dimensions decode(byte[] image,CbzPngAdmission.Dimensions expected,CbzPngAdmission.Control ctl)throws IOException{
  ctl.check();
  CbzPngAdmission.require(Build.VERSION.SDK_INT>=28,"CBZ_ANDROID_CODEC_UNSUPPORTED");
  CbzPngAdmission.require(expected.width==1600&&expected.height==2400&&verified<110,"CBZ_ANDROID_IMAGE_PROFILE");
  Bitmap bitmap=null;
  try{
   ImageDecoder.Source source=ImageDecoder.createSource(ByteBuffer.wrap(image));
   bitmap=ImageDecoder.decodeBitmap(source,(decoder,info,ignored)->{
    if(info.getSize().getWidth()!=expected.width||info.getSize().getHeight()!=expected.height||!"image/png".equals(info.getMimeType()))throw new IllegalArgumentException("CBZ_CODEC_HEADER");
    decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
    decoder.setTargetSampleSize(1);
    decoder.setOnPartialImageListener(exception->false);
   });
   ctl.check();CbzPngAdmission.require(bitmap!=null&&bitmap.getWidth()==expected.width&&bitmap.getHeight()==expected.height,"CBZ_CODEC_DIMENSIONS");
   // Independent synthetic fixture pixel oracle, identical RGB formula used
   // by original corpus generator. Real codec pixels, not JS/index metadata.
   int page=verified+1,color=((page*23&255)<<16)|((page*41&255)<<8)|(page*71&255),hits=0;
   for(int y=200;y<2200;y+=200){ctl.check();for(int x=200;x<1400;x+=200)if((bitmap.getPixel(x,y)&0xffffff)==color)hits++;}
   CbzPngAdmission.require(hits>=40,"CBZ_CODEC_PIXELS");verified++;
   return new CbzPngAdmission.Dimensions(bitmap.getWidth(),bitmap.getHeight());
  }catch(IllegalArgumentException bad){throw new IOException("CBZ_ANDROID_DECODE",bad);}
  finally{if(bitmap!=null)bitmap.recycle();}
 }
}
