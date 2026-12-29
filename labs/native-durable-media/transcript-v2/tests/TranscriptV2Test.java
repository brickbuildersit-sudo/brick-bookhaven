package lab.bookhaven.transcript;

import java.io.IOException;
import java.util.*;
import static lab.bookhaven.transcript.TranscriptV2.*;
public class TranscriptV2Test {
    private static int tests=0;
    private interface Attempt{void run()throws IOException;}
    private static void check(boolean ok,String what){if(!ok)throw new AssertionError(what);tests++;}
    private static void deny(Attempt a)throws IOException{try{a.run();throw new AssertionError("Accepted invalid input");}catch(IOException expected){tests++;}}
    private static Map<String,Object> fields(Object... entries){
        Map<String,Object> m=new LinkedHashMap<>();for(int i=0;i<entries.length;i+=2)m.put((String)entries[i],entries[i+1]);return m;
    }
    private static String oldDigest(String raw)throws Exception {
        StringBuilder hex=new StringBuilder();
        for(byte b:java.security.MessageDigest.getInstance("SHA-256").digest(raw.getBytes(java.nio.charset.StandardCharsets.UTF_8)))hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
        return hex.toString();
    }
    private static Owner source(int pages)throws IOException{return new Owner(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),String.join("",Collections.nCopies(64,"a")),1030,pages);}
    private static Page one(Owner o,int n,Extraction e,Integer c,int regions,String text)throws IOException{
        List<Block> b=text.isEmpty()?Collections.emptyList():Collections.singletonList(new Block("p"+n+"-b0","paragraph",text,n,null,0,null));
        return page(o,n,"es",e,c,regions,b,Collections.emptyList(),text.isEmpty()?0:text.length()+2,512);
    }
    public static void main(String[] ignored)throws Exception{
        Owner o=source(4);Cursor initial=initial(o,"es");
        Page nativePage=one(o,1,Extraction.NATIVE,null,0,"Hola");Cursor a=advance(initial,o,nativePage,"");
        check(a.done==1&&a.textPages==1&&a.chars==6&&a.attempted==0,"native");
        List<Block> blocks=Arrays.asList(new Block("p2-b0","heading","Capítulo",2,"p2-b0",0,null),new Block("p2-b1","paragraph","Izq 😀",2,"p2-b0",10,null),new Block("p2-b2","paragraph","Derecha",2,"p2-b0",18,null),new Block("p2-b3","page-number","4",2,"p2-b0",27,null));
        Page ocr=page(o,2,"es",Extraction.OCR,74,2,blocks,Collections.singletonList(new Chapter("p2-b0","Capítulo")),30,2048);
        Cursor b=advance(a,o,ocr,"es");
        check(b.done==2&&b.textPages==2&&b.chars==36&&b.ocrPages==1&&b.attempted==1&&b.lowConfidence==1,"ocr");
        check(ocr.blocks.get(1).text.equals("Izq 😀")&&ocr.blocks.get(2).text.equals("Derecha"),"order, UTF16");
        String receipt=receipt(o,ocr,b);check(receipt.length()==64&&receipt.equals(receipt(o,ocr,b)),"deterministic receipt");
        Cursor restored=restore(o,b.done,b.textPages,b.emptyPages,b.chars,b.ocrPages,b.attempted,b.lowConfidence,b.unknownConfidence,b.language,b.detectedLanguage,b.status);
        check(receipt.equals(receipt(o,ocr,restored)),"cold cursor receipt");
        Page blank=one(o,3,Extraction.EMPTY,null,0,"");Cursor c=advance(restored,o,blank,"es");
        check(c.done==3&&c.emptyPages==1&&c.attempted==2&&c.ocrPages==1&&c.status==Status.PREPARING,"blank");
        Page last=one(o,4,Extraction.OCR,null,1,"Última");Cursor d=advance(c,o,last,"es");
        check(d.done==4&&d.status==Status.READY&&d.unknownConfidence==1&&d.lowConfidence==1&&d.ocrPages==2&&d.attempted==3,"unknown confidence distinct");
        deny(()->advance(d,o,last,"es"));deny(()->advance(a,o,last,"es"));deny(()->advance(initial,o,one(source(4),1,Extraction.NATIVE,null,0,"Otro"),""));
        deny(()->advance(a,source(4),ocr,"es"));deny(()->advance(restored,o,blank,"en"));deny(()->receipt(source(4),ocr,b));
        deny(()->one(o,1,Extraction.NATIVE,3,0,"x"));deny(()->one(o,1,Extraction.OCR,101,2,"x"));deny(()->one(o,1,Extraction.OCR,-1,2,"x"));deny(()->one(o,1,Extraction.OCR,80,0,"x"));deny(()->one(o,1,Extraction.OCR,80,3,"x"));deny(()->one(o,1,Extraction.EMPTY,80,1,"x"));deny(()->one(o,1,Extraction.NATIVE,null,0,""));deny(()->one(o,5,Extraction.NATIVE,null,0,"x"));
        deny(()->page(o,1,"es",Extraction.NATIVE,null,0,Collections.singletonList(new Block("p2-b0","paragraph","x",2,null,0,null)),Collections.emptyList(),3,128));
        deny(()->page(o,1,"es",Extraction.NATIVE,null,0,Collections.singletonList(new Block("p1-b0","paragraph","x",1,null,1,null)),Collections.emptyList(),3,128));
        deny(()->page(o,1,"es",Extraction.NATIVE,null,0,Collections.singletonList(new Block("p1-b0","heading","x",1,"p1-b0",0,null)),Collections.emptyList(),3,128));
        deny(()->page(o,1,"es",Extraction.NATIVE,null,0,Collections.singletonList(new Block("p1-b0","paragraph","x",1,null,0,null)),Collections.emptyList(),3,MAX_RECORD_BYTES+1));
        deny(()->page(o,1,"es",Extraction.NATIVE,null,0,Collections.singletonList(new Block("p1-b0","paragraph","\uD800",1,null,0,null)),Collections.emptyList(),3,128));
        deny(()->page(o,1,"bad @",Extraction.EMPTY,null,0,Collections.emptyList(),Collections.emptyList(),0,128));
        deny(()->restore(o,1,2,0,0,0,0,0,0,"es","",Status.PREPARING));
        deny(()->restore(o,1,1,0,0,0,0,Integer.MAX_VALUE,Integer.MAX_VALUE,"es","",Status.PREPARING));
        deny(()->restore(o,1,1,0,0,0,0,0,0,"es","",Status.READY));
        deny(()->source(1201));deny(()->source(0));
        Map<String,Object> raw=fields("version",1,"format","pdf","sourcePage",2,"language","es","extraction","ocr","ocrConfidence",74,"ocrRegions",2,
            "blocks",Arrays.asList(fields("id","p2-b0","kind","heading","text","Capítulo","sourcePage",2,"chapter","p2-b0","offset",0,"sourceRef",null),
                fields("id","p2-b1","kind","paragraph","text","Izq 😀","sourcePage",2,"chapter","p2-b0","offset",10,"sourceRef",null),
                fields("id","p2-b2","kind","paragraph","text","Derecha","sourcePage",2,"chapter","p2-b0","offset",18,"sourceRef",null),
                fields("id","p2-b3","kind","page-number","text","4","sourcePage",2,"chapter","p2-b0","offset",27,"sourceRef",null)),
            "chapters",Collections.singletonList(fields("id","p2-b0","title","Capítulo")),"length",30);
        Page decoded=TranscriptFields.decode(o,2,raw,2048);check(receipt.equals(receipt(o,decoded,advance(a,o,decoded,"es"))),"strict extractor shape");
        for(Object badValue:Arrays.asList(true,"74",74.5,Double.NaN,Double.POSITIVE_INFINITY)){
            raw.put("ocrConfidence",badValue);deny(()->TranscriptFields.decode(o,2,raw,2048));
        }
        raw.put("ocrConfidence",74);raw.put("ocrRegions",true);deny(()->TranscriptFields.decode(o,2,raw,2048));raw.put("ocrRegions",2);
        raw.put("unexpected","x");deny(()->TranscriptFields.decode(o,2,raw,2048));raw.remove("unexpected");
        raw.remove("ocrConfidence");deny(()->TranscriptFields.decode(o,2,raw,2048));raw.put("ocrConfidence",74);
        deny(()->TranscriptFields.decode(o,1,raw,2048));deny(()->TranscriptFields.decode(o,2,raw,MAX_RECORD_BYTES+1));
        raw.put("sourcePage",2.5);deny(()->TranscriptFields.decode(o,2,raw,2048));
        Owner legacy=source(2);Cursor l0=initial(legacy,"es");
        String rawD="{\"version\":1,\"format\":\"pdf\",\"sourcePage\":1,\"language\":\"es\",\"extraction\":\"native\",\"ocrConfidence\":null,\"ocrRegions\":0,\"blocks\":[{\"id\":\"p1-b0\",\"kind\":\"paragraph\",\"text\":\"Hola\",\"sourcePage\":1,\"chapter\":null,\"offset\":0,\"sourceRef\":null}],\"chapters\":[],\"length\":6}",
            rawM="{\"schema\":2,\"total\":2,\"size\":"+legacy.size+",\"done\":1,\"textPages\":[1],\"emptyPages\":0,\"charCount\":6,\"language\":\"es\",\"status\":\"preparing\",\"ocrPages\":[],\"ocrAttemptedPages\":0,\"ocrLowConfidencePages\":0,\"error\":\"\"}";
        Map<String,Object> legacyDoc=fields("version",1,"format","pdf","sourcePage",1,"language","es","extraction","native","ocrConfidence",null,"ocrRegions",0,
            "blocks",Collections.singletonList(fields("id","p1-b0","kind","paragraph","text","Hola","sourcePage",1,"chapter",null,"offset",0,"sourceRef",null)),
            "chapters",Collections.emptyList(),"length",6);
        Map<String,Object> legacyMeta=fields("schema",2,"total",2,"size",legacy.size,"done",1,"textPages",Collections.singletonList(1),"emptyPages",0,"charCount",6,
            "language","es","status","preparing","ocrPages",Collections.emptyList(),"ocrAttemptedPages",0,"ocrLowConfidencePages",0,"error","");
        LegacyV1.StrictParser parser=value->{
            if(rawD.equals(value))return legacyDoc;if(rawM.equals(value))return legacyMeta;throw new IOException("Unexpected raw bytes");
        };
        String legacyDigest=oldDigest(rawD+"\n"+rawM);
        LegacyV1.Verified imported=LegacyV1.validate(legacy,l0,1,legacy.sha,rawD,rawM,legacyDigest,parser);
        check(imported.cursor.done==1&&imported.cursor.chars==6&&imported.receipt.length()==64,"validated legacy mapping");
        deny(()->LegacyV1.validate(legacy,l0,1,legacy.sha,rawD,rawM,"0",parser));
        deny(()->LegacyV1.validate(legacy,l0,2,legacy.sha,rawD,rawM,legacyDigest,parser));
        deny(()->LegacyV1.validate(legacy,l0,1,"b",rawD,rawM,legacyDigest,parser));
        legacyMeta.put("charCount",7);deny(()->LegacyV1.validate(legacy,l0,1,legacy.sha,rawD,rawM,legacyDigest,parser));legacyMeta.put("charCount",6);
        Owner empty=source(1);check(advance(initial(empty,"es"),empty,one(empty,1,Extraction.EMPTY,null,2,""),"").status==Status.NO_TEXT,"no text final");
        Owner large=source(MAX_SOURCE_PAGES);Cursor cursor=initial(large,"es");
        for(int i=1;i<=large.total;i++){Page p=one(large,i,i%2==0?Extraction.OCR:Extraction.NATIVE,i%2==0?70:null,i%2==0?2:0,"Original page "+i);Cursor next=advance(cursor,large,p,"es");check(receipt(large,p,next).length()==64,"bounded stream");cursor=next;}
        check(cursor.done==1200&&cursor.status==Status.READY&&cursor.ocrPages==600&&cursor.lowConfidence==600,"1200 source pages");
        System.out.println("TranscriptV2 pure JVM "+tests+" checks PASS (no Android runtime)");
    }
}
