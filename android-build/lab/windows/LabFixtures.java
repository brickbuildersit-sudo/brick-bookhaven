import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.zip.*;
import java.io.*;
import java.awt.*;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
class LabFixtures {
 static byte[] utf(String s){return s.getBytes(StandardCharsets.UTF_8);}
 static void put(ZipOutputStream z,String name,byte[] data,boolean stored)throws Exception{
  ZipEntry e=new ZipEntry(name);if(stored){CRC32 crc=new CRC32();crc.update(data);e.setMethod(ZipEntry.STORED);e.setSize(data.length);e.setCrc(crc.getValue());}z.putNextEntry(e);z.write(data);z.closeEntry();
 }
 static byte[] png(int n)throws Exception{
  BufferedImage img=new BufferedImage(320,480,BufferedImage.TYPE_INT_RGB);Graphics2D g=img.createGraphics();
  g.setColor(new Color(70*n%255,80,140));g.fillRect(0,0,320,480);g.setColor(Color.WHITE);g.setFont(new Font("SansSerif",Font.BOLD,20));g.drawString("Original QA page "+n,18,50);g.drawRect(20,80,280,360);g.dispose();ByteArrayOutputStream out=new ByteArrayOutputStream();ImageIO.write(img,"png",out);return out.toByteArray();
 }
 static void le(ByteArrayOutputStream o,long v,int count){for(int i=0;i<count;i++)o.write((int)(v>>(8*i))&255);}
 static byte[] header(int type,int flags,byte[] body)throws Exception{
  ByteArrayOutputStream p=new ByteArrayOutputStream();le(p,type,1);le(p,flags,2);le(p,7+body.length,2);p.write(body);CRC32 crc=new CRC32();crc.update(p.toByteArray());ByteArrayOutputStream h=new ByteArrayOutputStream();le(h,crc.getValue()&65535,2);h.write(p.toByteArray());return h.toByteArray();
 }
 static byte[] rarEntry(String name,byte[] data)throws Exception{
  var out=new ByteArrayOutputStream();byte[] n=utf(name);CRC32 crc=new CRC32();crc.update(data);
  le(out,data.length,4);le(out,data.length,4);le(out,3,1);le(out,crc.getValue(),4);le(out,0,4);le(out,20,1);le(out,48,1);le(out,n.length,2);le(out,33188,4);out.write(n);
  var full=new ByteArrayOutputStream();full.write(header(0x74,0x8000,out.toByteArray()));full.write(data);return full.toByteArray();
 }
 static String content(String text){return "BT /F1 20 Tf 40 740 Td ("+text+") Tj ET";}
 static void pdf(Path path)throws Exception{
  String c1=content("Original QA PDF page 1"),c2=content("Original QA PDF page 2");
  String[] objects={"<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
   "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>",
   "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>",
   "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
   "<< /Length "+c1.length()+" >>\nstream\n"+c1+"\nendstream","<< /Length "+c2.length()+" >>\nstream\n"+c2+"\nendstream"};
  var out=new ByteArrayOutputStream();out.write(utf("%PDF-1.4\n"));var offsets=new ArrayList<Integer>();for(int i=0;i<objects.length;i++){offsets.add(out.size());out.write(utf((i+1)+" 0 obj\n"+objects[i]+"\nendobj\n"));}
  int xref=out.size();out.write(utf("xref\n0 "+(objects.length+1)+"\n0000000000 65535 f \n"));for(int off:offsets)out.write(utf(String.format(Locale.ROOT,"%010d 00000 n \n",off)));out.write(utf("trailer\n<< /Size "+(objects.length+1)+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n"));Files.write(path,out.toByteArray());
 }
 public static void main(String[] args)throws Exception{
  Path d=Path.of(args[0]);Files.createDirectories(d);pdf(d.resolve("bookhaven-qa.pdf"));
  try(var z=new ZipOutputStream(Files.newOutputStream(d.resolve("bookhaven-qa.epub")))){
   put(z,"mimetype",utf("application/epub+zip"),true);
   put(z,"META-INF/container.xml",utf("<?xml version=\"1.0\"?><container version=\"1.0\" xmlns=\"urn:oasis:names:tc:opendocument:xmlns:container\"><rootfiles><rootfile full-path=\"OEBPS/content.opf\" media-type=\"application/oebps-package+xml\"/></rootfiles></container>"),false);
   put(z,"OEBPS/content.opf",utf("<?xml version=\"1.0\"?><package xmlns=\"http://www.idpf.org/2007/opf\" unique-identifier=\"id\" version=\"3.0\"><metadata xmlns:dc=\"http://purl.org/dc/elements/1.1/\"><dc:identifier id=\"id\">urn:qa:original</dc:identifier><dc:title>Original QA EPUB</dc:title><dc:language>en</dc:language><meta property=\"dcterms:modified\">2026-01-01T00:00:00Z</meta></metadata><manifest><item id=\"chapter\" href=\"chapter.xhtml\" media-type=\"application/xhtml+xml\"/></manifest><spine><itemref idref=\"chapter\"/></spine></package>"),false);
   put(z,"OEBPS/chapter.xhtml",utf("<html xmlns=\"http://www.w3.org/1999/xhtml\"><head><title>Original QA EPUB</title></head><body><h1>Original EPUB chapter</h1><p>This is an original synthetic reading fixture.</p></body></html>"),false);
  }
  try(var z=new ZipOutputStream(Files.newOutputStream(d.resolve("bookhaven-qa.cbz")))){for(int p=1;p<=3;p++)put(z,String.format("%03d.png",p),png(p),false);}
  try(var r=Files.newOutputStream(d.resolve("bookhaven-qa.cbr"))){r.write(new byte[]{82,97,114,33,26,7,0});r.write(header(0x73,0,new byte[6]));for(int p=1;p<=3;p++)r.write(rarEntry(String.format("%03d.png",p),png(p)));r.write(header(0x7b,0,new byte[0]));}
 }
}
