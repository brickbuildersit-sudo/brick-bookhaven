import {createSecureNative,makeTypedFacade} from './secure-native.mjs';
const ORIGIN='https://appassets.androidplatform.net';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
/** Lab-only whole game bootstrap. No raw channel in the facade, no global fallback. */
export async function bootstrapSecureGame(host=window,load=()=>import('./game.mjs'),effects=()=>import('./ui-effects.mjs')){
  if(host.top!==host||host.location.origin!==ORIGIN||host.BookhavenAndroid||host.BookhavenLocalSpeech||host.BookhavenUpdates)throw Error('SECURE_BOOTSTRAP_DENIED');
  const secure=createSecureNative(host.BookhavenSecureNative,new URL(host.location.href).searchParams.get('nav'),{timeout:2600,fixtureDrive:true});
  let closed=false,unsubscribe;
  const close=()=>{closed=true;unsubscribe?.();secure.close();};
  host.addEventListener('pagehide',close,{once:true});
  try{
    let snap;for(let tries=0;tries<4&&!closed;tries++){try{snap=await secure.refresh();break;}catch{await delay(250);}}
    if(!snap||closed)throw Error('SECURE_SNAPSHOT_UNAVAILABLE');
    // Fresh preflight values are asynchronous, not invented/cached synchronous success.
    const network=await secure.getNetworkState(),space=await secure.availableDownloadBytes();
    if(!['wifi','other','offline','unknown'].includes(network)||!Number.isSafeInteger(space)||space<0||closed)throw Error('SECURE_PREFLIGHT_INVALID');
    const {android,localSpeech,updates}=makeTypedFacade(secure);
    const refresh=async()=>{if(!closed)try{await secure.refresh();}catch{}};
    // No Drive transfer or background media/WAV in the permissions-free game lab.
    // Unsupported functions are omitted rather than converted into optimistic success.
    const gameAndroid=Object.freeze({
      speechReady:android.speechReady,availableVoices:android.availableVoices,
      speak:android.speak,silence:android.silence,cancel:android.cancel,
      endMedia:android.endMedia,roomMusicState:android.roomMusicState,
      connectOriginalLibraryV2:android.connectOriginalLibraryV2,refreshOriginalLibraryV2:android.refreshOriginalLibraryV2,
      disconnectOriginalLibrary:android.disconnectOriginalLibrary,cancelOriginalLibraryV2:android.cancelOriginalLibraryV2,
      importOriginalBook:android.importOriginalBook,setOriginalWifiOnly:android.setOriginalWifiOnly,
      downloadNetworkState:android.downloadNetworkState,availableDownloadBytes:android.availableDownloadBytes,
      async setRoomMusic(...args){await android.setRoomMusic(...args);await refresh();}
    });
    const define=(name,value)=>Object.defineProperty(host,name,{value,writable:false,configurable:false});
    define('BookhavenAndroid',gameAndroid);define('BookhavenLocalSpeech',localSpeech);define('BookhavenUpdates',updates);
    // Public lab label only, contains no request port/token/data.
    define('BookhavenSecureGameLab',true);
    unsubscribe=secure.subscribe((name,detail)=>{
      if(closed)return;
      if(name==='bh-native-tts'&&detail?.type==='voices'){
        void refresh().then(()=>{if(!closed)host.dispatchEvent(new host.CustomEvent(name,{detail}));});return;
      }
      if(name==='bh-native-resume')void refresh();
      host.dispatchEvent(new host.CustomEvent(name,{detail}));
    });
    await load();if(closed)throw Error('SECURE_BOOTSTRAP_CLOSED');
    await effects();if(closed)throw Error('SECURE_BOOTSTRAP_CLOSED');
    return {network,space,close};
  }catch(error){close();throw error;}
}
if(typeof window!=='undefined'&&window.document){
  const main=document.querySelector('main.app'),status=document.getElementById('secure-lab-status');
  bootstrapSecureGame().then(async({close})=>{
    main.hidden=false;main.inert=false;
    // A genuine running game frame, never the pre-existing static title.
    for(let i=0;i<100;i++){
      if(window.bookhavenQA?.ready===true&&window.bookhavenQA.snapshot().frames>1){
        status.textContent='SECURE_GAME_READY';status.hidden=false;
        status.style.cssText='position:fixed;left:4px;bottom:4px;z-index:2147483647;font-size:12px;pointer-events:none;color:white;background:#17100e;padding:2px';
        document.documentElement.dataset.secureGame='ready';return;
      }
      await delay(50);
    }
    close();throw Error('SECURE_GAME_FRAME_UNAVAILABLE');
  }).catch(()=>{
    main.hidden=true;main.inert=true;status.hidden=false;status.textContent='SECURE_GAME_BLOCKED';document.documentElement.dataset.secureGame='blocked';
  });
}
