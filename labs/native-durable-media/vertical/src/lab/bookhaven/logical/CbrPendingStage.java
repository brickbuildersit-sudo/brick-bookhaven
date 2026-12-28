package lab.bookhaven.logical;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import org.json.*;
import lab.bookhaven.AndroidCatalog;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Native stage witness, bound to the exact durable pending Book. No renderer path. */
final class CbrPendingStage {
    private final Path authority,preparation;
    CbrPendingStage(Path root)throws IOException{
        authority=root.toRealPath(LinkOption.NOFOLLOW_LINKS);
        preparation=authority.getParent().resolve("cbr-preparation");
    }
    private Path receipt(UUID op){return authority.resolve("cbr-pending-"+op+".json");}
    private static String digest(Book b)throws IOException{return Codec.digestBooks(Collections.singletonMap(b.id,b));}
    private static void need(boolean v,String m)throws IOException{if(!v)throw new IOException(m);}
    private Path exactFile(String stage)throws IOException{
        need(stage.matches("unpublished-[A-Za-z0-9_-]{1,100}"),"CBR stage identity");
        Path dir=preparation.resolve(stage),file=dir.resolve("pages.bhp");
        need(Files.isDirectory(preparation,LinkOption.NOFOLLOW_LINKS)&&preparation.equals(preparation.toRealPath())&&Files.isDirectory(dir,LinkOption.NOFOLLOW_LINKS)&&dir.equals(dir.toRealPath())&&Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS)&&file.equals(file.toRealPath()),"CBR stage path");
        return file;
    }
    void record(UUID op,long revision,Book expected,CbrPackPreparer.Prepared prepared)throws IOException,JSONException{
        Ref source=expected.refs.get("source"),pack=expected.refs.get("comicPages");Path file=prepared.file;
        need(pack!=null&&pack.sha.equals(prepared.built.packSha)&&pack.size==prepared.built.index.packSize&&source.sha.equals(prepared.built.index.source.sha)&&source.size==prepared.built.index.source.size,"CBR stage witness");
        String stage=file.getParent().getFileName().toString();need(exactFile(stage).equals(file),"CBR stage path");
        JSONObject payload=new JSONObject().put("version",1).put("operation",op.toString()).put("before",revision).put("book",digest(expected)).put("stage",stage).put("source",source.sha).put("pack",pack.sha).put("index",prepared.built.index.digest);
        Path target=receipt(op);need(Files.notExists(target,LinkOption.NOFOLLOW_LINKS),"CBR stage operation exists");
        Path tmp=authority.resolve("cbr-stage-"+op+".tmp");
        try(FileOutputStream out=new FileOutputStream(Files.createFile(tmp).toFile())){out.write(payload.toString().getBytes("UTF-8"));out.getFD().sync();}
        Files.move(tmp,target,StandardCopyOption.ATOMIC_MOVE);AndroidCatalog.forceDirectory(authority);
    }
    CbrPackPreparer.Prepared recover(UUID op,long revision,Book expected)throws IOException,JSONException{
        Path target=receipt(op);
        need(Files.isRegularFile(target,LinkOption.NOFOLLOW_LINKS)&&Files.size(target)<=2048,"CBR stage receipt unavailable");
        JSONObject payload=new JSONObject(new String(Files.readAllBytes(target),"UTF-8"));Ref source=expected.refs.get("source"),pack=expected.refs.get("comicPages");
        JSONObject nativeRecord=new JSONObject(expected.legacyMetadata);
        need(payload.length()==8&&payload.getInt("version")==1&&payload.getString("operation").equals(op.toString())&&payload.getLong("before")==revision&&payload.getString("book").equals(digest(expected))&&payload.getString("source").equals(source.sha)&&payload.getString("pack").equals(pack.sha)&&payload.getString("index").equals(nativeRecord.getString("cbrIndexSha")),"CBR pending receipt mismatch");
        Path file=exactFile(payload.getString("stage"));CbrPack.Built built=CbrPack.recover(file,new CbrPack.Source(source.sha,source.size),pack.sha,payload.getString("index"));
        need(built.index.packSize==pack.size&&built.index.pages.size()==nativeRecord.getInt("cbrPageCount"),"CBR recovered pack mismatch");return new CbrPackPreparer.Prepared(file,built);
    }
}
