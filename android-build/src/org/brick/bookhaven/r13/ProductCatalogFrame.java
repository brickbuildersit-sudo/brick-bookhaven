package org.brick.bookhaven.r13;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.UUID;
import lab.bookhaven.logical.ProductCatalogWindow;
/** Fixed BHCW v1 binary framing; native authority owns lease binding. */
final class ProductCatalogFrame {
    static final int HEADER=72,READ=1,UPLOAD=2;
    private static final int MAGIC=0x42484357;
    static final class Decoded {final UUID nav;final long request;final ProductCatalogWindow window;Decoded(UUID nav,long request,ProductCatalogWindow window){this.nav=nav;this.request=request;this.window=window;}}
    private static int purposeCode(String p){if("original".equals(p))return 1;if("transcript".equals(p))return 2;if("migration".equals(p))return 3;if("derived".equals(p))return 4;if("comicPage".equals(p))return 5;if("cover".equals(p))return 6;throw new IllegalArgumentException("purpose");}
    private static String purpose(int x){switch(x){case 1:return "original";case 2:return "transcript";case 3:return "migration";case 4:return "derived";case 5:return "comicPage";case 6:return "cover";default:throw new IllegalArgumentException("purpose");}}
    private static void uuid(ByteBuffer b,UUID u){b.putLong(u.getMostSignificantBits());b.putLong(u.getLeastSignificantBits());}
    private static UUID uuid(ByteBuffer b){return new UUID(b.getLong(),b.getLong());}
    private static boolean directionAllowed(String p,int direction){return direction==UPLOAD?"migration".equals(p):direction==READ&&!"migration".equals(p);}
    private static boolean id(long x){return x>0&&x<=ProductCatalogWindow.MAX_SAFE;}
    static byte[] encode(UUID nav,long request,ProductCatalogWindow w,int direction){
        if(nav==null||w==null||!id(request)||!directionAllowed(w.purpose,direction))throw new IllegalArgumentException("frame");
        ByteBuffer b=ByteBuffer.allocate(HEADER+w.length()).order(ByteOrder.BIG_ENDIAN);b.putInt(MAGIC).put((byte)1).put((byte)direction).put((byte)purposeCode(w.purpose)).put((byte)0);uuid(b,nav);uuid(b,w.handle);b.putLong(request).putLong(w.revision).putLong(w.offset).putInt(w.length()).putInt(0);b.put(w.payload());return b.array();
    }
    private static void header(ByteBuffer b,int direction){if(b.getInt()!=MAGIC||b.get()!=1||b.get()!=direction)throw new IllegalArgumentException("frame header");}
    static Decoded decode(byte[] bytes,int direction){
        if(bytes==null||bytes.length<=HEADER||bytes.length>HEADER+ProductCatalogWindow.MAX_WINDOW||(direction!=READ&&direction!=UPLOAD))throw new IllegalArgumentException("frame size");
        ByteBuffer b=ByteBuffer.wrap(bytes).order(ByteOrder.BIG_ENDIAN);header(b,direction);String purpose=purpose(b.get()&255);if(!directionAllowed(purpose,direction))throw new IllegalArgumentException("direction");if(b.get()!=0)throw new IllegalArgumentException("frame reserved");UUID nav=uuid(b),handle=uuid(b);long request=b.getLong(),revision=b.getLong(),offset=b.getLong();int len=b.getInt();if(!id(request)||b.getInt()!=0||len!=bytes.length-HEADER)throw new IllegalArgumentException("frame length or ID");byte[] data=new byte[len];b.get(data);return new Decoded(nav,request,new ProductCatalogWindow(purpose,handle,revision,offset,data));
    }
}
