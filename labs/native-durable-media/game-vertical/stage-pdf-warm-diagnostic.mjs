import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {stageComposedHostNegative} from './stage-composed-host-negative.mjs';
import {stageLibraryRasterCoverage} from './stage-library-raster-coverage.mjs';
import {stageShelfTiming} from './stage-shelf-timing.mjs';
import {stagePdfPreviewPrefetch} from './stage-pdf-preview-prefetch.mjs';

// Dedicated synthetic diagnostic; never included in retail/default staging.
export function stagePdfWarmDiagnostic(out){
 const proto=join(out,'assets/prototype');
 function change(path,edits){
  let source=readFileSync(path,'utf8');
  for(const [before,after] of edits){
   if(source.split(before).length!==2)throw Error('PDF diagnostic preimage: '+before.slice(0,70));
   source=source.replace(before,after);
  }
  writeFileSync(path,source);
 }
 const header=`const trace=(phase)=>console.info('BH_PDF_WARM '+phase+' '+Math.round(performance.now()));
const reason=error=>['BRIDGE_TIMEOUT','BRIDGE_BUSY','DENIED','STORAGE_OPERATION_FAILED','Native range missing','Native range oversized','Native range truncated','Native media hash mismatch','Bad native read ticket','Stale or unknown native book'].includes(error?.message)?error.message.replaceAll(' ','_'):['AbortError','TypeError','InvalidPDFException','PasswordException','UnknownErrorException'].includes(error?.name)?error.name:'OTHER';\n`;
 change(join(proto,'game-native-authority.mjs'),[
  ['const UUID=/^',header+'const UUID=/^'],
  ['const task=rangeTail.then(async()=>{verifyOpen();const row=findRow(snapshot,b);','const pdf=mime===\'application/pdf\';if(pdf)trace(\'read-queued\');const task=rangeTail.then(async()=>{if(pdf)trace(\'read-start\');verifyOpen();const row=findRow(snapshot,b);'],
  ['const grant=await readGrantWithRetry(secure,','if(pdf)trace(\'grant-start\');const grant=await readGrantWithRetry(secure,'],
  ['verifyOpen();require(UUID.test(grant?.token)&&grant.size===size,','if(pdf)trace(\'grant-ack\');verifyOpen();require(UUID.test(grant?.token)&&grant.size===size,'],
  ["require(response.status===206&&response.headers.get('Content-Range')===`bytes 0-${size-1}/${size}`,'Native range missing');","if(pdf)trace(response.status===206?'http-206':'http-other');require(response.status===206&&response.headers.get('Content-Range')===`bytes 0-${size-1}/${size}`,'Native range missing');"],
  ['const body=await boundedBody(response,size);verifyOpen();const blob=','const body=await boundedBody(response,size);if(pdf)trace(\'body-exact\');verifyOpen();const blob='],
  ["require(await contentFingerprint(blob)===hash,'Native media hash mismatch');verifyOpen();return blob;","require(await contentFingerprint(blob)===hash,'Native media hash mismatch');if(pdf)trace('hash-exact');verifyOpen();return blob;"],
  ['if(file instanceof Blob)return openPdfBlob(file);','if(file instanceof Blob){trace(\'blob-open\');try{const opened=await openPdfBlob(file);trace(\'blob-handle\');return opened;}catch(error){trace(\'blob-error-\'+reason(error));throw error;}}']
 ]);
 change(join(proto,'graphic-document-session.mjs'),[
  ['export function createGraphicDocumentSession(',header+'export function createGraphicDocumentSession('],
  ['const result=await ports.getPdf(pdfKey);if(dead)return false;','trace(\'get-pdf-start\');const result=await ports.getPdf(pdfKey);trace(\'get-pdf-ack\');if(dead)return false;'],
  ['const value=await handle.task.promise;','trace(\'worker-start\');const value=await handle.task.promise;trace(\'worker-ack\');'],
  ['}catch(error){if(opened===handle)await release();throw error;}','}catch(error){trace(\'worker-error-\'+reason(error));if(opened===handle)await release();throw error;}']
 ]);
 change(join(proto,'comic-reader.mjs'),[
  ['}catch{if(!dead)status.textContent=pdfMode?',"}catch(error){if(pdfMode)console.info('BH_PDF_WARM reader-error '+(['BRIDGE_TIMEOUT','BRIDGE_BUSY','DENIED','STORAGE_OPERATION_FAILED','Native range missing','Native range oversized','Native range truncated','Native media hash mismatch','Bad native read ticket','Stale or unknown native book'].includes(error?.message)?error.message.replaceAll(' ','_'):['AbortError','TypeError','InvalidPDFException','PasswordException','UnknownErrorException'].includes(error?.name)?error.name:'OTHER')+' '+Math.round(performance.now()));if(!dead)status.textContent=pdfMode?"],
  ['if(pdfMode&&showPreparedHint(view.preparation))return;await render();','if(pdfMode&&showPreparedHint(view.preparation))return;if(pdfMode)console.info(\'BH_PDF_WARM render-start \'+Math.round(performance.now()));await render();if(pdfMode)console.info(\'BH_PDF_WARM render-ack \'+Math.round(performance.now()));']
 ]);
 change(join(out,'src/org/brick/bookhaven/r13/NativeGameLabActivity.java'),[
  ['web.setWebViewClient(new WebViewClient(){','web.setWebChromeClient(new WebChromeClient(){@Override public boolean onConsoleMessage(ConsoleMessage m){String message=m.message();if(message.matches("BH_PDF_WARM [A-Za-z0-9_-]+(?: [A-Za-z0-9_-]+)? [0-9]+"))android.util.Log.i("BH_PDF_WARM",message);return true;}});web.setWebViewClient(new WebViewClient(){']
 ]);
 if(process.env.BOOKHAVEN_NATIVE_PDF_WARM_WIRE==='1'){
  const target=join(out,'src/org/brick/bookhaven/r13');
  change(join(target,'SecureNativeChannel.java'),[
   ['if(!admission.raw(System.nanoTime()))return;', 'if(!admission.raw(System.nanoTime())){log("PDF_WIRE_RAW_DENIED");return;}'],
   ['lastId=id;eventProxy=reply;', 'lastId=id;eventProxy=reply;boolean pdfRead="libraryRead".equals(op);if(pdfRead)log("PDF_WIRE_RECEIVED");'],
   ['dispatcher.submit((String)op,(JSONArray)args,(success,value)->owner.post(()->{','if(pdfRead)log("PDF_WIRE_DISPATCH");dispatcher.submit((String)op,(JSONArray)args,(success,value)->owner.post(()->{if(pdfRead)log("PDF_WIRE_OWNER_REPLY "+success);'],
   ['if(active())try{respond(reply,id,success,value);}', 'if(active())try{respond(reply,id,success,value);if(pdfRead)log("PDF_WIRE_POSTED");}']
  ]);
  change(join(target,'GameStorageOwner.java'),[
   ['queue.execute(()->execute(op,args,reply));','if("libraryRead".equals(op))android.util.Log.i("BH_PDF_WARM","WIRE_ENQUEUED");queue.execute(()->execute(op,args,reply));'],
   ['Object value=port.invoke(op,args);','if("libraryRead".equals(op))android.util.Log.i("BH_PDF_WARM","WIRE_EXECUTE");Object value=port.invoke(op,args);if("libraryRead".equals(op))android.util.Log.i("BH_PDF_WARM","WIRE_NATIVE_ACK");']
  ]);
  change(join(proto,'secure-native.mjs'),[
   ["const timer=setTimeout(()=>finish(id,'reject',new Error('BRIDGE_TIMEOUT')),timeout);","const timer=setTimeout(()=>{if(op==='libraryRead')console.info('BH_PDF_WARM wire-timeout '+Math.round(performance.now()));finish(id,'reject',new Error('BRIDGE_TIMEOUT'));},timeout);"],
   ["pending.set(id,{resolve,reject,timer});","pending.set(id,{resolve,reject,timer,read:op==='libraryRead'});if(op==='libraryRead')console.info('BH_PDF_WARM wire-send '+Math.round(performance.now()));"],
   ["finish(reply.id,reply.ok?'resolve':'reject',reply.ok?reply.value:new Error(String(reply.error||'DENIED')));","if(pending.get(reply.id)?.read)console.info('BH_PDF_WARM '+(reply.ok?'wire-ack':'wire-denied')+' '+Math.round(performance.now()));finish(reply.id,reply.ok?'resolve':'reject',reply.ok?reply.value:new Error(String(reply.error||'DENIED')));"]
  ]);
  writeFileSync(join(out,'synthetic-pdf-warm-wire-enabled'),'1');
 }
 if(process.env.BOOKHAVEN_NATIVE_PDF_OCCLUSION_EXPERIMENT==='1'){
  if(process.env.BOOKHAVEN_NATIVE_PDF_WARM_WIRE!=='1')throw Error('Occlusion requires wire evidence');
  change(join(proto,'game.mjs'),[
   ["function frame(ts){","let graphicRasterSuspended=false;function graphicCoversRoom(){const panel=$('sheet');return !panel.hidden&&panel.dataset.panel==='reader-v2'&&$('sheetBody').firstElementChild?.classList.contains('cr2');}\nfunction frame(ts){"],
   ["update(dt);draw();refreshSceneContext(ts);","update(dt);const occluded=graphicCoversRoom();if(occluded!==graphicRasterSuspended){graphicRasterSuspended=occluded;console.info('BH_PDF_WARM raster-'+(occluded?'suspended':'resumed')+' '+Math.round(performance.now()));}if(!occluded)draw();refreshSceneContext(ts);"]
  ]);
  change(join(proto,'reader-v2.css'),[
   [".sheet[data-panel=\"reader-v2\"]>.sheethead{display:none}",".sheet[data-panel=\"reader-v2\"]>.sheethead{display:none}\n.sheet[data-panel=\"reader-v2\"]:has(> #sheetBody > .cr2){background:#0d0b09;backdrop-filter:none}"]
  ]);
  writeFileSync(join(out,'synthetic-pdf-occlusion-enabled'),'1');
 }
 if(process.env.BOOKHAVEN_NATIVE_PDF_VISUAL_GATE==='1'){
  if(process.env.BOOKHAVEN_NATIVE_PDF_WARM_WIRE!=='1'||process.env.BOOKHAVEN_NATIVE_PDF_OCCLUSION_EXPERIMENT)throw Error('Independent transition-gate experiment');
  const target=join(out,'src/org/brick/bookhaven/r13'),here=dirname(fileURLToPath(import.meta.url));
  copyFileSync(join(here,'GraphicTransitionWebView.java'),join(target,'GraphicTransitionWebView.java'));
  copyFileSync(join(here,'graphic-transition-gate.mjs'),join(proto,'graphic-transition-gate.mjs'));
  change(join(target,'NativeGameLabActivity.java'),[['web=new WebView(this);','web=new GraphicTransitionWebView(this);']]);
  change(join(target,'SecureNativeChannel.java'),[
   ['if(closed)return;active=false;closed=true;eventProxy=null;','if(closed)return;active=false;closed=true;((GraphicTransitionWebView)owner).retire();eventProxy=null;'],
   ['if(update!=null&&update.handles((String)op)){','if("graphicVisualReady".equals(op)||"graphicVisualCancel".equals(op)){visualTransition((String)op,(JSONArray)args,reply,id);return;}\n            if(update!=null&&update.handles((String)op)){'],
   ['    void event(String name,Object detail){',`    private void visualTransition(String op,JSONArray args,JavaScriptReplyProxy reply,long id)throws JSONException{
        if(args.length()!=1||!(args.opt(0) instanceof String)||!admission.foreground(System.nanoTime())){respond(reply,id,false,"DENIED");return;}
        String raw=(String)args.opt(0);UUID token;try{token=UUID.fromString(raw);if(!token.toString().equals(raw))throw new IllegalArgumentException();}catch(IllegalArgumentException invalid){respond(reply,id,false,"DENIED");return;}
        GraphicTransitionWebView view=(GraphicTransitionWebView)owner;
        if("graphicVisualCancel".equals(op)){respond(reply,id,true,view.cancel(token));return;}
        log("PDF_VISUAL_REQUEST");
        if(!view.begin(token,drawn->{if(active())try{log("PDF_VISUAL_RESULT "+drawn);respond(reply,id,true,drawn);}catch(JSONException failure){log("DROP_REPLY");}}))respond(reply,id,false,"BRIDGE_BUSY");
    }
    void event(String name,Object detail){`]
  ]);
  change(join(proto,'native-game-composition.mjs'),[
    ["import {createSecureNative} from './secure-native.mjs';","import {createSecureNative} from './secure-native.mjs';\nimport {createGraphicTransitionGate} from './graphic-transition-gate.mjs';"],
    ["createNativeGameAuthority({secure,storage:localStorage,notify,","createNativeGameAuthority({secure,visualReady:createGraphicTransitionGate(authenticated),storage:localStorage,notify,"]
  ]);
  change(join(proto,'game-native-authority.mjs'),[
   ['{secure,storage,locks=globalThis.navigator?.locks','{secure,visualReady,storage,locks=globalThis.navigator?.locks'],
   ['return {initial:projection(snapshot,settings),getCover,','return {initial:projection(snapshot,settings),visualReady,getCover,']
  ]);
  change(join(proto,'comic-reader.mjs'),[
   ['let dead=false,chrome=true,turning=null,foldLoading=false;','let dead=false,chrome=true,turning=null,foldLoading=false;const openingGate=new AbortController();'],
   ['try{if(!await source.open()||dead)return;','try{if(pdfMode){console.info(\'BH_PDF_WARM visual-wait \'+Math.round(performance.now()));if(!await nativeGameAuthority().visualReady(openingGate.signal)){if(dead)return;throw Error(\'Visual transition unconfirmed\');}if(dead)return;console.info(\'BH_PDF_WARM visual-ready \'+Math.round(performance.now()));}if(!await source.open()||dead)return;'],
   ['return {destroy(){dead=true;surface.invalidate();','return {destroy(){dead=true;openingGate.abort();surface.invalidate();']
  ]);
  writeFileSync(join(out,'synthetic-pdf-visual-gate-enabled'),'1');
 }
 if(process.env.BOOKHAVEN_NATIVE_PDF_PREVIEW_PREFETCH==='1'){if(process.env.BOOKHAVEN_NATIVE_PDF_WARM_WIRE!=='1'||process.env.BOOKHAVEN_NATIVE_PDF_VISUAL_GATE||process.env.BOOKHAVEN_NATIVE_PDF_OCCLUSION_EXPERIMENT)throw Error('Independent preview prefetch profile');stagePdfPreviewPrefetch(out);}
 if(process.env.BOOKHAVEN_NATIVE_SHELF_TIMING==='1'){if(process.env.BOOKHAVEN_NATIVE_PDF_WARM_WIRE!=='1'||process.env.BOOKHAVEN_NATIVE_PDF_VISUAL_GATE||process.env.BOOKHAVEN_NATIVE_PDF_OCCLUSION_EXPERIMENT||process.env.BOOKHAVEN_NATIVE_PDF_PREVIEW_PREFETCH)throw Error('Independent shelf timing diagnostic');stageShelfTiming(out);}
 if(process.env.BOOKHAVEN_NATIVE_LIBRARY_RASTER==='1'){if(process.env.BOOKHAVEN_NATIVE_SHELF_TIMING!=='1')throw Error('Measured shelf raster profile');stageLibraryRasterCoverage(out);}
 if(process.env.BOOKHAVEN_NATIVE_COMPOSED_NEGATIVE==='1'){if(process.env.BOOKHAVEN_NATIVE_LIBRARY_RASTER!=='1')throw Error('Exact measured composed host');stageComposedHostNegative(out);}
 writeFileSync(join(out,'synthetic-pdf-warm-diagnostic-enabled'),'1');
}
