package org.brick.bookhaven.r13;
import android.graphics.*;
import java.io.*;
import java.util.Locale;
/** Same bounded cover shape as the visual editor, but only native owns the normalized file. */
final class ProductCoverNormalizer {
    private static boolean white(int pixel){int r=Color.red(pixel),g=Color.green(pixel),b=Color.blue(pixel),min=Math.min(r,Math.min(g,b)),max=Math.max(r,Math.max(g,b));return Color.alpha(pixel)<20||(min>=236&&max-min<=18);}
    private static boolean blank(Bitmap b,int index,boolean row){int count=row?b.getWidth():b.getHeight(),n=0;for(int i=0;i<count;i++)if(white(row?b.getPixel(i,index):b.getPixel(index,i)))n++;return n>=count*.985;}
    private static int edge(Bitmap b,boolean row,boolean reverse){int size=row?b.getHeight():b.getWidth(),limit=(int)(size*.28),n=0;while(n<limit&&blank(b,reverse?size-1-n:n,row))n++;return n;}
    private static Rect crop(Bitmap b){int w=b.getWidth(),h=b.getHeight(),l=edge(b,false,false),r=w-edge(b,false,true),t=edge(b,true,false),bottom=h-edge(b,true,true);return r-l>=w*.44&&bottom-t>=h*.55?new Rect(l,t,r,bottom):new Rect(0,0,w,h);}
    private static int matte(Bitmap b,Rect r){int area=r.width()*r.height(),step=Math.max(1,(int)Math.sqrt(area/18000d));int[] colors=new int[256];java.util.Arrays.fill(colors,0);int[] chosen=new int[256];int total=0;for(int y=r.top;y<r.bottom;y+=step)for(int x=r.left;x<r.right;x+=step){int c=b.getPixel(x,y);if(!white(c)){int l=(Color.red(c)*3+Color.green(c)*6+Color.blue(c))/10;colors[l]++;chosen[l]=c;total++;}}if(total==0)return 0xff202b36;int target=(int)(total*.12),n=0;for(int i=0;i<colors.length;i++){n+=colors[i];if(colors[i]>0&&n>=target)return chosen[i]|0xff000000;}return 0xff202b36;}
    private static Bitmap decode(File input)throws IOException{BitmapFactory.Options o=new BitmapFactory.Options();o.inJustDecodeBounds=true;BitmapFactory.decodeFile(input.getPath(),o);if(o.outWidth<1||o.outHeight<1||(long)o.outWidth*o.outHeight>25_000_000L||!java.util.Arrays.asList("image/jpeg","image/png","image/webp").contains(o.outMimeType))throw new IOException("Cover image unsupported");o.inSampleSize=1;while(o.outWidth/o.inSampleSize>1920||o.outHeight/o.inSampleSize>2640)o.inSampleSize*=2;o.inJustDecodeBounds=false;Bitmap b=BitmapFactory.decodeFile(input.getPath(),o);if(b==null)throw new IOException("Cover cannot be decoded");return b;}
    private static void write(Bitmap b,File output,int quality)throws IOException{try(FileOutputStream out=new FileOutputStream(output)){if(!b.compress(Bitmap.CompressFormat.JPEG,quality,out))throw new IOException("Cover encode");out.getFD().sync();}}
    static String normalize(File input,File output)throws IOException{
        Bitmap source=decode(input),canvas=null;
        try{Rect src=crop(source);int color=matte(source,src);canvas=Bitmap.createBitmap(480,660,Bitmap.Config.ARGB_8888);Canvas c=new Canvas(canvas);c.drawColor(color);float ratio=Math.min(480f/src.width(),660f/src.height()),w=src.width()*ratio,h=src.height()*ratio;RectF dst=new RectF((480-w)/2,(660-h)/2,(480+w)/2,(660+h)/2);c.drawBitmap(source,src,dst,new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG));write(canvas,output,84);if(output.length()>350*1024)write(canvas,output,68);if(output.length()<1||output.length()>350*1024)throw new IOException("Cover size");return String.format(Locale.ROOT,"#%06x",color&0xffffff);}finally{source.recycle();if(canvas!=null)canvas.recycle();}
    }
}
