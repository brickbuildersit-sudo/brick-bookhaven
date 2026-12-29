package org.brick.bookhaven.r13;
import java.nio.ByteBuffer;import java.nio.ByteOrder;import java.util.UUID;
/** Exactly 64 bytes: BHWD v1, doc UUID, handle UUID, request, generation, offset, payload size, flags. */
final class DriveWindowHeader {
 static final int BYTES=64;
 static byte[] encode(String nav,String handle,long request,int generation,long offset,byte[] bytes,boolean eof){
  if(bytes==null||bytes.length<1||bytes.length>ProductDriveWindowProtocol.MAX_WINDOW||request<1||request>9007199254740991L||generation<0||offset<0||offset+bytes.length>ProductDriveWindowProtocol.MAX_TRANSFER||handle==null||!handle.matches("[a-f0-9]{32}"))throw new IllegalArgumentException("window header");
  UUID doc=UUID.fromString(nav),h=UUID.fromString(handle.substring(0,8)+"-"+handle.substring(8,12)+"-"+handle.substring(12,16)+"-"+handle.substring(16,20)+"-"+handle.substring(20));
  ByteBuffer b=ByteBuffer.allocate(BYTES+bytes.length).order(ByteOrder.BIG_ENDIAN);b.put((byte)'B').put((byte)'H').put((byte)'W').put((byte)'D');b.put((byte)1).put((byte)(eof?1:0)).putShort((short)0);b.putLong(doc.getMostSignificantBits()).putLong(doc.getLeastSignificantBits()).putLong(h.getMostSignificantBits()).putLong(h.getLeastSignificantBits());b.putLong(request).putInt(generation).putLong(offset).putInt(bytes.length);b.put(bytes);return b.array();
 }
}
