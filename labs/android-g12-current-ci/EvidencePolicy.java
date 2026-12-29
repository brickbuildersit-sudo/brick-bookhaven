package org.brick.bookhaven.r13;
import java.util.regex.Pattern;
/** Diagnostic-only data minimization: no arbitrary strings or arguments accepted. */
final class EvidencePolicy {
 static final String ORIGIN="https://appassets.androidplatform.net/prototype/";
 private static final Pattern RECEIPT=Pattern.compile("local_receipt imported=[0-9]{1,2} failed=[0-9]{1,2} duplicate=[0-9]{1,2} cancelled=[0-9]{1,2}");
 static boolean js(String source,String raw){
  if(source==null||raw==null||raw.length()>160||!raw.startsWith("BH_G12_JS "))return false;
  String msg=raw.substring(10);
  if(source.equals(ORIGIN+"touch-witness.mjs"))return msg.matches("surface=(room|settings|reader|library|updates|other)|frame=(room|settings|reader|library|updates|other) [0-9]{1,4}|touch=(room|settings|reader|library|updates|other) (settings|music|track|updates|room|library|close) [0-9]{1,4} [0-9]{1,4} [0-9]{1,4} [0-9]{1,4} [0-9]{1,4} [0-9]{1,4}|gesture=settings(?: [0-9]{1,4}){13}|sheet_scroll=[0-9]{1,4} [0-9]{1,4}|gesture_origin=(sheet|interactive|outside|dock|other) [0-9]{1,4} [0-9]{1,4}|pointer=(settings|music|track|updates|room|library|close|sheet_scroll|other_dock|other)|reader_fixture=visible_exact_excerpt|reader_mode=active");
  if(source.equals(ORIGIN+"drive-catalog-port.mjs"))return msg.matches("catalog_ui=(root_first|root_next|folder|other) [0-9]{1,2} [0-9]{1,2} (true|false) owner=current");
  if(source.equals(ORIGIN+"sound-runtime.mjs"))return msg.matches("music_toggle=(true|false)|music_track=(herbs|snow)");
  if(source.equals(ORIGIN+"game.mjs"))return msg.matches("panel=(settings|library|reader|updates|room)|local_files=[0-9]{1,2}")||RECEIPT.matcher(msg).matches();
  if(source.equals(ORIGIN+"library-screen.mjs"))return msg.matches("local_files=[0-9]{1,2}");
  if(source.equals(ORIGIN+"library-batch.mjs"))return RECEIPT.matcher(msg).matches();
  if(source.equals(ORIGIN+"library-drive-dialog-r49.mjs"))return msg.matches("drive_ui=(submit|folder_open)");
  if(source.equals(ORIGIN+"private-updates-ui.mjs"))return msg.matches("update_ui=(open|link|download|check|cancel|install|retry)");
  return false;
 }
 static boolean drive(String state){return state!=null&&state.matches("catalog|catalogV2|catalogLegacy|connected|connecting|disconnected|error|importReady|importing|previewError|previewReady|rangeReady");}
 static String authorityKind(String a){
  if("com.android.providers.downloads.documents".equals(a))return "downloads";
  if("com.android.externalstorage.documents".equals(a))return "external_storage";
  if("com.android.providers.media.documents".equals(a))return "media_documents";
  return "other";
 }
 static boolean expectedProvider(String kind,String pkg,boolean system,boolean grant,String permission){
  if(!system||!grant||!"android.permission.MANAGE_DOCUMENTS".equals(permission))return false;
  if("downloads".equals(kind))return "com.android.providers.downloads".equals(pkg);
  if("external_storage".equals(kind))return "com.android.externalstorage".equals(pkg);
  return "media_documents".equals(kind)&&("com.android.providers.media".equals(pkg)||"com.android.providers.media.module".equals(pkg)||"com.google.android.providers.media.module".equals(pkg));
 }
 static boolean safeAuthority(String a){return !"other".equals(authorityKind(a));}
 static boolean expectedName(String name){return "g12-integrated-synthetic.txt".equals(name);}
 static boolean packageAllowed(String p){return "org.brick.bookhaven.g12currentlab".equals(p);}
}
