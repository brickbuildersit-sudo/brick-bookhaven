import {createSecureNative} from './secure-native.mjs';
const result=document.getElementById('result');
const assert=(condition,message)=>{if(!condition)throw Error(message);};
const reject=async p=>{try{await p;}catch{return true;}return false;};
try{
  assert(!window.BookhavenAndroid&&!window.BookhavenLocalSpeech&&!window.BookhavenUpdates,'legacy interface present');
  const secure=createSecureNative(window.BookhavenSecureNative,new URL(location.href).searchParams.get('nav'),{timeout:2600});
  let snap;for(let tries=0;tries<4;tries++){try{snap=await secure.refresh();break;}catch{await new Promise(r=>setTimeout(r,250));}}
  assert(snap,'snapshot missing');
  const id='synthetic-g17-reading';
  assert(await secure.saveReadingPosition(id,2,3,false,Date.now(),1),'save not committed');
  assert(JSON.parse(secure.readingPositions())[id]?.page===2,'actual SQLite row absent');
  assert(await reject(secure.call('saveReadingPosition',id,'2',3,false,Date.now(),1)),'wrong payload accepted');
  assert(await reject(secure.call('importOriginalBook','fake','PDF','fake',1)),'unmigrated operation accepted');
  assert(await reject(secure.call('unknown')),'unknown operation accepted');
  await secure.forgetReadingPosition(id);
  assert(!JSON.parse(secure.readingPositions())[id],'actual SQLite row not removed');
  await secure.call('localStop');
  result.textContent='PASS_REAL_CONTROLLER_LAB';
  document.title=result.textContent;
  addEventListener('pagehide',()=>secure.close(),{once:true});
}catch(error){result.textContent='FAIL_REAL_CONTROLLER_LAB: '+error.message;document.title=result.textContent;}
