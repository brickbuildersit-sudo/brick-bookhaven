package org.brick.bookhaven.r13;
import java.util.regex.Pattern;
/** Diagnostic-only data minimization: no arbitrary strings or arguments accepted. */
final class EvidencePolicy {
 static final String ORIGIN="https://appassets.androidplatform.net/prototype/";
 private static final Pattern RECEIPT=Pattern.compile("local_receipt imported=[0-9]{1,2} failed=[0-9]{1,2} duplicate=[0-9]{1,2} cancelled=[0-9]{1,2}");
 static boolean js(String source,String raw){
  if(source==null||raw==null||raw.length()>100||!raw.startsWith("BH_G12_JS "))return false;
  String msg=raw.substring(10);
  if(source.equals(ORIGIN+"sound-runtime.mjs"))return msg.matches("music_toggle=(true|false)|music_track=(herbs|snow)");
  if(source.equals(ORIGIN+"game.mjs")||source.equals(ORIGIN+"library-screen.mjs"))return msg.matches("local_files=[0-9]{1,2}")||RECEIPT.matcher(msg).matches();
  if(source.equals(ORIGIN+"library-batch.mjs"))return RECEIPT.matcher(msg).matches();
  if(source.equals(ORIGIN+"library-drive-dialog-r49.mjs"))return msg.matches("drive_ui=(submit|folder_open)");
  if(source.equals(ORIGIN+"private-updates-ui.mjs"))return msg.matches("update_ui=(open|link|download|check|cancel|install|retry)");
  return false;
 }
 static boolean drive(String state){return state!=null&&state.matches("catalog|catalogLegacy|connected|connecting|disconnected|error|importReady|importing|previewError|previewReady|rangeReady");}
 static boolean safeAuthority(String a){return "com.android.providers.downloads.documents".equals(a)||"com.android.externalstorage.documents".equals(a);}
 static boolean expectedName(String name){return "g12-integrated-synthetic.txt".equals(name);}
 static boolean packageAllowed(String p){return "org.brick.bookhaven.g12flowbase".equals(p)||"org.brick.bookhaven.g12flowcand".equals(p);}
}
