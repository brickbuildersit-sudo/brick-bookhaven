// Staging only. These transforms are exact, scoped, and never written to retail sources.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const expected={
 'game.mjs':'cb5b75bb280348566522dbbcdf2424c5ea73b66f',
 'index.html':'01a206aa16be26e94049434824ece37941be6fc1',
 'reader-v2.mjs':'85792f57e9bd80b91d11205974a7c99161e63d88',
 'comic-reader.mjs':'05a3a1921887822932c125cfadb7773526f9a73f'
};
function exact(root,name){const s=readFileSync(resolve(root,'prototype',name),'utf8').replaceAll('\r\n','\n');const h=createHash('sha1').update(`blob ${Buffer.byteLength(s)}\0`).update(s).digest('hex');if(h!==expected[name])throw Error('LAB preimage mismatch '+name);return s;}
function sub(s,a,b){if(s.split(a).length!==2)throw Error('LAB anchor mismatch '+a.slice(0,90));return s.replace(a,b);}
export function stagedSource(root,name){
 const s=expected[name]?exact(root,name):null;
 if(name==='index.html')return sub(s,'</main><script type="module" src="game.mjs"></script><script type="module" src="ui-effects.mjs"></script>','</main><p id="native-authority-state" hidden role="status" aria-live="polite" style="position:fixed;bottom:4px;left:4px;z-index:99999;color:white;background:#38265a;pointer-events:none"></p><script type="module" src="native-game-bootstrap.mjs"></script>');
 if(name==='game.mjs'){
  let out=sub(s,"import {createLibraryRepository} from './library-repository.mjs';","import {nativeGameAuthority} from './native-game-composition.mjs';");
  out=sub(out,'const libraryRepository=await createLibraryRepository(localStorage);','const libraryRepository=nativeGameAuthority();');
  out=sub(out,"import {loadBookStructure} from './book-content.mjs';","const loadBookStructure=async()=>{throw Error('Native LAB transcript unavailable');};");
  out=sub(out,'closePdf=mountPdfReader(b,current.pdfKey,{page:','closePdf=mountPdfReader(b,current.pdfKey,{loadFile:()=>libraryRepository.loadFile(current),page:');
  out=sub(out,"identity:bookIdentity,demo,media:{storeCover:storeCoverWithColor,forgetCover:forgetAssignedCover},", "identity:bookIdentity,demo,media:{storeCover:async()=>{throw Error('Cubierta no disponible en LAB');},forgetCover:async()=>false},");
  return out;
 }
 if(name==='reader-v2.mjs')return sub(s,"import {browserReaderStorage} from './reader-storage-port.mjs';","import {nativeGameAuthority} from './native-game-composition.mjs';\nconst browserReaderStorage=()=>nativeGameAuthority().readerStorage;");
 if(name==='comic-reader.mjs'){
  let out=sub(s,"import {browserReaderStorage} from './reader-storage-port.mjs';","import {nativeGameAuthority} from './native-game-composition.mjs';\nconst browserReaderStorage=()=>nativeGameAuthority().readerStorage;");
  return sub(out,'documentPorts=graphicDocumentPorts','documentPorts=nativeGameAuthority().pdfPorts');
 }
 return null;
}
