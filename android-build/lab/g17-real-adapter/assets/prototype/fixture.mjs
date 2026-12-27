import {createSecureNative,makeTypedFacade} from './secure-native.mjs';
const result=document.getElementById('result');
const assert=(condition,message)=>{if(!condition)throw Error(message);};
const rejected=async (promise,expected)=>{try{await promise;return false;}catch(e){return expected===undefined||e.message===expected;}};
function waitEvent(secure,name,predicate){
  return new Promise((resolve,reject)=>{
    let timer;const off=secure.subscribe((n,d)=>{if(n===name&&predicate(d)){clearTimeout(timer);off();resolve(d);}});
    timer=setTimeout(()=>{off();reject(Error('EVENT_TIMEOUT '+name));},5000);
  });
}
try{
  assert(!window.BookhavenAndroid&&!window.BookhavenLocalSpeech&&!window.BookhavenUpdates,'legacy interface present');
  const secure=createSecureNative(window.BookhavenSecureNative,new URL(location.href).searchParams.get('nav'),{timeout:2600});
  let snap;for(let tries=0;tries<4;tries++){try{snap=await secure.refresh();break;}catch{await new Promise(r=>setTimeout(r,250));}}
  assert(snap,'snapshot missing');
  const {android,localSpeech,updates}=makeTypedFacade(secure);
  const id='synthetic-g17-reading';
  assert(await android.saveReadingPosition(id,2,3,false,Date.now(),1),'save not committed');
  assert(JSON.parse(android.readingPositions())[id]?.page===2,'actual SQLite row absent');
  assert(await rejected(secure.call('saveReadingPosition',id,'2',3,false,Date.now(),1),'DENIED'),'wrong payload accepted');
  await android.forgetReadingPosition(id);
  assert(!JSON.parse(android.readingPositions())[id],'actual SQLite row not removed');
  await localSpeech.stop();
  // Native actual scoped controller: syntactically valid but unscoped identifiers must fail
  // before any transport; no login, test account, catalog seed or real user material.
  let event=waitEvent(secure,'bh-original-library',d=>d.state==='error');
  await android.refreshOriginalLibraryV2('synthetic_unknown_folder','');
  assert((await event).message.includes('autorizada'),'native folder scope not enforced');
  event=waitEvent(secure,'bh-original-library',d=>d.state==='error');
  await android.importOriginalBook('synthetic_unscoped','pdf','synthetic_version',10);
  assert((await event).message.includes('no autorizado'),'native file scope not enforced');
  event=waitEvent(secure,'bh-original-library',d=>d.state==='previewError');
  await android.previewOriginalPdf('synthetic-book');
  assert((await event).id==='synthetic-book','preview denial mismatch');
  assert(await rejected(android.importOriginalBook('a','cbr','bad version',130000000),'DENIED'),'hostile file shape accepted');
  assert(await rejected(android.refreshOriginalLibraryV2('..',''),'DENIED'),'hostile folder accepted');
  assert(await rejected(android.connectOriginalLibraryV2(),'LAB_CAPABILITY_DISABLED'),'real network action accepted');
  assert(await rejected(android.refreshOriginalLibraryV2('',''),'LAB_CAPABILITY_DISABLED'),'real root fetch accepted');
  await android.cancelOriginalLibraryV2();await android.cancelOriginalPreview();
  assert(['wifi','other','offline','unknown'].includes(await android.downloadNetworkState()),'network snapshot shape');
  assert(Number.isSafeInteger(await android.availableDownloadBytes()),'space snapshot shape');
  const updateEvent=waitEvent(secure,'bh-private-update',d=>d.state==='unlinked'&&d.linked===false);
  await updates.check(true);await updateEvent;
  assert(JSON.parse(updates.status()).state==='unlinked','typed update status not reflected');
  await updates.cancel();assert(await rejected(updates.install(),'LAB_CAPABILITY_DISABLED'),'real install accepted');
  assert(await rejected(updates.link(),'LAB_CAPABILITY_DISABLED'),'real enrollment accepted');
  assert(await rejected(android.setRoomMusic('invalid',1,false),'DENIED'),'invalid music track accepted');
  await android.setRoomMusic('herbs',0,false);await android.endMedia();
  await android.mediaState('synthetic','Synthetic',0,1,'','',false,false,false);
  assert(await rejected(android.mediaState('synthetic','Synthetic',0,1,'','data:image/png;base64,AA',false,false,false),'DENIED'),'base64 cover accepted');
  assert(await rejected(secure.call('unknown'),'DENIED'),'unknown operation accepted');
  result.textContent='PASS_REAL_CONTROLLER_LAB';
  document.title=result.textContent;
  addEventListener('pagehide',()=>secure.close(),{once:true});
}catch(error){result.textContent='FAIL_REAL_CONTROLLER_LAB: '+error.message;document.title=result.textContent;}
