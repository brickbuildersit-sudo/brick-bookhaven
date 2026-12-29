package org.brick.bookhaven.r13;
public final class EvidencePolicyTest {
 static int ok,neg;
 static void yes(boolean v){if(!v)throw new AssertionError("positive rejected");ok++;}
 static void no(boolean v){if(v)throw new AssertionError("negative allowed");neg++;}
 public static void main(String[] args){
  String o=EvidencePolicy.ORIGIN;
  yes(EvidencePolicy.js(o+"sound-runtime.mjs","BH_G12_JS music_toggle=false"));
  yes(EvidencePolicy.js(o+"sound-runtime.mjs","BH_G12_JS music_track=snow"));
  yes(EvidencePolicy.js(o+"library-screen.mjs","BH_G12_JS local_files=1"));
  yes(EvidencePolicy.js(o+"library-batch.mjs","BH_G12_JS local_receipt imported=1 failed=0 duplicate=0 cancelled=0"));
  yes(EvidencePolicy.js(o+"private-updates-ui.mjs","BH_G12_JS update_ui=link"));
  yes(EvidencePolicy.drive("catalog"));yes(EvidencePolicy.safeAuthority("com.android.providers.downloads.documents"));yes(EvidencePolicy.expectedName("g12-integrated-synthetic.txt"));yes(EvidencePolicy.packageAllowed("org.brick.bookhaven.g12currentlab"));
  no(EvidencePolicy.js("https://evil.invalid/prototype/sound-runtime.mjs","BH_G12_JS music_toggle=false"));
  no(EvidencePolicy.js(o+"sound-runtime.mjs?alias=1","BH_G12_JS music_toggle=false"));
  no(EvidencePolicy.js(o+"sound-runtime.mjs","BH_G12_JS music_track=source-secret"));
  no(EvidencePolicy.js(o+"sound-runtime.mjs","BH_G12_JS music_toggle=false\nsecret"));
  no(EvidencePolicy.js(o+"library-batch.mjs","BH_G12_JS local_receipt imported=1 failed=0 duplicate=0 cancelled=0 uri=secret"));
  no(EvidencePolicy.js(o+"library-batch.mjs","BH_G12_JS local_receipt imported=100 failed=0 duplicate=0 cancelled=0"));
  no(EvidencePolicy.js(o+"game.mjs","BH_G12_JS local_files=-1"));
  no(EvidencePolicy.js(o+"private-updates-ui.mjs","BH_G12_JS update_ui=password"));
  no(EvidencePolicy.js(o+"sound-runtime.mjs","BH_G12_JS update_ui=link"));
  no(EvidencePolicy.js(null,"BH_G12_JS music_toggle=true"));
  no(EvidencePolicy.js(o+"sound-runtime.mjs",null));
  no(EvidencePolicy.drive("catalog bearer=secret"));
  no(EvidencePolicy.safeAuthority("com.android.providers.contacts"));
  no(EvidencePolicy.expectedName("personal.txt"));
  no(EvidencePolicy.packageAllowed("org.brick.bookhaven"));
  yes(EvidencePolicy.js(o+"game.mjs","BH_G12_JS panel=settings"));
  yes(EvidencePolicy.js(o+"game.mjs","BH_G12_JS panel=room"));
  yes(EvidencePolicy.authorityKind("com.android.providers.media.documents").equals("media_documents"));
  String permission="android.permission.MANAGE_DOCUMENTS";
  yes(EvidencePolicy.expectedProvider("downloads","com.android.providers.downloads",true,true,permission));
  yes(EvidencePolicy.expectedProvider("media_documents","com.google.android.providers.media.module",true,true,permission));
  no(EvidencePolicy.expectedProvider("media_documents","attacker",true,true,permission));
  no(EvidencePolicy.expectedProvider("media_documents","com.android.providers.media.module",false,true,permission));
  no(EvidencePolicy.expectedProvider("media_documents","com.android.providers.media.module",true,false,permission));
  no(EvidencePolicy.expectedProvider("media_documents","com.android.providers.media.module",true,true,"other"));
  no(EvidencePolicy.expectedProvider("other","com.android.providers.media.module",true,true,permission));
  no(EvidencePolicy.expectedProvider("downloads","com.android.providers.media.module",true,true,permission));
  no(EvidencePolicy.safeAuthority("0@com.android.providers.media.documents"));
  no(EvidencePolicy.safeAuthority("com.android.providers.media.documents.other"));
  no(EvidencePolicy.js(o+"library-screen.mjs","BH_G12_JS panel=settings"));
  yes(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS surface=settings"));
  yes(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS touch=settings music 393 748 150 450 690 1"));
  yes(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS pointer=music"));
  yes(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS frame=settings 2"));
  no(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS frame=settings -2"));
  yes(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS reader_fixture=visible_exact_excerpt"));
  no(EvidencePolicy.js(o+"touch-witness.mjs?bad=1","BH_G12_JS surface=settings"));
  no(EvidencePolicy.js(o+"game.mjs","BH_G12_JS pointer=music"));
  no(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS touch=settings music -1 748 150 450 690 1"));
  no(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS pointer=credential"));
  no(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS reader_fixture=visible_exact_excerpt text=x"));
  yes(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS gesture=settings 393 748 13 660 250 690 7 90 386 680 0 250 1"));
  yes(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS pointer=sheet_scroll"));
  yes(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS sheet_scroll=100 2"));
  no(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS gesture=room 393 748 13 660 250 690 7 90 386 680 0 250 1"));
  no(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS sheet_scroll=100 2 raw=secret"));
  yes(EvidencePolicy.drive("catalogV2"));
  yes(EvidencePolicy.js(o+"drive-catalog-port.mjs","BH_G12_JS catalog_ui=folder 0 5 false owner=current"));
  yes(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS gesture_origin=sheet 13 660"));
  no(EvidencePolicy.js(o+"drive-catalog-port.mjs","BH_G12_JS catalog_ui=folder 0 5 false owner=foreign"));
  no(EvidencePolicy.js(o+"game.mjs","BH_G12_JS catalog_ui=folder 0 5 false owner=current"));
  no(EvidencePolicy.js(o+"touch-witness.mjs","BH_G12_JS gesture_origin=sheet -1 660"));
  System.out.println("G12 evidence policy "+ok+" positive "+neg+" negative PASS");
 }
}
