package lab.bookhaven.logical;

import android.app.Activity;
import android.content.Intent;
import android.os.Process;
import java.nio.file.*;
import org.json.JSONObject;

/** Runs only in the dedicated synthetic Activity foreground, not in the game or product. */
public final class MultiwriterController {
    private final Activity host;
    public MultiwriterController(Activity host){this.host=host;}
    public String run()throws Exception{
        Path root=MultiwriterProtocol.root(host);Path done=root.resolve("complete");
        if(Files.exists(done)){MultiwriterProtocol.cold(root);return "COLD_PASS rev8 shared2 receipts3";}
        MultiwriterProtocol.seed(root);
        for(int round=1;round<=4;round++)runRound(root,round);
        MultiwriterProtocol.retireAndVerify(root);MultiwriterProtocol.write(done,new JSONObject().put("revision",8));return "PASS rev8 shared2 receipts3";
    }
    private void runRound(Path root,int round)throws Exception{
        Path directory=Files.createDirectory(MultiwriterProtocol.round(root,round));long revision=round+1;
        host.startService(new Intent(host,MultiwriterService.WriterA.class).putExtra("round",round).putExtra("revision",revision));
        host.startService(new Intent(host,MultiwriterService.WriterB.class).putExtra("round",round).putExtra("revision",revision));
        Path a=directory.resolve("ready-A"),b=directory.resolve("ready-B");MultiwriterProtocol.waitFor(a,b);
        JSONObject readyA=MultiwriterProtocol.read(a),readyB=MultiwriterProtocol.read(b);
        MultiwriterProtocol.require(readyA.getLong("revision")==revision&&readyB.getLong("revision")==revision&&readyA.getInt("pid")!=readyB.getInt("pid")&&readyA.getInt("pid")!=Process.myPid()&&readyB.getInt("pid")!=Process.myPid(),"Invalid simultaneous barrier");
        MultiwriterProtocol.write(directory.resolve("go"),new JSONObject().put("revision",revision));
        Path ra=directory.resolve("result-A"),rb=directory.resolve("result-B");MultiwriterProtocol.waitFor(ra,rb);
        JSONObject resultA=MultiwriterProtocol.read(ra),resultB=MultiwriterProtocol.read(rb);
        MultiwriterProtocol.require(resultA.getInt("pid")==readyA.getInt("pid")&&resultB.getInt("pid")==readyB.getInt("pid"),"Process changed during race");
        MultiwriterProtocol.verifyRound(root,round,resultA,resultB);
        android.util.Log.i("BH_MULTIWRITER","ROUND_PASS "+round+" PID_A="+resultA.getInt("pid")+" PID_B="+resultB.getInt("pid")+" INITIAL="+resultA.getString("initial")+"/"+resultB.getString("initial"));
    }
}
