import {mountReaderV2} from './reader-v2.mjs';
import {documentFromBlocks,documentFromText} from './reader-document.mjs';
const el=id=>document.getElementById(id),native=window.BookhavenAndroid,update=window.BookhavenUpdates;
const id='qa-synthetic-book',root=el('reading');
let reader;
const print=value=>el('result').textContent=typeof value==='string'?value:JSON.stringify(value);
el('version').textContent='Isolated lab build';
function open(doc){
 root.hidden=false;
 reader=mountReaderV2(root,{title:'QA synthetic book'},doc,{audio:true,onClose(){reader.destroy();root.hidden=true;},onAnchor(anchor){native.saveReadingPosition(id,2,0,false,Date.now(),1);localStorage.setItem('qa-last-anchor',JSON.stringify(anchor));}});
}
el('open').onclick=()=>open(documentFromBlocks([{kind:'heading',text:'Synthetic chapter'},{kind:'paragraph',text:'A quiet forest and a gentle moon. A fictional reader tests an original story.'},{kind:'paragraph',text:'The second paragraph is for a marker and a search.'}]));
el('save').onclick=()=>{localStorage.setItem('qa-proof','local-persisted');const ok=native.saveReadingPosition(id,2,4,false,Date.now(),1);print(ok?'Saved page 2 and marker 4':'Save failed');};
el('read').onclick=()=>{const record=JSON.parse(native.readingPositions())[id];print({page:record?.page,block:record?.block,web:localStorage.getItem('qa-proof')});};
el('routes').onclick=async()=>{try{
 const range=await fetch('./qa-bytes.txt',{headers:{Range:'bytes=2-4'}}),data=await range.text();
 const invalid=await fetch('./qa-bytes.txt',{headers:{Range:'bytes=99-100'}});
 const post=await fetch('./qa-bytes.txt',{method:'POST'});
 const unknown=await fetch('/__native_drive/00000000000000000000000000000000');
 print({range:range.status,data,invalid:invalid.status,post:post.status,unknown:unknown.status});
}catch(error){print(String(error));}};
el('nativeUpdate').onclick=()=>{try{const result=JSON.parse(update.status());print({state:result.state,version:result.installedVersion});}catch(error){print(String(error));}};
el('file').onchange=async()=>{const file=el('file').files[0];if(file)open(documentFromText(await file.text()));};
