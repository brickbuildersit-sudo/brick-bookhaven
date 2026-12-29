import {searchDocument} from './reader-document.mjs';
import {sameSource,require,int,check} from './native-transcript-contract.mjs';
export function createPreparedPorts(session,store){
 const {descriptor,exactOwner,call}=session,{compact,readPage}=store;
 let prepared=null,preparedOpening=null,preparedKey=null,preparedGeneration=0;
 async function preparedFile(key){
  if(prepared||preparedOpening){require(key===preparedKey,'Prepared transcript owner changed');if(prepared){require(sameSource(prepared.owner,exactOwner(key)),'Prepared transcript owner changed');return prepared;}return preparedOpening;}
  const generation=preparedGeneration;preparedKey=key;
  preparedOpening=(async()=>{const f=await descriptor(key);if(generation!==preparedGeneration){await f.close();throw Error('Prepared transcript retired');}prepared=f;return f;})();
  try{return await preparedOpening;}finally{if(generation===preparedGeneration)preparedOpening=null;}
 }
 const preparedPorts={
  async getPage(key,page){const file=await preparedFile(key);return file.transact(async b=>{const m=compact(await call('libraryTranscript2Meta',b.handle),b.owner);require(m&&int(page,1,m.done),'Prepared page unavailable');return (await readPage(b,m.epoch,page)).doc})},
  async search(key,meta,query,{signal}={}){const results=[];for(const n of meta.textPages){check(signal);results.push(...searchDocument(await preparedPorts.getPage(key,n),query));if(results.length>=100)break;}return results.slice(0,100);},
  async close(){preparedGeneration++;const file=prepared,pending=preparedOpening;prepared=null;preparedOpening=null;preparedKey=null;if(file)await file.close();if(pending)await pending.catch(()=>{});}
 };
 return preparedPorts;
}
