#!/usr/bin/env python3
"""Private staged auth/catalog cut. Transfer RPC remains legacy, no production enable."""
from pathlib import Path
import hashlib,shutil,sys
source,original,target=map(Path,sys.argv[1:]);here=Path(__file__).resolve().parent
assert not target.exists()
def pin(p,h):
 b=p.read_bytes();assert hashlib.sha256(b).hexdigest()==h,('preimage drift',p);return b.decode()
def one(s,a,b):
 assert s.count(a)==1,('anchor drift',a[:120]);return s.replace(a,b)
n=source/'src/org/brick/bookhaven/r13';main=pin(n/'MainActivity.java','0ab6fbf33e2f0014c09209d3970ba17658ed3455839c2e095b6baa3e3b324867');drive=pin(n/'NativeDriveController.java','0c85b95f270766dce8498d5a7255a7568d625b9a5c19c5972258b414f41d6795');ui=pin(original/'prototype/original-catalog-r49.mjs','ba4a5ea1218bb60c9bf8f823ff9186719f5567c68a6593fa4fcc9b91a47d6829')
main=one(main,'    private SecureRoomMusicChannel secureRoomMusic;','    private SecureRoomMusicChannel secureRoomMusic;\n    private SecureDriveCatalogChannel secureDriveCatalog;')
main=one(main,'drive=new NativeDriveController(this,this::trustedDrivePage,this::trustedBridgeCall,js->{if(view!=null&&trustedDrivePage())view.evaluateJavascript(js,null);});','''drive=new NativeDriveController(this,this::trustedDrivePage,this::trustedBridgeCall,data->{if(secureDriveCatalog!=null)secureDriveCatalog.event(data);});
        secureDriveCatalog=new SecureDriveCatalogChannel(view,secureUpdates.url(),new SecureDriveCatalogChannel.Port(){
            public void connect(){drive.typedConnectCatalog();}
            public void page(String folder,String cursor){drive.typedCatalogPage(folder,cursor);}
            public void disconnect(){drive.typedDisconnectCatalog();}
            public void cancelCatalog(){drive.typedCancelCatalog();}
            public void revokeDocument(){drive.revokeCatalogDocument();}
        });secureDriveCatalog.install();''')
main=one(main,'secureRoomMusic.started(url);speech.pageChanged();','secureRoomMusic.started(url);secureDriveCatalog.started(url);speech.pageChanged();')
main=one(main,'destroyed=true;if(secureRoomMusic!=null)','destroyed=true;if(secureDriveCatalog!=null){secureDriveCatalog.close();secureDriveCatalog=null;}if(secureRoomMusic!=null)')
for method in ['connectOriginalLibrary','connectOriginalLibraryV2','refreshOriginalLibrary','disconnectOriginalLibrary']:
 main=one(main,'        @JavascriptInterface public void '+method+'(){if(drive!=null)drive.'+method+'();}\n','')
