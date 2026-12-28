package lab.bookhaven.cbr;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import org.json.*;
import lab.bookhaven.logical.CbrPack;
import lab.bookhaven.logical.CbrAuthorityLab;

/** Reuses the actual isolated worker, then submits both refs to real native authority. */
public final class CbrAuthorityActivity extends CbrActivity {
    @Override protected String afterVerified(File original,File spool,JSONObject spec,String mode)throws Exception{
        CbrPack.Source source=new CbrPack.Source(spec.getString("sha"),spec.getLong("size"));
        JSONObject index=new JSONObject(new String(Files.readAllBytes(new File(spool,"index.json").toPath()),"UTF-8"));
        JSONArray rows=index.getJSONArray("rows");List<CbrPack.StagedPage> pages=new ArrayList<>();
        for(int i=0;i<rows.length();i++){
            JSONObject row=rows.getJSONObject(i);if(row.getInt("role")!=1)continue;
            String name=row.getString("name");JSONObject expected=spec.getJSONObject("entries").getJSONObject(name);
            File file=new File(spool,row.getString("file"));
            pages.add(new CbrPack.StagedPage(file.toPath(),name,"image/png",expected.getInt("width"),expected.getInt("height"),(int)file.length(),row.getString("sha")));
        }
        Path packs=new File(getFilesDir(),"prepared-packs").toPath();Files.createDirectories(packs);
        Path pack=packs.resolve(source.sha+".bhp");CbrPack.Built built;
        if(Files.exists(pack,LinkOption.NOFOLLOW_LINKS))built=CbrPack.recover(pack,source,spec.getString("packSha"),spec.getString("indexSha"));
        else{
            Path stage=Files.createTempDirectory(packs,"unpublished-").resolve("pack.bhp");
            built=CbrPack.build(stage,source,pages);
            if(!built.packSha.equals(spec.getString("packSha"))||!built.index.digest.equals(spec.getString("indexSha")))throw new IOException("Fixture pack parity");
            Files.move(stage,pack,StandardCopyOption.ATOMIC_MOVE);
        }
        String result=CbrAuthorityLab.importExact(new File(getFilesDir().getCanonicalFile(),"authority-v4").toPath(),original.toPath(),pack,source,built,mode);
        return " "+result;
    }
}
