// LAB only: native authenticated transport negative checks, no real account.
import {contentFingerprint} from './content-fingerprint.mjs';
const require=(value,msg)=>{if(!value)throw Error(msg);};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function reject(job){try{await job();}catch{return;}throw Error('Unexpected native success');}
export async function proveNativeDrive(secure){
 const before=await secure.call('librarySnapshot');if(before.pending||before.books.length!==4)return;let count=0;
 const call=async(...args)=>{await pause(180);return secure.call(...args);};
 await call('libraryDriveConnect');await reject(()=>call('libraryDriveStart','fixture-new-txt','txt','fixture-v1',10519));count++;const root=await call('libraryDrivePage','',''),child=await call('libraryDrivePage','fixture-child','');require(root.folders[0].id==='fixture-parent'&&child.books.length===3,'Native nested catalog');
 const good=child.books.find(b=>b.id==='fixture-new-txt'),bad=child.books.find(b=>b.id==='fixture-range-invalid');
 async function download(b){const req=await call('libraryDriveStart',b.id,b.format,b.modifiedTime,b.size);for(let i=0;i<30;i++){await pause(300);const r=await call('libraryDrivePoll',req);if(r.status==='READY')return r;require(r.status==='PENDING','Poll state');}throw Error('Poll timeout');}
 const fixtureHash='799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46';
 await reject(()=>call('libraryDriveClaim',good.id,good.modifiedTime,fixtureHash,good.size));count++;
 await reject(()=>download({...good,id:'foreign-fixture'}));count++;
 await reject(()=>download(bad));count++;
 const grant=await download(good),url=grant.url;require(/^\/__native_drive\/[a-f0-9]{32}$/.test(url),'Grant path');
 const wrong=await fetch(url+'?bad=1',{cache:'no-store'});require(!wrong.ok,'Query not denied');count++;
 const ok=await fetch(url,{cache:'no-store'});require(ok.ok,'Range transport response');const data=await ok.blob();require(data.size===good.size,'Native byte count');const hash=await contentFingerprint(data);
 const replay=await fetch(url,{cache:'no-store'});require(!replay.ok,'One use expected');count++;
 const ticket=await call('libraryDriveClaim',good.id,good.modifiedTime,hash,good.size);
 await reject(()=>call('libraryDriveClaim',good.id,good.modifiedTime,hash,good.size));count++;
 await call('libraryDriveDisconnect');
 const validRecord={title:'TXT Drive QA',format:'txt',metadata:{},warnings:[],entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),identityVersion:1,textKey:crypto.randomUUID(),contentHash:hash,driveId:good.id,driveVersion:good.modifiedTime,collectionPath:[{id:'fixture-parent',title:'Archivo QA'},{id:'fixture-child',title:'Lecturas QA'}]};
 await reject(()=>call('libraryImport',before.revision,validRecord,ticket.token,0,crypto.randomUUID()));count++;
 await reject(()=>call('libraryDrivePage','',''));count++;
 const end=await call('librarySnapshot');require(JSON.stringify(end)===JSON.stringify(before),'Negative path mutated native authority');
 console.info('BH_NATIVE_DRIVE_PROOF PASS '+count);
}