main=one(main,'        @JavascriptInterface public void refreshOriginalLibraryV2(String folder,String cursor){if(drive!=null)drive.refreshOriginalLibraryV2(folder,cursor);}\n','')
assert main.count('@JavascriptInterface')==18  # 23 prior minus 5 auth/catalog methods; legacy transfer cancel now transfer-only.
# Native all outgoing Drive events use an object sink; auth dialog ownership revoked with document.
drive=one(drive,'java.util.function.Consumer<String> emit','java.util.function.Consumer<JSONObject> emit') if drive.count('java.util.function.Consumer<String> emit')==1 else drive.replace('java.util.function.Consumer<String> emit','java.util.function.Consumer<JSONObject> emit')
drive=one(drive,'    private boolean driveV2Operation;','    private boolean driveV2Operation,driveCatalogOperation,driveAuthOperation;\n    private AlertDialog catalogPrompt;')
drive=one(drive,'emit.accept("window.dispatchEvent(new CustomEvent(\'bh-original-library\',{detail:"+data.toString()+"}))");','emit.accept(data);')
drive=one(drive,'    void close(){destroyed=true;','    void close(){dismissCatalogPrompt();destroyed=true;')
drive=one(drive,'    private void openOriginalPrompt(boolean v2){','''    private void dismissCatalogPrompt(){AlertDialog current=catalogPrompt;catalogPrompt=null;if(current!=null)current.dismiss();drivePrompt=false;}
    private void requireCatalogHost(){if(destroyed||!trusted.getAsBoolean())throw new IllegalStateException("DRIVE_CATALOG_CLOSED");}
    void typedConnectCatalog(){requireCatalogHost();if(driveBusy||drivePrompt)throw new IllegalStateException("DRIVE_BUSY");openOriginalPrompt(true);}
    void typedCatalogPage(String folder,String cursor){requireCatalogHost();if(folder==null||cursor==null||(!folder.isEmpty()&&!driveV2Folders.contains(folder))||(!cursor.isEmpty()&&!folder.equals(driveV2Cursors.get(cursor)))||driveBusy&&!drivePreview)throw new IllegalStateException("DRIVE_PAGE_DENIED");refreshOriginalLibraryV2(folder,cursor);}
    void typedDisconnectCatalog(){requireCatalogHost();dismissCatalogPrompt();disconnectOriginalLibrary();}
    void typedCancelCatalog(){requireCatalogHost();if(driveBusy&&!driveCatalogOperation)throw new IllegalStateException("CATALOG_CANCEL_WRONG_KIND");if(drivePrompt){dismissCatalogPrompt();return;}if(driveCatalogOperation){boolean auth=driveAuthOperation;driveGeneration++;driveBusy=false;drivePreview=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;clearDriveFiles();if(auth){driveExecutor.execute(originalDrive::clear);driveTitles=Collections.emptyMap();clearDriveV2();driveEvent("disconnected","Conexión cancelada; vuelve a conectar.",null);}}}
    void revokeCatalogDocument(){if(destroyed)return;dismissCatalogPrompt();driveGeneration++;driveBusy=false;drivePreview=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;driveTitles=Collections.emptyMap();clearDriveV2();clearDriveFiles();driveExecutor.execute(originalDrive::clear);}
    private void openOriginalPrompt(boolean v2){''')
