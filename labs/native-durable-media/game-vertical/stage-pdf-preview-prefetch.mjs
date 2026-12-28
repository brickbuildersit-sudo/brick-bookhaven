import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

export function stagePdfPreviewPrefetch(out){
 const proto=join(out,'assets/prototype'),target=join(out,'src/org/brick/bookhaven/r13'),logical=join(out,'src/lab/bookhaven/logical'),here=dirname(fileURLToPath(import.meta.url));
 const raw='449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496';
 function change(path,edits){
  let source=readFileSync(path,'utf8');
  for(const [before,after] of edits){
   if(source.split(before).length!==2)throw Error('Preview prefetch preimage: '+before.slice(0,70));
   source=source.replace(before,after);
  }
  writeFileSync(path,source);
 }
 copyFileSync(join(here,'pdf-preview-prefetch.mjs'),join(proto,'pdf-preview-prefetch.mjs'));
 // Existing cancellable range mechanism, restricted to exact original 946 B synthetic PDF.
 change(join(logical,'VerticalStoragePort.java'),[
  ['NATIVE_SOURCE_RANGES=false','NATIVE_SOURCE_RANGES=true'],
  ['p->{},()->revoked);','p->{},()->revoked,true);'],
  ['book.representation==Representation.ORIGINAL&&("cbz".equals(book.format)||LARGE_SELECTED&&"pdf".equals(LargeComicProfile.KIND)&&"pdf".equals(book.format)&&ref.size==LARGE_SIZE&&LARGE_HASH.equals(ref.sha))','book.representation==Representation.ORIGINAL&&"pdf".equals(book.format)&&ref.size==946L&&"'+raw+'".equals(ref.sha)']
 ]);
 change(join(target,'GameStorageOwner.java'),[
  ['"librarySnapshot","libraryFixture"','"libraryOpenSourceRange","libraryIssueSourceRange","libraryCloseSourceRange","libraryCancelSourceRange","librarySnapshot","libraryFixture"'],
  ['case "libraryReaderDelta":return n==7;','case "libraryIssueSourceRange":case "libraryReaderDelta":return n==7;'],
  ['case "libraryMove":case "libraryRead":return n==4;','case "libraryCancelSourceRange":case "libraryOpenSourceRange":case "libraryMove":case "libraryRead":return n==4;'],
  ['case "libraryFixture":case "libraryReleaseFixture":','case "libraryCloseSourceRange":case "libraryFixture":case "libraryReleaseFixture":']
 ]);
 change(join(target,'NativeGameLabActivity.java'),[
  ['path.startsWith("/__native_book/")||path.startsWith("/__native_selected/")','path.startsWith("/__native_book/")||path.startsWith("/__native_selected/")||path.startsWith("/__native_range/")'],
  ['boolean remote=path.startsWith("/__native_drive/");return new WebResourceResponse(res.mime,null,remote?200:res.status,remote?"OK":"Partial Content",res.headers,lease.body);','boolean remote=path.startsWith("/__native_drive/");java.io.InputStream body=lease.body;if(path.startsWith("/__native_range/"))body=WebViewRangeInput.from(res.headers.get("Content-Range"),body);return new WebResourceResponse(res.mime,null,remote?200:res.status,remote?"OK":"Partial Content",res.headers,body);']
 ]);
 change(join(proto,'game-native-authority.mjs'),[
  [' function getNativePdf(key){',` async function prefetchPdf(b,signal,valid){
   return runMutation(async()=>{
    const row=findRow(snapshot,b);require(row.record.format==='pdf'&&row.hash==='449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496'&&row.size===946,'Exact preview PDF');
    const owner=[snapshot.revision,b.entryId,b.incarnation,b.pdfKey],sameOwner=()=>!closed&&!blocked&&snapshot.revision===owner[0]&&snapshot.books.some(x=>same(x,row));
    const current=()=>!signal.aborted&&valid()&&sameOwner();
    let grant;
    try{
     require(current(),'Preview retired');trace('preview-grant-start');
     grant=await openSourceRangeWithRetry(secure,owner,current);
     require(current()&&UUID.test(grant?.handle)&&grant.size===row.size&&grant.rawSha===row.hash&&grant.fingerprint===row.hash,'Preview proof');
     trace('preview-grant-ack');
     const ticket=await secure.call('libraryIssueSourceRange',grant.handle,...owner,0,row.size);
     require(current()&&ticket.size===row.size,'Preview range ticket');
     const bytes=await rangeBytes('/__native_range/',ticket.token,0,row.size,row.size,signal);
     require(current()&&bytes.length===row.size,'Preview source retired');
     const file=new File([bytes],b.title+'.pdf',{type:'application/pdf'});
     require(await contentFingerprint(file)===row.hash&&current(),'Preview source hash');trace('preview-hash-exact');
     return {file,valid:sameOwner};
    }finally{
     if(grant?.handle&&UUID.test(grant.handle))await closeSourceRangeRecover(secure,owner,grant.handle);
     else await cancelSourceRange(secure,owner);
     trace('preview-revoked');
    }
   });
 }
 function getNativePdf(key){`],
  ['return {initial:projection(snapshot,settings),getCover,','return {initial:projection(snapshot,settings),prefetchPdf,getCover,']
 ]);
 change(join(proto,'game.mjs'),[
  ["import {actionIcon} from './radial-icons.mjs';","import {actionIcon} from './radial-icons.mjs';\nimport {oneUsePdf,acquirePreviewPdf} from './pdf-preview-prefetch.mjs';"],
  ['async function openReader(audio=false){','async function openReader(audio=false,prepared=null){'],
  ['openGraphic(current,{audio});return;','openGraphic(current,{audio,prepared});return;'],
  ['function openGraphic(current,{audio=false,pageAt=null}={}){','function openGraphic(current,{audio=false,pageAt=null,prepared=null}={}){'],
  [" localPlayer=mountComicReader(target,current,{initialPage:", " const ports=prepared?{...libraryRepository.pdfPorts,getPdf:prepared.getPdf}:libraryRepository.pdfPorts;\n localPlayer=mountComicReader(target,current,{documentPorts:ports,initialPage:"],
  ['libraryNavEpoch=0,libraryCamera=null;','libraryNavEpoch=0,libraryCamera=null,previewPending=null;'],
  [' const selected=books[index],request=++bookSelectionEpoch,nav=libraryNavEpoch;',' const selected=books[index];if(previewPending?.selected===selected)return;previewPending?.controller.abort();const request=++bookSelectionEpoch,nav=libraryNavEpoch;'],
  [" readerReturnLibrary=$('sheetTitle').textContent==='Biblioteca'&&!$('sheet').hidden;"," readerReturnLibrary=$('sheetTitle').textContent==='Biblioteca'&&!$('sheet').hidden;\n let prepared=null;if(readerReturnLibrary&&selected.pdfKey&&selected.contentHash==='449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496'){" + `
 const choice=libraryNavigation.snapshot().selection,controller=new AbortController(),operation={selected,controller};previewPending=operation;
 const valid=()=>request===bookSelectionEpoch&&nav===libraryNavEpoch&&books.includes(selected)&&!$('sheet').hidden&&$('sheetTitle').textContent==='Biblioteca'&&libraryNavigation.snapshot().selection===choice;
 $('sheetBody').querySelector('[data-preview-loading]')?.remove();const loading=document.createElement('p');loading.dataset.previewLoading='true';loading.setAttribute('role','status');loading.textContent='Abriendo el libro…';loading.style.cssText='position:fixed;bottom:100px;left:10%;right:10%;padding:8px;background:#22170e;color:#efd6a6;border:1px solid #967343;text-align:center;z-index:100000;pointer-events:none';$('sheetBody').append(loading);
 console.info('BH_PDF_WARM preview-start '+Math.round(performance.now()));
 let result;
 try{result=await acquirePreviewPdf(selected,{load:libraryRepository.prefetchPdf,valid,signal:controller.signal});}
 catch(error){if(valid()){loading.textContent='No se pudo preparar el PDF. Reintenta.';loading.setAttribute('role','alert');}return;}
 finally{if(previewPending===operation)previewPending=null;if(loading.textContent==='Abriendo el libro…')loading.remove();}
 if(!result||!valid()||!result.valid())return;
 prepared=oneUsePdf(selected,result.file,result.valid);
 console.info('BH_PDF_WARM preview-ready '+Math.round(performance.now()));
 } `],
  [' save();meta();openReader(audio);',' save();meta();openReader(audio,prepared);']
 ]);
 change(join(proto,'game.mjs'),[
  [" libraryNavEpoch++;libraryCamera?.cancel();libraryCamera=null;\n"," libraryNavEpoch++;previewPending?.controller.abort();libraryCamera?.cancel();libraryCamera=null;\n"],
  [" libraryNavEpoch++;libraryCamera?.cancel();libraryCamera=null;readerReturnLibrary=false;"," libraryNavEpoch++;previewPending?.controller.abort();libraryCamera?.cancel();libraryCamera=null;readerReturnLibrary=false;"]
 ]);
 writeFileSync(join(out,'synthetic-pdf-preview-prefetch-enabled'),'1');
}
