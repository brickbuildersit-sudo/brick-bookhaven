// Product composition: one native catalog authority, one shared authenticated channel.
import {openPdfRangeSource} from './local-books.mjs';
import {createTranscriptSession} from './native-transcript-session.mjs';
import {createTranscriptStore} from './native-transcript-store.mjs';
import {createPreparedPorts} from './native-transcript-prepared.mjs';
export function createNativeTranscriptPort(options){
 const session=createTranscriptSession(options);
 const store=createTranscriptStore(session);
 const preparedPorts=createPreparedPorts(session,store);
 return {descriptor:session.descriptor,openPdf:openNativePdf,getPreparation:store.getPreparation,prepare:store.prepare,preparedPorts,async close(){await preparedPorts.close();await session.close();}};
}

/** A visual handle owns the range lease. Both retirement and worker disposal start
 * together to avoid wait cycles, and neither can outlive the next phase. */
async function openNativePdf(source){
 try{
  const opened=await openPdfRangeSource(source);
  return {...opened,async dispose(){const stopped=opened.dispose(),retired=source.close();try{await stopped;}finally{await retired;}}};
 }catch(error){await source.close();throw error;}
}