# Bind positive click to exact prompt generation; a future page cannot reuse an old dialog.
drive=one(drive,'        drivePrompt=true;\n        final boolean[] submitted={false};','        drivePrompt=true;final int promptGeneration=driveGeneration;\n        final boolean[] submitted={false};')
drive=one(drive,'if(destroyed||!trusted.getAsBoolean()){Arrays.fill(password,\'\\0\');return;}','if(destroyed||promptGeneration!=driveGeneration||!trusted.getAsBoolean()){Arrays.fill(password,\'\\0\');return;}')
drive=one(drive,'int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=false;driveTitles=Collections.emptyMap();clearDriveV2();clearDriveFiles();driveEvent("connecting","Conectando con la biblioteca original…",null);','int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=false;driveCatalogOperation=true;driveAuthOperation=true;driveTitles=Collections.emptyMap();clearDriveV2();clearDriveFiles();driveEvent("connecting","Conectando con la biblioteca original…",null);')
drive=one(drive,'dialog.setOnDismissListener(d->{field.getText().clear();drivePrompt=false;if(!submitted[0])driveEvent("error","Conexión cancelada; no se envió la clave.",null);});','catalogPrompt=dialog;dialog.setOnDismissListener(d->{field.getText().clear();boolean owns=catalogPrompt==dialog;if(owns){catalogPrompt=null;drivePrompt=false;}if(owns&&!submitted[0]&&promptGeneration==driveGeneration)driveEvent("error","Conexión cancelada; no se envió la clave.",null);});')
# Finish flags consistently for catalog and transfers; transfer-only cancellation excludes typed catalog.
drive=drive.replace('driveBusy=false;driveV2Operation=false;','driveBusy=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;')
drive=one(drive,'int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=true;clearDriveFiles();\n                if(folder.isEmpty()','int generation=++driveGeneration;driveBusy=true;drivePreview=false;driveV2Operation=true;driveCatalogOperation=true;driveAuthOperation=false;clearDriveFiles();\n                if(folder.isEmpty()')
drive=one(drive,'if(!trusted.getAsBoolean()||!driveV2Operation)return;driveGeneration++;','if(!trusted.getAsBoolean()||!driveV2Operation||driveCatalogOperation)return;driveGeneration++;')
drive=one(drive,'publishCatalogV2(generation,folder,page)','publishCatalogV2(generation,folder,cursor,page)')
drive=one(drive,'private void publishCatalogV2(int generation,String folder,CatalogPage page)','private void publishCatalogV2(int generation,String folder,String cursor,CatalogPage page)')
drive=one(drive,'new JSONObject().put("folder",folder).put("folders",page.folders)','new JSONObject().put("folder",folder).put("cursor",cursor).put("folders",page.folders)')
# Explicit disconnect clears catalog flag, legacy imports remain authorized only by existing membership.
drive=one(drive,'driveBusy=true;drivePreview=false;driveV2Operation=false;driveTitles=Collections.emptyMap();clearDriveV2();clearDriveFiles();','driveBusy=true;drivePreview=false;driveV2Operation=false;driveCatalogOperation=false;driveAuthOperation=false;driveTitles=Collections.emptyMap();clearDriveV2();clearDriveFiles();')
assert 'bh-original-library' not in drive and 'Consumer<String> emit' not in drive
# Active JS catalog controller uses new typed port, only transfer-only RPC still legacy.
ui=one(ui,"import {validRarSignature} from './rar-signature.mjs';","import {validRarSignature} from './rar-signature.mjs';\nimport {createDriveCatalogPort} from './drive-catalog-port.mjs';")
ui=one(ui," const supportsV2=()=>typeof api()?.refreshOriginalLibraryV2==='function'&&typeof api()?.importOriginalBook==='function';"," const catalogPort=createDriveCatalogPort(host);\n const supportsV2=()=>!!catalogPort;\n let catalogTimer=null;\n function clearCatalogTimer(){if(catalogTimer!==null)host.clearTimeout(catalogTimer);catalogTimer=null;}\n function armCatalogTimer(token){clearCatalogTimer();catalogTimer=host.setTimeout(()=>{if(token===scanToken&&['refreshing','connecting'].includes(phase)){scanToken++;phase='cancelling';void catalogPort.cancelCatalog().catch(()=>{}).finally(()=>stopScan('La consulta no recibió confirmación.','partial'));}},40000);}")
ui=one(ui," phase='idle';current=null;pending=[];message=reason;catalogStatus=result;"," clearCatalogTimer();phase='idle';current=null;pending=[];message=reason;catalogStatus=result;")
ui=one(ui," try{api().refreshOriginalLibraryV2(next.folder,next.cursor);}catch{stopScan('No se pudo consultar el catálogo.',catalog.length?'partial':'error');}"," const token=scanToken;armCatalogTimer(token);void catalogPort.page(next.folder,next.cursor).catch(()=>{if(token===scanToken&&current===next&&phase==='refreshing')stopScan('No se pudo consultar el catálogo.',catalog.length?'partial':'error');});")
a=ui.index(' function startSync(){');b=ui.index(' function legacyCatalog(',a)
ui=ui[:a]+''' function startSync(){
 if(state().busy)return false;last=null;cancelled=false;paused=false;
 if(!catalogPort){message='El catálogo seguro no está disponible en esta aplicación.';catalogStatus='error';emit();return false;}
 const token=++scanToken;catalog=[];folders=[];catalogStatus='scanning';phase=connected?'refreshing':'connecting';message=connected?'Consultando metadatos…':'Conectando Drive…';emit();
 if(connected){beginScan();return true;}void catalogPort.connect().catch(()=>{if(token===scanToken&&phase==='connecting')stopScan('No se pudo conectar Drive.','error');});return true;
 }
'''+ui[b:]
ui=one(ui," if(phase!=='refreshing'||!current||String(data.folder||'')!==current.folder)return;"," if(phase!=='refreshing'||!current||data.folder!==current.folder||data.cursor!==current.cursor)return;clearCatalogTimer();")
ui=one(ui," if(generation===undefined)return lastGeneration===null; // Legacy bridge without generation metadata."," if(generation===undefined)return false;")
ui=one(ui," if(s==='connecting'){if(phase==='connecting')clearRemoteSession();emit();return true;}"," if(s==='connecting'){if(phase==='connecting'){clearRemoteSession();armCatalogTimer(scanToken);}emit();return true;}")
ui=one(ui," if(s==='connected'){connected=true;if(phase==='connecting'&&supportsV2())beginScan();else emit();return true;}"," if(s==='connected'){clearCatalogTimer();connected=true;if(phase==='connecting'&&supportsV2())beginScan();else emit();return true;}")
ui=one(ui," if(s==='catalog'){if(!supportsV2()&&['connecting','refreshing'].includes(phase))legacyCatalog(data);return true;}\n",'')
ui=one(ui," host.addEventListener('bh-original-library',async event=>{\n const data=event.detail||{},s=data.state;"," catalogPort?.subscribe(async data=>{\n const s=data.state;")
ui=one(ui," scanToken++;try{api()?.cancelOriginalLibraryV2?.();}catch{}stopScan('Consulta cancelada · catálogo parcial.','partial');return true;"," scanToken++;clearCatalogTimer();phase='cancelling';message='Cancelando consulta…';emit();void catalogPort?.cancelCatalog().then(()=>{if(phase==='cancelling')stopScan('Consulta cancelada · catálogo parcial.','partial');}).catch(()=>{if(phase==='cancelling')stopScan('No se confirmó la cancelación.','partial');});return true;")
# Explicit disconnect event during user catalog cancel preserves partial status.
ui=one(ui,"  connected=false;clearRemoteSession();\n  if(!batch){","  const cancelling=phase==='cancelling';connected=false;clearRemoteSession();\n  if(cancelling&&!batch){stopScan('Consulta cancelada; vuelve a conectar.','partial');return;}\n  if(!batch){")
# Existing transfers still require actual legacy method presence; catalog fallback server only.
ui=one(ui,"((protocol===2&&supportsV2())||b.format==='pdf'&&b.modifiedTime==='legacy-v1')","((protocol===2&&supportsV2()&&typeof api()?.importOriginalBook==='function')||b.format==='pdf'&&b.modifiedTime==='legacy-v1'&&typeof api()?.importOriginalPdf==='function')")
ui=one(ui,' return {startSync,getState:state,getCatalog:()=>catalog.slice(),getFolders:()=>folders.slice(),constraints,download,canDownload,pause,resume,cancel};',' function disconnect(){if(!catalogPort||!connected||state().busy)return false;phase=\'disconnecting\';message=\'Cerrando conexión…\';emit();void catalogPort.disconnect().catch(()=>stopScan(\'No se confirmó la desconexión.\',\'error\'));return true;}\n return {startSync,getState:state,getCatalog:()=>catalog.slice(),getFolders:()=>folders.slice(),constraints,download,canDownload,pause,resume,cancel,disconnect};')
assert 'bh-original-library' not in ui and 'api().connectOriginalLibrary' not in ui and 'api().refreshOriginalLibrary' not in ui
shutil.copytree(source/'src',target/'src');shutil.copytree(source/'prototype',target/'prototype');n=target/'src/org/brick/bookhaven/r13';(n/'MainActivity.java').write_text(main);(n/'NativeDriveController.java').write_text(drive)
for f in ['ProductDriveCatalogProtocol.java','DriveNativeEventSchema.java','SecureDriveCatalogChannel.java']:shutil.copyfile(here/f,n/f)
(target/'prototype/original-catalog-r49.mjs').write_text(ui)
for f in ['drive-catalog-event-schema.mjs','drive-catalog-port.mjs']:shutil.copyfile(here/f,target/'prototype'/f)
print('STAGED Drive auth/catalog typed 5 legacy methods removed from facade, transfer/reader RPC remains')
