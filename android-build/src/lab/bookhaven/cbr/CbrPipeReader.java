package lab.bookhaven.cbr;

import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.security.MessageDigest;
import java.util.*;

/** Untrusted isolated-worker frames. No archive name is used as a path. */
public final class CbrPipeReader {
    static final int MAX_ENTRY=22*1024*1024,MAX_PAGES=1000,MAX_SELECTED=1600;
    static final long MAX_TOTAL=400L*1024*1024;
    public interface PageProof { void verify(File file,String name,String sha,int role) throws Exception; }
    public interface Progress { void staged(int rows) throws Exception; }
    private static final class FrameState {
        final Set<String> names=new HashSet<>();int pages,rows;long total;
        void terminal(DataInputStream input)throws IOException{if(input.readUnsignedShort()!=pages||input.readUnsignedShort()!=rows||pages<1||input.read()!=-1)throw new IOException("terminal");}
    }
    private static final class Entry {
        final int role,size;final String name;
        Entry(int role,int size,String name){this.role=role;this.size=size;this.name=name;}
    }
    private static Entry readEntry(DataInputStream input,FrameState state)throws IOException{
        if(++state.rows>MAX_SELECTED)throw new IOException("frame");
        int role=input.readUnsignedByte(),nameBytes=input.readUnsignedShort(),size=input.readInt();
        if(nameBytes<1||nameBytes>512||size<=0||size>MAX_ENTRY||state.total+size>MAX_TOTAL)throw new IOException("bounds");
        String name=decodeName(input,nameBytes);
        if(!state.names.add(name)||!validRole(name,role,size))throw new IOException("name or role");
        if(role==1&&++state.pages>MAX_PAGES)throw new IOException("pages");state.total+=size;return new Entry(role,size,name);
    }
    private static void stageEntry(DataInputStream input,File stage,int row,Entry entry,byte[] buffer,PageProof proof)throws Exception{
        File page=new File(stage,String.format(Locale.ROOT,"entry-%04d.bin",row));if(!page.createNewFile())throw new IOException("existing stage");
        MessageDigest sha=MessageDigest.getInstance("SHA-256");
        try(FileOutputStream out=new FileOutputStream(page)){
            for(int left=entry.size;left>0;){int count=Math.min(left,buffer.length);input.readFully(buffer,0,count);out.write(buffer,0,count);sha.update(buffer,0,count);left-=count;}
            out.getFD().sync();
        }
        proof.verify(page,entry.name,hex(sha.digest()),entry.role);
    }
    public static int receive(InputStream raw,File stage,PageProof proof,Progress progress) throws Exception {
        DataInputStream input=new DataInputStream(new BufferedInputStream(raw,65536));FrameState state=new FrameState();byte[] buffer=new byte[65536];
        while(true){int kind=input.readUnsignedByte();if(kind==255){state.terminal(input);return state.rows;}if(kind!=1)throw new IOException("frame");
            Entry entry=readEntry(input,state);stageEntry(input,stage,state.rows,entry,buffer,proof);progress.staged(state.rows);
        }
    }
    private static String decodeName(DataInputStream input,int length)throws IOException{
        byte[] bytes=new byte[length];input.readFully(bytes);
        String name=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
        if(name.startsWith("/")||name.contains("\\")||name.contains(":"))throw new IOException("path");
        for(String item:name.split("/",-1))if(item.isEmpty()||item.startsWith(".")||item.equals("__MACOSX"))throw new IOException("path");
        for(int i=0;i<name.length();i++)if(name.charAt(i)<32||name.charAt(i)==127)throw new IOException("control");
        return name;
    }
    private static boolean validRole(String name,int role,int bytes){
        String lower=name.toLowerCase(Locale.ROOT);int slash=lower.lastIndexOf('/');
        if(role==2)return lower.substring(slash+1).equals("comicinfo.xml")&&bytes<=65536;
        return role==1&&(lower.endsWith(".png")||lower.endsWith(".jpg")||lower.endsWith(".jpeg")||lower.endsWith(".webp"));
    }
    static String hex(byte[] digest){StringBuilder s=new StringBuilder();for(byte b:digest)s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();}
}
